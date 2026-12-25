// stock.md rule 7: laying compost, and what it does in the real night, storm and harvest (rules 7.2 to 7.5).
import { describe, expect, it, vi } from 'vitest'
import { compostOf } from './common.ts'
import { COMPOST_FIBRE, CROPS, DEFAULT_SETTINGS, MAP_H, MAP_W, RARITY_SALT, TICK_MS } from './constants.ts'
import type * as constants from './constants.ts'
import { isRipe } from './crops.ts'
import { endDay } from './day-end.ts'
import { shopStock } from './economy.ts'
import { advance } from './farm.ts'
import { hashState } from './hash.ts'
import { starterRecord } from './inventory.ts'
import { tileIndex, tileOfIndex } from './map.ts'
import { shopMaterials } from './materials.ts'
import { rarityOf, rollRarity } from './rarity.ts'
import { replay } from './replay.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import { addPlayer, cloneState, eventsOfType, joinIntent, makeState, playerOf, setCrop, setPlot, slotsWith } from './test-helpers.ts'
import type { CompostKind, CropId, CropState, FarmState, GameEvent, Intent, Plot, Rarity, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<typeof constants>()), COMPOST_ON: true }))

const BOTH: readonly CompostKind[] = ['rich', 'quick']
/** Tiles by their draw on day index 2 of seed 1. Rare is below 220 at luck 1, 440 at luck 2 and 880 at luck 4. */
const DRAWS_279 = tileIndex(7, 12)
const DRAWS_571 = tileIndex(16, 8)
const NIGHT_3 = { day: 3 }

function plant(state: FarmState, tile: number, kind: CropId, days: number, compost?: CompostKind, rest: Partial<CropState> = {}, watered = true): Plot {
  const { x, y } = tileOfIndex(tile)
  const plot = setCrop(state, x, y, { kind, days, ...rest }, watered)
  if (compost !== undefined) plot.compost = compost
  return plot
}
const night = (state: FarmState): void => endDay(state, true, [])
const seen = (plot: Plot): [number | undefined, Rarity, CompostKind | undefined] => [plot.crop?.days, rarityOf(plot.crop ?? {}), plot.compost]

/** p1 stands on (10,10) with 2 of the compost in slot 0. */
function farmer(kind: CompostKind, options: Parameters<typeof makeState>[0] = {}, energy = 50): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, energy, inventory: slotsWith({ 0: { item: `${kind}Compost`, count: 2 } }) })
  return state
}
const act = (state: FarmState, type: 'useItem' | 'harvest', tx: number, ty: number): GameEvent[] =>
  advance(state, [{ type, t: state.time, playerId: 'p1', tx, ty }], state.time + TICK_MS)
const reasons = (events: readonly GameEvent[]): string[] => eventsOfType(events, 'rejected').map((e) => e.reason)

it('the tiles of this file draw what their names say', () => {
  const draw = (tile: number): number => nextInt(stream(1, 2 * MAP_W * MAP_H + tile, RARITY_SALT), 1000)
  expect([draw(DRAWS_279), draw(DRAWS_571)]).toEqual([279, 571])
})

