// What the pack crops do (almanac.md rule 17.6), driven through the real night and the real harvest.
import { describe, expect, it } from 'vitest'
import { auraTiles } from './crop-effects.ts'
import { CROPS, MAP_W, SEASONS, TICK_MS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance } from './farm.ts'
import { tileIndex, tileOfIndex } from './map.ts'
import { rarityOf, rollRarity } from './rarity.ts'
import { fromSave, toSave } from './save.ts'
import { addPlayer, makeState, playerOf, setCrop, setPlot } from './test-helpers.ts'
import type { CropId, CropState, FarmState, PackCropId, Rarity, TileXY } from './types.ts'
import { weatherOn } from './weather.ts'

const MID = tileIndex(13, 7) // rule 15.14: draws 264 on day index 2 of seed 1
const PACK_CROPS = Object.keys(CROPS).filter((c) => CROPS[c as CropId].seedPrice === null) as PackCropId[]

function plant(state: FarmState, tile: number, kind: CropId, days: number, watered = true, rest: Partial<CropState> = {}): void {
  const { x, y } = tileOfIndex(tile)
  setCrop(state, x, y, { kind, days, ...rest }, watered)
}
const cropAt = (state: FarmState, tile: number): CropState | null => state.plots[String(tile)]?.crop ?? null
const night = (state: FarmState): void => endDay(state, true, [])
const wet = (state: FarmState): number[] => Object.keys(state.plots).map(Number).filter((t) => state.plots[String(t)]?.watered === true)

/** A tile of row `y` that rolls as wanted on the state's current day. */
function tileWhere(y: number, ok: (tile: number) => boolean): number {
  const tile = Array.from({ length: 17 }, (_, i) => tileIndex(2 + i, y)).find(ok)
  if (tile === undefined) throw new Error('no such tile')
  return tile
}

function harvest(state: FarmState, at: TileXY): void {
  advance(state, [{ type: 'harvest', t: state.time, playerId: 'p1', tx: at.x, ty: at.y }], state.time + TICK_MS)
}

describe('mistcup (rule 17.6a)', () => {
  function field(season: 'spring' | 'winter', day: number, days: number, watered: boolean): FarmState {
    const state = makeState({ season, day })
    for (let y = 8; y <= 12; y++) for (let x = 8; x <= 12; x++) setPlot(state, x, y)
    plant(state, tileIndex(10, 10), 'mistcup', days, watered)
    return state
  }
  const ring = [9, 10, 11].flatMap((y) => [9, 10, 11].map((x) => tileIndex(x, y)))

  it('AL-AC-50 waters its own and the 8 tiles around it from the first morning, also in frost', () => {
    const clear = field('spring', 4, 0, false) // seed 1, day index 4 is clear
    night(clear)
    expect(wet(clear)).toEqual(ring)

    const winter = SEASONS.indexOf('winter') * 7
    const day = [2, 3, 4, 5, 6, 7].find((d) => weatherOn(1, winter + d - 1, clear.settings) === 'frost') ?? 0
    expect(day).toBeGreaterThan(0)
    const frost = field('winter', day - 1, 0, false)
    night(frost)
    expect(wet(frost)).toEqual(ring)
  })

  it('AL-AC-50 waters nothing on the morning it is ripe', () => {
    const state = field('spring', 4, 4, true)
    night(state)
    expect(cropAt(state, tileIndex(10, 10))?.days).toBe(5)
    expect(wet(state)).toEqual([])
  })

  it('makes no plot, and stops at the map edge', () => {
    const state = makeState({ day: 4 })
    plant(state, tileIndex(1, 6), 'mistcup', 0, false)
    night(state)
    expect(Object.keys(state.plots)).toEqual([String(tileIndex(1, 6))])
  })
})

