// almanac.md rule 5 through the engine: buying, laying, lifting and the morning water. The flow maths is in channels.test.ts.
import { describe, expect, it } from 'vitest'
import { canHoldChannel, fedChannels, hasChannel } from './channels.ts'
import { CHANNEL_PRICE, ENERGY_CHANNEL, MAP_W, MAX_PLAYERS, MAX_STACK, SEASONS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance, canUseItem, validateIntent } from './farm.ts'
import { COUNTER_TILE, plotAt, spawnTile, tileAt, tileIndex } from './map.ts'
import { nextInt } from './rng.ts'
import { fromSave, toSave } from './save.ts'
import { actionTiles, useItemTiles } from './swath.ts'
import {
  addPlayer,
  centreOf,
  clockMsAt,
  cloneState,
  eventsOfType,
  eventTypes,
  fillInventory,
  makeState,
  playerOf,
  setCrop,
  setEnergy,
  setGold,
  setPlot,
  slotsWith,
} from './test-helpers.ts'
import type { FarmDate } from './clock.ts'
import type { CropState, FarmState, GameEvent, TileXY } from './types.ts'
import { weatherToday } from './weather.ts'

const HOME: TileXY = { x: 10, y: 10 } // soil, surrounded by soil
const TX = 10
const TY = 11
const HOE_SLOT = 0
const CAN_SLOT = 1
const SEED_SLOT = 2
const CHANNEL_SLOT = 3
const SHORE: TileXY = { x: 30, y: 5 } // path, with the pond above it

function farm(slot = CHANNEL_SLOT, tile = HOME, count = 5, date: Partial<FarmDate> = {}): FarmState {
  const state = makeState(date)
  addPlayer(state, 'p1', {
    tile,
    selectedSlot: slot,
    inventory: slotsWith({
      [HOE_SLOT]: { item: 'hoe', count: 1 },
      [CAN_SLOT]: { item: 'wateringCan', count: 1 },
      [SEED_SLOT]: { item: 'dewbulbSeed', count: 9 },
      [CHANNEL_SLOT]: { item: 'channel', count },
    }),
  })
  return state
}

function use(state: FarmState, tx = TX, ty = TY): GameEvent[] {
  return advance(state, [{ type: 'useItem', t: state.time, playerId: 'p1', tx, ty }], state.time + 10)
}

/** The use is refused with this reason and nothing but the clock changes. */
function refused(state: FarmState, reason: string, tx = TX, ty = TY): void {
  const control = cloneState(state)
  advance(control, [], control.time + 10)
  expect(canUseItem(state, 'p1', tx, ty)).toBe(reason)
  expect(useItemTiles(state, 'p1', tx, ty)).toEqual([])
  expect(use(state, tx, ty)).toMatchObject([{ type: 'rejected', reason }])
  expect(state).toEqual(control)
}

function channelsInBags(state: FarmState): number {
  return Object.values(state.players)
    .flatMap((p) => p.inventory)
    .reduce((sum, s) => sum + (s?.item === 'channel' ? s.count : 0), 0)
}

describe('buying channels (rule 5.1)', () => {
  it('sells them in every season, out of the shared gold', () => {
    for (const season of SEASONS) {
      const state = makeState({ season, clockMs: clockMsAt(9, 0), gold: CHANNEL_PRICE * 3 })
      addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 } })
      const buy = { type: 'buy', t: 0, playerId: 'p1', item: 'channel', count: 3 } as const
      expect(advance(state, [buy], 10)).toEqual([{ type: 'bought', t: 0, playerId: 'p1', item: 'channel', count: 3, cost: 90 }])
      expect([state.gold, channelsInBags(state)]).toEqual([0, 3])
      expect(validateIntent(state, buy)).toBe('notEnoughGold')
    }
  })
})