describe('laying compost (rules 7.1, 7.2)', () => {
  it('SK-AC-19 takes one item and 1 energy and sets the plot, empty or with any crop', () => {
    for (const kind of BOTH) {
      for (const crop of [null, 'dewbulb', 'gildplum', 'larkspindle'] as const) {
        const state = farmer(kind)
        const plot = crop === null ? setPlot(state, 11, 10) : plant(state, tileIndex(11, 10), crop, 1, undefined, {}, false)
        const before = cloneState(state)
        expect(act(state, 'useItem', 11, 10)).toEqual([{ type: 'composted', t: 0, playerId: 'p1', tx: 11, ty: 10, kind }])
        expect(plot).toEqual({ ...before.plots[String(tileIndex(11, 10))], compost: kind })
        expect(playerOf(state, 'p1').inventory[0]).toEqual({ item: `${kind}Compost`, count: 1 })
        expect(playerOf(state, 'p1').energy).toBe(49)
      }
    }
  })

  it('takes it on a withered and on a ripe crop too', () => {
    for (const rest of [{ withered: true }, {}]) {
      const state = farmer('rich')
      const plot = plant(state, tileIndex(11, 10), 'dewbulb', 3, undefined, rest)
      expect(reasons(act(state, 'useItem', 11, 10))).toEqual([])
      expect(plot.compost).toBe('rich')
    }
  })

  it('SK-AC-19 rejects in the order notTilled, alreadyComposted, noEnergy, and then changes nothing', () => {
    for (const kind of BOTH) {
      const cases = [
        ['notTilled', (): void => {}],
        ...BOTH.map((there) => ['alreadyComposted', (s: FarmState): void => void setPlot(s, 11, 10, { watered: false, crop: null, compost: there })] as const),
        ['noEnergy', (s: FarmState): void => void setPlot(s, 11, 10)],
      ] as const
      for (const [reason, setup] of cases) {
        const state = farmer(kind, {}, 0) // no energy in every case, so each earlier reason wins over it
        setup(state)
        const before = cloneState(state)
        expect(reasons(act(state, 'useItem', 11, 10))).toEqual([reason])
        expect([state.plots, state.players]).toEqual([before.plots, before.players])
      }
    }
  })

  it('SK-AC-19 the shop sells both for 4 fibre, and only quick with rarity off', () => {
    const sold = (rarity: WorldSettings['rarity']): (CompostKind | null)[] =>
      shopStock(makeState({ settings: { rarity } })).map((o) => compostOf(o.item)).filter((k) => k !== null)
    expect([sold('normal'), sold('lucky'), sold('off')]).toEqual([['rich', 'quick'], ['rich', 'quick'], ['quick']])
    for (const kind of BOTH) expect(shopMaterials({ settings: { ...DEFAULT_SETTINGS, overgrowth: 'light' } }, `${kind}Compost`, 1)).toEqual({ fibre: COMPOST_FIBRE })
  })
})

describe('rich compost (rule 7.3)', () => {
  function ripened(tile: number, options: { compost?: CompostKind; charm?: boolean; rarity?: WorldSettings['rarity']; kind?: CropId } = {}): [Rarity, CompostKind | undefined] {
    const { compost, charm = false, rarity = 'normal', kind = 'dewbulb' } = options
    const state = makeState({ ...NIGHT_3, settings: { rarity } })
    const plot = plant(state, tile, kind, CROPS[kind].growthDays - 1, compost)
    if (charm) plant(state, tile + 1, 'charmwort', 1)
    night(state)
    expect(plot.crop !== null && isRipe(plot.crop)).toBe(true)
    return [rarityOf(plot.crop ?? {}), plot.compost]
  }

  it('SK-AC-17, SK-AC-19 a draw of 279 is rare with it and common without, on shop, wild and pack crops', () => {
    for (const kind of ['dewbulb', 'larkspindle', 'gildplum'] as const) {
      expect(ripened(DRAWS_279, { kind })).toEqual(['common', undefined])
      expect(ripened(DRAWS_279, { kind, compost: 'rich' })).toEqual(['rare', undefined])
    }
  })

  it('SK-AC-17 the roll uses it up when it comes out common too', () => {
    expect(ripened(DRAWS_571, { compost: 'rich' })).toEqual(['common', undefined])
    expect(ripened(DRAWS_279, { compost: 'rich', rarity: 'off' })).toEqual(['common', undefined])
  })

  it('SK-AC-17 with a charmwort, or on a lucky farm, the factor is 4', () => {
    expect(ripened(DRAWS_571, { charm: true })[0]).toBe('common')
    expect(ripened(DRAWS_571, { charm: true, compost: 'rich' })).toEqual(['rare', undefined])
    expect(ripened(DRAWS_571, { rarity: 'lucky', compost: 'rich' })).toEqual(['rare', undefined])
  })

  it('all three together stay at MAX_LUCK', () => {
    // Rare at luck 1 and epic at luck 2 is a draw of 60 to 119: still epic at luck 4, but legendary at an uncapped 8.
    const tile = Array.from({ length: 200 }, (_, i) => tileIndex(2, 8) + i).find((t) => rollRarity(1, 2, t, 1) === 'rare' && rollRarity(1, 2, t, 2) === 'epic') ?? -1
    expect(ripened(tile, { rarity: 'lucky', charm: true, compost: 'rich' })).toEqual(['epic', undefined])
  })

  it('stays while the crop only grows, and one use serves one fruit of a regrowing crop (rule 7.5)', () => {
    const state = farmer('rich', NIGHT_3)
    const plot = plant(state, tileIndex(10, 9), 'sunpod', 2, 'rich')
    night(state)
    expect(seen(plot)).toEqual([3, 'common', 'rich'])
    plot.watered = true
    night(state)
    expect(plot.crop?.days).toBe(4)
    expect(plot.compost).toBeUndefined()
    addPlayer(state, 'p1', { tile: { x: 10, y: 10 } }) // the night sent the farmer home
    act(state, 'harvest', 10, 9)
    expect(plot).toMatchObject({ crop: { kind: 'sunpod', days: 2 } })
    expect(plot.compost).toBeUndefined()
  })

  it('SK-AC-18 an echopod on it rolls with it once, then copies', () => {
    const state = makeState(NIGHT_3)
    const plot = plant(state, DRAWS_279, 'echopod', 3, 'rich')
    const beside = plant(state, DRAWS_279 + 1, 'dewbulb', 0, 'rich')
    night(state)
    expect(plot.crop).toEqual({ kind: 'dewbulb', days: 3, withered: false, rarity: 'rare' })
    expect(plot.compost).toBeUndefined()
    expect(beside.compost).toBe('rich')
    const alone = makeState(NIGHT_3)
    const own = plant(alone, DRAWS_279, 'echopod', 3, 'rich')
    night(alone)
    expect(own.crop).toEqual({ kind: 'echopod', days: 4, withered: false, rarity: 'rare' })
  })
})