describe('zestroot (rule 17.6b)', () => {
  it('AL-AC-50 gives 20 energy after the cost, never above the maximum of the farm', () => {
    for (const [max, before, after] of [[100, 50, 69], [100, 1, 20], [100, 100, 100], [200, 190, 200]] as const) {
      const state = makeState({ settings: { energy: max } })
      addPlayer(state, 'p1', { tile: { x: 10, y: 11 }, energy: before })
      plant(state, tileIndex(10, 10), 'zestroot', 3)
      harvest(state, { x: 10, y: 10 })
      expect(playerOf(state, 'p1').energy).toBe(after)
    }
  })

  it('in a wide harvest all costs come first: it cannot pay for another tile of the same press', () => {
    const state = makeState()
    state.upgrades.basket = 3
    addPlayer(state, 'p1', { tile: { x: 10, y: 11 }, facing: 'up', energy: 2 })
    for (let x = 8; x <= 12; x++) plant(state, tileIndex(x, 10), 'zestroot', 3)
    // 5 tiles cost 3, 3 tiles cost 2 (rule 4.4), 4 tiles cost 3.
    harvest(state, { x: 10, y: 10 })
    expect([8, 9, 10, 11, 12].map((x) => cropAt(state, tileIndex(x, 10)) === null)).toEqual([false, true, true, true, false])
    expect(playerOf(state, 'p1').energy).toBe(60)
  })
})

describe('hastebloom (rule 17.6c)', () => {
  function farm(): FarmState {
    const state = makeState({ day: 3 })
    addPlayer(state, 'p1', { tile: { x: 13, y: 9 }, facing: 'up' })
    plant(state, tileIndex(13, 8), 'hastebloom', 3)
    return state
  }

  it('AL-AC-51 ages dry and watered neighbours by 1 and leaves ripe, withered and farther crops alone', () => {
    const state = farm()
    plant(state, tileIndex(12, 7), 'sunpod', 1, false)
    plant(state, tileIndex(14, 9), 'sunpod', 0)
    plant(state, tileIndex(12, 8), 'dewbulb', 3, true, { rarity: 'epic' })
    plant(state, tileIndex(14, 8), 'dewbulb', 1, true, { withered: true })
    plant(state, tileIndex(13, 6), 'sunpod', 1)
    plant(state, tileIndex(14, 7), 'hastebloom', 2)
    plant(state, tileIndex(15, 7), 'sunpod', 1)
    harvest(state, { x: 13, y: 8 })
    expect(cropAt(state, tileIndex(13, 8))).toBeNull()
    expect(cropAt(state, tileIndex(12, 7))?.days).toBe(2)
    expect(cropAt(state, tileIndex(14, 9))?.days).toBe(1)
    expect(cropAt(state, tileIndex(12, 8))).toEqual({ kind: 'dewbulb', days: 3, withered: false, rarity: 'epic' })
    expect(cropAt(state, tileIndex(14, 8))).toEqual({ kind: 'dewbulb', days: 1, withered: true })
    expect(cropAt(state, tileIndex(13, 6))?.days).toBe(1)
    // The hastebloom it made ripe does not set off.
    expect(cropAt(state, tileIndex(14, 7))?.days).toBe(3)
    expect(cropAt(state, tileIndex(15, 7))?.days).toBe(1)
  })

  it('AL-AC-51 a crop it makes ripe rolls now, with the day of today and without a charmwort', () => {
    for (const [tile, rarity] of [[MID, 'common'], [tileIndex(5, 7), 'rare']] as const) {
      const state = makeState({ day: 3 })
      const { x, y } = tileOfIndex(tile)
      addPlayer(state, 'p1', { tile: { x, y: y + 2 }, facing: 'up' })
      plant(state, tileIndex(x, y + 1), 'hastebloom', 3)
      plant(state, tileIndex(x + 1, y), 'charmwort', 1)
      plant(state, tile, 'dewbulb', 2)
      harvest(state, { x, y: y + 1 })
      expect([cropAt(state, tile)?.days, rarityOf(cropAt(state, tile) ?? {})]).toEqual([3, rarity])
    }
  })

  it('an echopod it makes ripe copies at once, with the season of the next morning', () => {
    const state = farm()
    plant(state, tileIndex(12, 7), 'echopod', 3)
    plant(state, tileIndex(11, 7), 'dewbulb', 1)
    plant(state, tileIndex(11, 6), 'sunpod', 1)
    const last = JSON.parse(JSON.stringify(state)) as FarmState
    harvest(state, { x: 13, y: 8 })
    expect(cropAt(state, tileIndex(12, 7))).toMatchObject({ kind: 'dewbulb', days: 3 })
    last.day = 7
    harvest(last, { x: 13, y: 8 })
    expect(cropAt(last, tileIndex(12, 7))).toMatchObject({ kind: 'sunpod', days: 4 })
  })

  it('in a wide harvest it acts after every tile is picked, so a regrowing crop beside it starts 1 day on', () => {
    for (const target of [12, 13]) {
      const state = farm()
      state.upgrades.basket = 2
      plant(state, tileIndex(12, 8), 'sunpod', 4)
      harvest(state, { x: target, y: 8 })
      expect(cropAt(state, tileIndex(12, 8))?.days).toBe(3)
    }
  })
})