describe('laying a channel (rule 5.2, AL-AC-14)', () => {
  it('AL-AC-14 lays on soil and path: one item, 2 energy, one event; state.rng is not drawn', () => {
    for (const [stand, target] of [[HOME, { x: TX, y: TY }], [{ x: 19, y: 10 }, { x: 20, y: 10 }]] as const) {
      const state = farm(CHANNEL_SLOT, stand)
      const rng = state.rng
      expect(actionTiles(state, 'p1', target.x, target.y)).toEqual([target])
      expect(use(state, target.x, target.y)).toEqual([{ type: 'channelLaid', t: 0, playerId: 'p1', tx: target.x, ty: target.y }])
      expect(state.channels).toEqual([tileIndex(target.x, target.y)])
      expect(channelsInBags(state)).toBe(4)
      expect(playerOf(state, 'p1').energy).toBe(100 - ENERGY_CHANNEL)
      expect(state.rng).toBe(rng)
    }
  })

  it('AL-AC-14 on tilled soil the plot entry goes away, watered or not', () => {
    const state = farm()
    setPlot(state, TX, TY, { watered: true, crop: null })
    expect(eventTypes(use(state))).toEqual(['channelLaid'])
    expect(state.plots).toEqual({})
  })

  it('keeps the list ascending, and the last channel empties the slot', () => {
    const state = farm(CHANNEL_SLOT, HOME, 3)
    for (const [x, y] of [[11, 11], [9, 9], [10, 11]] as const) use(state, x, y)
    expect(state.channels).toEqual([tileIndex(9, 9), tileIndex(10, 11), tileIndex(11, 11)])
    expect(playerOf(state, 'p1').inventory[CHANNEL_SLOT]).toBeNull()
    refused(state, 'noItem')
  })

  it('AL-AC-14 is refused on a spawn tile, a channel, a wrong terrain, and any crop', () => {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const spawn = spawnTile(i)
      refused(farm(CHANNEL_SLOT, { x: spawn.x, y: spawn.y + 1 }), 'cannotPlace', spawn.x, spawn.y)
    }
    const twice = farm()
    use(twice)
    refused(twice, 'cannotPlace')
    refused(farm(CHANNEL_SLOT, SHORE), 'cannotPlace', SHORE.x, SHORE.y - 1) // water
    for (const crop of [{ days: 1 }, { days: 3 }, { withered: true }] as Partial<CropState>[]) {
      const planted = farm()
      setCrop(planted, TX, TY, { kind: 'dewbulb', ...crop })
      refused(planted, 'occupied')
    }
  })

  it('checks outOfReach first and noEnergy last', () => {
    const state = farm()
    setEnergy(state, 'p1', ENERGY_CHANNEL - 1)
    refused(state, 'outOfReach', TX, TY + 1)
    refused(state, 'noEnergy')
    setCrop(state, TX, TY, { kind: 'dewbulb' })
    refused(state, 'occupied')
    setEnergy(state, 'p1', ENERGY_CHANNEL)
    expect(eventTypes(use(state, TX - 1))).toEqual(['channelLaid'])
    expect(playerOf(state, 'p1').energy).toBe(0)
  })

  it('a fed channel waters nothing on the day it is laid', () => {
    const state = farm(CHANNEL_SLOT, { x: 30, y: 6 })
    setPlot(state, 31, 6)
    use(state, SHORE.x, SHORE.y)
    expect(fedChannels(state)).toEqual([tileIndex(SHORE.x, SHORE.y)])
    expect(plotAt(state, 31, 6)?.watered).toBe(false)
  })
})