describe('quick compost (rule 7.4)', () => {
  it('SK-AC-41 a crop of every growth length is ripe exactly one night sooner, and the first night uses it up', () => {
    for (const { id, growthDays, seasons } of Object.values(CROPS)) {
      const nights = (compost?: CompostKind): number => {
        const state = makeState({ season: seasons[0] ?? 'spring', seed: 1, settings: { weather: 'off', seasonDays: 14 } })
        const plot = plant(state, DRAWS_571, id, 0, compost)
        for (let n = 1; n <= growthDays; n++) {
          plot.watered = true
          night(state)
          expect(plot.compost).toBeUndefined()
          if (plot.crop !== null && isRipe(plot.crop)) return n
        }
        return -1
      }
      expect([id, nights(), nights('quick')]).toEqual([id, growthDays, growthDays - 1])
    }
  })

  it('SK-AC-41 a crop one day from ripe ripens as usual, without extra luck, and leaves it for the next crop', () => {
    const state = makeState(NIGHT_3)
    const plot = plant(state, DRAWS_279, 'dewbulb', 2, 'quick')
    night(state)
    expect(seen(plot)).toEqual([3, 'common', 'quick'])
    plot.watered = true
    night(state)
    expect(seen(plot)).toEqual([3, 'common', 'quick'])
    plot.crop = { kind: 'dewbulb', days: 0, withered: false }
    plot.watered = true
    night(state)
    expect(seen(plot)).toEqual([2, 'common', undefined])
  })

  it('SK-AC-41 after a storm a crop gains 2 days and 1 more, never past ripe', () => {
    for (const [kind, days, after, left] of [['sunpod', 0, 3, undefined], ['dewbulb', 0, 3, undefined], ['dewbulb', 1, 3, 'quick'], ['dewbulb', 2, 3, 'quick']] as const) {
      const state = makeState({ day: 2 }) // seed 1, day index 1 is a storm
      const plot = plant(state, DRAWS_571, kind, days, 'quick')
      night(state)
      expect([kind, days, plot.crop?.days, plot.compost]).toEqual([kind, days, after, left])
    }
  })

  it('SK-AC-41 a crop it ripens rolls with the index of that night and a charmwort beside it', () => {
    const ripened = (tile: number, charm: boolean): unknown[] => {
      const state = makeState(NIGHT_3)
      const plot = plant(state, tile, 'dewbulb', 1, 'quick')
      if (charm) plant(state, tile + 1, 'charmwort', 1)
      night(state)
      return seen(plot)
    }
    expect(ripened(tileIndex(8, 7), false)).toEqual([3, 'legendary', undefined]) // clearing.md rule 1.9
    expect(ripened(DRAWS_279, false)).toEqual([3, 'common', undefined])
    expect(ripened(DRAWS_279, true)).toEqual([3, 'rare', undefined])
  })
})