describe('charmwort (rule 17.6d)', () => {
  function ripened(tile: number, charms: readonly (readonly [number, number, boolean])[], rarity: 'off' | 'normal' | 'lucky' = 'normal'): Rarity {
    const state = makeState({ day: 3, settings: { rarity } })
    plant(state, tile, 'dewbulb', 2)
    for (const [offset, days, watered] of charms) plant(state, tile + offset, 'charmwort', days, watered)
    night(state)
    return rarityOf(cropAt(state, tile) ?? {})
  }

  it('AL-AC-52 a growing, watered one beside the crop doubles the rare chances', () => {
    const edge = tileIndex(0, 7) // the vector of rule 15.14: draws 279
    for (const tile of [edge, MID]) {
      expect(ripened(tile, [])).toBe('common')
      for (const offset of [1, MAP_W, 1 - MAP_W]) expect(ripened(tile, [[offset, 1, true]])).toBe('rare')
      expect(ripened(tile, [[1, 1, false]])).toBe('common')
      expect(ripened(tile, [[1, 6, true]])).toBe('common')
      expect(ripened(tile, [[2, 1, true]])).toBe('common')
      expect(ripened(tile, [[1, 1, true]], 'off')).toBe('common')
    }
  })

  it('AL-AC-52 the start of the night counts: one that ripens in the same night still helps, before or after the crop', () => {
    expect(ripened(MID, [[-1, 5, true]])).toBe('rare')
    expect(ripened(MID, [[1, 5, true]])).toBe('rare')
  })

  it('AL-AC-52 two act as one, and with lucky the factor is 4', () => {
    const roll = (tile: number, luck: number): Rarity => rollRarity(1, 2, tile, luck)
    const tile = tileWhere(10, (t) => roll(t, 2) === 'common' && roll(t, 4) !== 'common')
    expect(ripened(tile, [[1, 1, true], [-1, 1, true]])).toBe('common')
    expect(ripened(tile, [], 'lucky')).toBe('common')
    expect(ripened(tile, [[1, 1, true]], 'lucky')).toBe(roll(tile, 4))
    expect(roll(tile, 8)).toBe(roll(tile, 4))
  })
})