describe('lifting a channel (rule 5.3, AL-AC-14)', () => {
  function laid(at: TileXY = { x: TX, y: TY }, stand = HOME, day = 1): FarmState {
    const state = farm(HOE_SLOT, stand, 5, { day })
    state.channels = [tileIndex(at.x, at.y)]
    return state
  }

  it('AL-AC-14 soil becomes a tilled plot, the item returns, 2 energy; not a tilled event', () => {
    const state = laid()
    const rng = state.rng
    expect(use(state)).toEqual([{ type: 'channelLifted', t: 0, playerId: 'p1', tx: TX, ty: TY }])
    expect([state.channels, state.plots]).toEqual([[], { [tileIndex(TX, TY)]: { watered: false, crop: null } }])
    expect([channelsInBags(state), playerOf(state, 'p1').energy, state.rng]).toEqual([6, 100 - ENERGY_CHANNEL, rng])
  })

  it('AL-AC-14 path becomes path again, without a plot', () => {
    const state = laid({ x: 20, y: 10 }, { x: 19, y: 10 })
    expect(eventTypes(use(state, 20, 10))).toEqual(['channelLifted'])
    expect([state.channels, state.plots]).toEqual([[], {}])
    refused(state, 'notTillable', 20, 10)
  })

  it('in rain the plot starts watered', () => {
    const state = laid(undefined, undefined, 3) // seed 1, spring 3: rain
    expect(weatherToday(state)).toBe('rain')
    use(state)
    expect(plotAt(state, TX, TY)).toEqual({ watered: true, crop: null })
  })

  it('a full bag is inventoryFull, after noEnergy; a channel stack with room takes it', () => {
    const state = laid()
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    playerOf(state, 'p1').inventory[CHANNEL_SLOT] = { item: 'channel', count: MAX_STACK }
    refused(state, 'inventoryFull')
    setEnergy(state, 'p1', ENERGY_CHANNEL - 1)
    refused(state, 'noEnergy')
    setEnergy(state, 'p1', ENERGY_CHANNEL) // less than a hoe stroke, enough to lift
    playerOf(state, 'p1').inventory[CHANNEL_SLOT] = { item: 'channel', count: MAX_STACK - 1 }
    expect(eventTypes(use(state))).toEqual(['channelLifted'])
    expect(channelsInBags(state)).toBe(MAX_STACK)
  })

  it('rule 4.3c: a wide hoe lifts the target only, and tills around a channel beside it', () => {
    const state = laid()
    state.upgrades.hoe = 3
    expect(actionTiles(state, 'p1', TX, TY)).toEqual([{ x: TX, y: TY }])
    expect(eventTypes(use(state))).toEqual(['channelLifted'])
    expect(Object.keys(state.plots)).toHaveLength(1)

    const beside = laid({ x: TX - 1, y: TY })
    beside.settings.overgrowth = 'off' // else a log on (12,11), which a wide hoe skips (clearing.md rules 3.9 and 3.13c)
    beside.upgrades.hoe = 3
    expect(eventsOfType(use(beside), 'tilled').map((e) => e.tx)).toEqual([10, 11, 8, 12])
    expect(beside.channels).toEqual([tileIndex(TX - 1, TY)])
  })

  it('a wide hoe beside two channels pays for the tiles it tills', () => {
    const state = laid({ x: TX - 1, y: TY })
    state.channels.push(tileIndex(TX + 1, TY))
    state.upgrades.hoe = 2
    use(state)
    expect(playerOf(state, 'p1').energy).toBe(96)
  })

  it('can and seeds find no plot on a channel, and there is nothing to harvest', () => {
    for (const slot of [CAN_SLOT, SEED_SLOT]) {
      const state = laid()
      playerOf(state, 'p1').selectedSlot = slot
      refused(state, 'notTilled')
    }
    expect(validateIntent(laid(), { type: 'harvest', t: 0, playerId: 'p1', tx: TX, ty: TY })).toBe('nothingToHarvest')
  })
})

describe('walking (rule 5.6)', () => {
  it('a channel never blocks a step', () => {
    const state = farm()
    state.channels = [tileIndex(TX, TY)]
    advance(state, [{ type: 'move', run: false, t: 0, playerId: 'p1', dx: 0, dy: 1 }], 500)
    expect(playerOf(state, 'p1').y).toBeGreaterThan(centreOf(HOME).y)
  })
})

describe('morning water (rules 5.5, 8 step 8)', () => {
  /** Two plots beside a channel on the shore and one far away. */
  function field(date: Partial<FarmDate>, seed = 1): FarmState {
    const state = makeState({ ...date, seed })
    state.channels = [tileIndex(SHORE.x, SHORE.y)]
    for (const x of [29, 31, 35]) setPlot(state, x, 6)
    return state
  }
  const wet = (state: FarmState): (boolean | undefined)[] => [29, 31, 35].map((x) => plotAt(state, x, 6)?.watered)
  const night = (state: FarmState): string => {
    endDay(state, false, [])
    return weatherToday(state)
  }

  it('waters the 8 tiles around a fed channel and no others; rain waters all', () => {
    const state = field({ day: 4 })
    expect([night(state), wet(state)]).toEqual(['clear', [true, true, false]])
    expect([night(state), wet(state)]).toEqual(['rain', [true, true, true]])
    expect(state.channels).toEqual([tileIndex(SHORE.x, SHORE.y)])
  })

  it('AL-AC-5 on frost the plots stay dry and the can works; the next clear morning they are watered', () => {
    const state = field({ season: 'winter', day: 3 }, 1) // seed 1: winter 4 frost, winter 5 clear
    expect([night(state), wet(state)]).toEqual(['frost', [false, false, false]])
    addPlayer(state, 'p1', { tile: { x: 30, y: 6 }, selectedSlot: CAN_SLOT })
    expect(eventTypes(use(state, 29, 6))).toEqual(['watered'])
    expect([night(state), wet(state)]).toEqual(['clear', [true, true, false]])
  })

  it('a plot watered in the morning grows its crop that night; a channel stays over a season change', () => {
    const state = field({ day: 4 })
    setCrop(state, 29, 6, { kind: 'dewbulb' })
    night(state)
    expect(plotAt(state, 29, 6)?.crop?.days).toBe(0)
    night(state)
    expect(plotAt(state, 29, 6)?.crop?.days).toBe(1)
    while (state.season === 'spring') night(state)
    expect(state.channels).toHaveLength(1)
  })

  it('the sluice bought at the counter takes the water from 12 to 28 tiles', () => {
    const state = makeState({ day: 4, clockMs: clockMsAt(9, 0) })
    for (let x = 30; x > 10; x--) state.channels.push(tileIndex(x, 5))
    state.channels.sort((a, b) => a - b)
    setPlot(state, 18, 6) // beside tile 12 (19,5) only
    setPlot(state, 17, 6) // beside tile 13 (18,5)
    const dry = cloneState(state)
    night(dry)
    expect([18, 17].map((x) => plotAt(dry, x, 6)?.watered)).toEqual([true, false])
    addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 } })
    setGold(state, 800)
    expect(eventTypes(advance(state, [{ type: 'upgrade', t: 0, playerId: 'p1', line: 'sluice', level: 2 }], 10))).toEqual(['upgraded'])
    night(state)
    expect([18, 17].map((x) => plotAt(state, x, 6)?.watered)).toEqual([true, true])
  })
})