describe('both (rules 7.4, 7.5)', () => {
  it('SK-AC-17, SK-AC-41 stay through a dry night, a withering and a hoe, and serve the next crop', () => {
    for (const kind of BOTH) {
      const state = farmer(kind, { day: 7 })
      const plot = plant(state, tileIndex(10, 9), 'dewbulb', 1, kind, {}, false)
      night(state)
      expect([state.season, plot.crop?.withered, plot.crop?.days, plot.compost]).toEqual(['summer', true, 1, kind])
      plot.watered = true
      night(state)
      expect([plot.crop?.days, plot.compost]).toEqual([1, kind])
      addPlayer(state, 'p1', { tile: { x: 10, y: 10 } }) // back from home, with the hoe in hand
      expect(eventsOfType(act(state, 'useItem', 10, 9), 'cleared')).toHaveLength(1)
      expect([plot.crop, plot.compost]).toEqual([null, kind])
      plant(state, tileIndex(10, 9), 'sunpod', kind === 'rich' ? 3 : 1, kind)
      night(state)
      expect(state.plots[String(tileIndex(10, 9))]).toMatchObject({ crop: { days: kind === 'rich' ? 4 : 3 } })
      expect(state.plots[String(tileIndex(10, 9))]?.compost).toBeUndefined()
    }
  })

  it('SK-AC-18, SK-AC-41 a hastebloom beside a crop uses each up once', () => {
    const state = makeState(NIGHT_3)
    addPlayer(state, 'p1', { tile: tileOfIndex(DRAWS_279 + 2 * MAP_W) })
    plant(state, DRAWS_279 + MAP_W, 'hastebloom', 3)
    const rich = plant(state, DRAWS_279, 'dewbulb', 2, 'rich', {}, false)
    const quick = plant(state, DRAWS_279 + 1, 'sunpod', 0, 'quick', {}, false)
    const { x, y } = tileOfIndex(DRAWS_279 + MAP_W)
    act(state, 'harvest', x, y)
    expect(seen(rich)).toEqual([3, 'rare', undefined])
    expect(seen(quick)).toEqual([2, 'common', undefined])
    quick.watered = true
    night(state)
    expect(quick.crop?.days).toBe(3)
  })
})

describe('determinism', () => {
  it('the same log gives the same farm in one call, in chunks and through replay', () => {
    const settings: WorldSettings = { ...DEFAULT_SETTINGS, weather: 'off' }
    const inventory = slotsWith({
      0: { item: 'hoe', count: 1 },
      1: { item: 'wateringCan', count: 1 },
      2: { item: 'dewbulbSeed', count: 5 },
      3: { item: 'richCompost', count: 1 },
      4: { item: 'quickCompost', count: 1 },
    })
    const log: Intent[] = [joinIntent(0, 'p1', 'Ana', { ...starterRecord('p1', 'Ana', settings.energy), inventory })]
    let t = 0
    const at = (slot: number, tx: number): void => {
      t += TICK_MS
      log.push({ type: 'selectSlot', t, playerId: 'p1', slot }, { type: 'useItem', t, playerId: 'p1', tx, ty: 6 })
    }
    for (const [tx, compost] of [[4, 3], [5, 4]] as const) for (const slot of [0, 1, 2, compost]) at(slot, tx)
    for (let day = 0; day < 2; day++) {
      t += TICK_MS
      log.push({ type: 'sleep', t, playerId: 'p1' })
      t += TICK_MS
      for (const tx of [4, 5]) at(1, tx)
    }
    const until = t + TICK_MS
    const whole = replay(1, log, until, settings)
    expect(reasons(whole.events)).toEqual([])
    expect(eventsOfType(whole.events, 'composted').map((e) => e.kind)).toEqual(['rich', 'quick'])
    expect([4, 5].map((x) => { const p = whole.state.plots[String(tileIndex(x, 6))]; return [p?.crop?.days, p?.compost] })).toEqual([[2, 'rich'], [3, undefined]])

    let chunked = replay(1, [], 0, settings).state
    const events: GameEvent[] = []
    for (let from = 0; from < until; from += TICK_MS) {
      chunked = cloneState(chunked)
      events.push(...advance(chunked, log.filter((i) => i.t >= from && i.t < from + TICK_MS), from + TICK_MS))
    }
    expect(events).toEqual(whole.events)
    expect(hashState(chunked)).toBe(hashState(whole.state))
  })
})