describe('echopod (rule 17.6e)', () => {
  const AT = tileIndex(10, 10)
  function echo(crops: readonly (readonly [number, CropId, number, Partial<CropState>?])[], options: Parameters<typeof makeState>[0] = {}): CropState | null {
    const state = makeState({ day: 3, ...options })
    plant(state, AT, 'echopod', 3)
    for (const [offset, kind, days, rest] of crops) plant(state, AT + offset, kind, days, true, rest)
    night(state)
    const save = toSave(state)
    expect(toSave(fromSave(JSON.parse(JSON.stringify(save))) as FarmState)).toEqual(save)
    return cropAt(state, AT)
  }

  it('AL-AC-53 turns into the dearest live shop crop beside it, growing or ripe, and is at least rare', () => {
    expect(echo([[1, 'sunpod', 0], [-1, 'dewbulb', 0]])).toMatchObject({ kind: 'dewbulb', days: 3, withered: false })
    expect(echo([[1, 'sunpod', 4], [-1, 'dewbulb', 1, { withered: true }]])).toMatchObject({ kind: 'sunpod', days: 4 })
    expect(echo([[1, 'sunpod', 0], [2, 'dewbulb', 0]])).toMatchObject({ kind: 'sunpod' })
    for (let seed = 1; seed <= 40; seed++) {
      const own = rollRarity(seed, 2, AT, 1)
      expect(echo([[1, 'dewbulb', 0]], { seed })?.rarity).toBe(own === 'common' ? 'rare' : own)
    }
  })

  it('AL-AC-53 with rarity off the copy is common', () => {
    expect(echo([[1, 'dewbulb', 0]], { settings: { rarity: 'off' } })).toEqual({ kind: 'dewbulb', days: 3, withered: false })
  })

  it('AL-AC-53 on the last night of a season it skips a crop that would wither', () => {
    expect(echo([[1, 'dewbulb', 0], [-1, 'sunpod', 0]], { day: 7 })).toMatchObject({ kind: 'sunpod', withered: false })
    expect(echo([[1, 'dewbulb', 0]], { day: 7 })?.kind).toBe('echopod')
    expect(echo([[1, 'dewbulb', 0], [-1, 'sunpod', 0]], { day: 7, settings: { seasonDays: 14 } })?.kind).toBe('dewbulb')
  })

  it('AL-AC-53 alone or beside pack crops only it stays a ripe echopod with its own roll, on later nights too', () => {
    const state = makeState({ day: 3 })
    plant(state, AT, 'echopod', 3)
    plant(state, AT + 1, 'gildplum', 1)
    night(state)
    const own = rollRarity(1, 2, AT, 1)
    const want = { kind: 'echopod', days: 4, withered: false, ...(own === 'common' ? {} : { rarity: own }) }
    expect(cropAt(state, AT)).toEqual(want)
    plant(state, AT - 1, 'dewbulb', 0)
    night(state)
    expect(cropAt(state, AT)).toEqual(want)
  })

  it('AL-AC-53 two of them copy in ascending tile order, so the second can copy the first', () => {
    const state = makeState({ day: 3 })
    plant(state, AT, 'echopod', 3)
    plant(state, AT + 1, 'echopod', 3)
    plant(state, AT - 1, 'dewbulb', 0)
    night(state)
    expect([AT, AT + 1].map((t) => cropAt(state, t)?.kind)).toEqual(['dewbulb', 'dewbulb'])
  })
})

describe('every pack crop (rules 17.2, 17.7)', () => {
  it('AL-AC-54 survives the four season changes and the save round trip at every growth day', () => {
    for (const kind of PACK_CROPS) {
      for (let days = 0; days <= CROPS[kind].growthDays; days++) {
        for (const season of SEASONS) {
          const state = makeState({ season, day: 7 })
          plant(state, MID, kind, days, false)
          night(state)
          expect(state.season).not.toBe(season)
          expect(cropAt(state, MID)).toEqual({ kind, days, withered: false })
          const save = toSave(state)
          const loaded = fromSave(JSON.parse(JSON.stringify(save)))
          expect(loaded === null ? null : toSave(loaded)).toEqual(save)
        }
      }
    }
  })
})

describe('auraTiles (rule 17.11)', () => {
  it('gives the tiles a growing mistcup or a growing, watered charmwort helps, else nothing', () => {
    const state = makeState()
    plant(state, MID, 'mistcup', 0, false)
    expect(auraTiles(state, MID)).toHaveLength(9)
    plant(state, MID, 'mistcup', 5)
    expect(auraTiles(state, MID)).toEqual([])
    plant(state, MID, 'charmwort', 0)
    expect(auraTiles(state, MID)).toHaveLength(8)
    expect(auraTiles(state, MID)).not.toContain(MID)
    plant(state, MID, 'charmwort', 0, false)
    expect(auraTiles(state, MID)).toEqual([])
    plant(state, MID, 'gildplum', 0)
    expect(auraTiles(state, MID)).toEqual([])
    expect(auraTiles(state, MID + 1)).toEqual([])
    const off = makeState({ settings: { rarity: 'off' } })
    plant(off, MID, 'charmwort', 0)
    expect(auraTiles(off, MID)).toEqual([])
  })
})