describe('random play', () => {
  it('laying, lifting, hoeing, planting and day ends keep a valid save and lose no channel', () => {
    const TOTAL = MAX_STACK + 4
    const seen = new Set<string>()
    for (let seed = 1; seed <= 6; seed++) {
      const dice = { rng: seed * 7919 }
      const state = makeState({ seed })
      state.upgrades = { hoe: ((seed % 3) + 1) as 1 | 2 | 3, wateringCan: 2, basket: 1, sluice: 2, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 }
      const player = addPlayer(state, 'p1', {
        inventory: slotsWith({
          0: { item: 'hoe', count: 1 },
          1: { item: 'wateringCan', count: 1 },
          2: { item: 'dewbulbSeed', count: MAX_STACK },
          3: { item: 'channel', count: MAX_STACK },
        }),
      })
      state.channels = [0, 1, 2, 3].map((dx) => tileIndex((seed % 3 === 0 ? 4 : 28) + dx, 6))
      if (seed % 2 === 0) fillInventory(state, 'p1', { item: 'hoe', count: 1 })
      for (let i = 0; i < 400; i++) {
        // A small patch across soil, the path row, a spawn tile and the pond's shore.
        const left = seed % 3 === 0 ? 4 : 28
        const tile = { x: left + nextInt(dice, 4), y: 5 + nextInt(dice, 3) }
        Object.assign(player, centreOf(tile))
        player.facing = nextInt(dice, 2) === 0 ? 'down' : 'left'
        player.selectedSlot = [HOE_SLOT, HOE_SLOT, CAN_SLOT, SEED_SLOT, CHANNEL_SLOT, CHANNEL_SLOT][nextInt(dice, 6)] ?? 0
        const rng = state.rng
        const tx = tile.x + nextInt(dice, 3) - 1
        const ty = tile.y + nextInt(dice, 3) - 1
        const want = useItemTiles(state, 'p1', tx, ty)
        const events = use(state, tx, ty)
        for (const e of events) seen.add(e.type === 'rejected' ? e.reason : e.type)
        expect(events.filter((e) => e.type !== 'rejected').map((e) => ('tx' in e ? { x: e.tx, y: e.ty } : null))).toEqual(want)
        expect(state.rng).toBe(rng)
        if (nextInt(dice, 30) === 0) endDay(state, false, [])

        expect(state.channels.length + channelsInBags(state)).toBe(TOTAL)
        expect(state.channels.every((t) => canHoldChannel(t) && hasChannel(state, t) && !Object.hasOwn(state.plots, String(t)))).toBe(true)
        for (const key of Object.keys(state.plots)) expect(tileAt(Number(key) % MAP_W, Math.floor(Number(key) / MAP_W))).toBe('soil')
        if (i % 4 !== 0) continue // a round trip is slow
        const save = toSave(state)
        const back = fromSave(JSON.parse(JSON.stringify(save)))
        expect(back === null ? null : toSave(back)).toEqual(save)
      }
    }
    for (const type of ['channelLaid', 'channelLifted', 'tilled', 'planted', 'cannotPlace', 'occupied', 'noEnergy', 'inventoryFull']) {
      expect([...seen]).toContain(type)
    }
  })
})
