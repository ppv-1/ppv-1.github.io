// Cross-module scenarios through `advance`: the coverage list of specs/guide/verification.md item 6, one named test
// each, plus a performance guard over a full year.
import { describe, expect, it } from 'vitest'
import {
  DAYS_PER_SEASON,
  DEFAULT_SETTINGS,
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  MAP_W,
  MAX_ENERGY,
  MAX_PLAYERS,
  MS_PER_DAY,
  PASS_OUT_ENERGY,
  SAVE_VERSION,
  SEASONS,
  STARTING_GOLD,
  TICK_MS,
} from './constants.ts'
import { binValue } from './economy.ts'
import { advance, createFarm } from './farm.ts'
import { hashState } from './hash.ts'
import { tileIndex } from './map.ts'
import { replay } from './replay.ts'
import { fromSave, toSave } from './save.ts'
import {
  addPlayer,
  clockMsAt,
  eventsOfType,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setSlot,
} from './test-helpers.ts'
import type { FarmState, Intent } from './types.ts'

/** Upper bound of the year-long performance guard. */
const PERF_TIMEOUT_MS = 5000
const P = 'p1'
const CAN = 1
const SEEDS = 2
/** Soil tiles in reach of spawn 0 (4,5). */
const WET = { x: 4, y: 6 }
const DRY = { x: 5, y: 6 }

function use(t: number, tx: number, ty: number, playerId = P): Intent {
  return { type: 'useItem', t, playerId, tx, ty }
}
function select(t: number, slot: number, playerId = P): Intent {
  return { type: 'selectSlot', t, playerId, slot }
}
function plotOf(state: FarmState, tile: { x: number; y: number }): FarmState['plots'][string] | undefined {
  return state.plots[String(tile.y * MAP_W + tile.x)]
}

/** Solo farm: p1 tills and plants WET and DRY on day 1 and waters only WET. Returns the state at 06:01 of day 1. */
function plantedFarm(): FarmState {
  const state = createFarm(1, { ...DEFAULT_SETTINGS, weather: 'off' }) // rain and storm change growth and watering
  advance(
    state,
    [
      joinIntent(0, P),
      use(10, WET.x, WET.y),
      use(20, DRY.x, DRY.y),
      select(30, SEEDS),
      use(40, WET.x, WET.y),
      use(50, DRY.x, DRY.y),
      select(60, CAN),
      use(70, WET.x, WET.y),
    ],
    400,
  )
  return state
}

/** Runs to the next forced day end, with `intents` applied first (their t must be >= state.time). */
function toNextDay(state: FarmState, intents: Intent[] = []): void {
  advance(state, intents, state.time + (MS_PER_DAY - state.clockMs))
}

describe('required coverage (specs/guide/verification.md 6)', () => {
  it('growth per day: a watered crop gains exactly one day at each day end until ripe', () => {
    const state = plantedFarm()
    const seen: number[] = []
    for (let day = 0; day < 4; day++) {
      if (day > 0) advance(state, [use(state.time, WET.x, WET.y)], state.time + TICK_MS)
      toNextDay(state)
      seen.push(plotOf(state, WET)?.crop?.days ?? -1)
    }
    expect(seen).toEqual([1, 2, 3, 3])
  })

  it('watering: a watered crop grows and an unwatered one does not, and neither dies', () => {
    const state = plantedFarm()
    toNextDay(state)
    expect(plotOf(state, WET)).toEqual({ watered: false, crop: { kind: 'dewbulb', days: 1, withered: false } })
    expect(plotOf(state, DRY)).toEqual({ watered: false, crop: { kind: 'dewbulb', days: 0, withered: false } })
    toNextDay(state)
    expect(plotOf(state, DRY)?.crop).toEqual({ kind: 'dewbulb', days: 0, withered: false })
  })

  it('season wither: at the season change out-of-season crops wither and in-season ones live', () => {
    const state = makeState({ day: DAYS_PER_SEASON, clockMs: MS_PER_DAY - 10 * TICK_MS })
    setCrop(state, 10, 10, { kind: 'dewbulb', days: 1 })
    setCrop(state, 11, 10, { kind: 'sunpod', days: 1 })
    const events = advance(state, [], state.time + 10 * TICK_MS)
    expect(state.season).toBe(SEASONS[1])
    expect(plotOf(state, { x: 10, y: 10 })?.crop?.withered).toBe(true)
    expect(plotOf(state, { x: 11, y: 10 })?.crop?.withered).toBe(false)
    expect(eventsOfType(events, 'withered').map((e) => e.tiles)).toEqual([[tileIndex(10, 10)]])
  })

  it('energy: each action costs its constant, and passing out sets PASS_OUT_ENERGY', () => {
    const state = plantedFarm()
    expect(playerOf(state, P).energy).toBe(MAX_ENERGY - 2 * ENERGY_HOE - 2 * ENERGY_PLANT - ENERGY_WATER)
    setCrop(state, 3, 6, { kind: 'dewbulb', days: 3 })
    const before = playerOf(state, P).energy
    advance(state, [{ type: 'harvest', t: state.time, playerId: P, tx: 3, ty: 6 }], state.time + TICK_MS)
    expect(playerOf(state, P).energy).toBe(before - ENERGY_HARVEST)
    const events = advance(state, [], state.time + MS_PER_DAY - state.clockMs)
    expect(eventsOfType(events, 'dayEnded')[0]?.passedOut).toEqual([P])
    expect(playerOf(state, P).energy).toBe(PASS_OUT_ENERGY)
  })

  it('buy and sell maths: seeds cost count x price from the shared gold; the bin pays count x sell price', () => {
    const state = makeState({ clockMs: clockMsAt(9, 0) })
    addPlayer(state, 'buyer', { tile: { x: 14, y: 4 } })
    addPlayer(state, 'seller', { tile: { x: 21, y: 5 } }) // below the bin (21,4)
    setSlot(state, 'seller', 3, { item: 'dewbulb', count: 2 })
    setSlot(state, 'seller', 4, { item: 'sunpod', count: 1 })
    const t = state.time
    const events = advance(
      state,
      [
        { type: 'buy', t, playerId: 'buyer', item: 'dewbulbSeed', count: 3 },
        { type: 'ship', t, playerId: 'seller', slot: 3, count: 2 },
        { type: 'ship', t, playerId: 'seller', slot: 4, count: 1 },
      ],
      t + TICK_MS,
    )
    expect(eventsOfType(events, 'bought')[0]?.cost).toBe(3 * 20)
    expect(state.gold).toBe(STARTING_GOLD - 60)
    expect(binValue(state)).toBe(2 * 50 + 30)
    const end = advance(state, [], state.time + MS_PER_DAY - state.clockMs)
    expect(eventsOfType(end, 'dayEnded')[0]?.earnings).toBe(130)
    expect(state.gold).toBe(STARTING_GOLD - 60 + 130)
    expect(state.bin).toEqual([])
  })

  it('versioned save round trip: a version-1 save loads, saves equal and restores each player on rejoin', () => {
    const state = plantedFarm()
    toNextDay(state)
    const save = toSave(state)
    expect(save.version).toBe(SAVE_VERSION)
    const loaded = fromSave(JSON.parse(JSON.stringify(save)))
    expect(loaded).not.toBeNull()
    if (loaded === null) return
    expect(toSave(loaded)).toEqual(save)
    expect(loaded.players).toEqual({})
    const events = advance(loaded, [joinIntent(loaded.time, P)], loaded.time + TICK_MS)
    expect(eventsOfType(events, 'playerJoined')[0]?.restored).toBe(true)
    expect(playerOf(loaded, P).inventory).toEqual(playerOf(state, P).inventory)
    expect(fromSave({ ...save, version: SAVE_VERSION + 1 })).toBeNull()
  })

  it('determinism replay: the same seed and log give the same hash; another seed does not', () => {
    const log: Intent[] = [
      joinIntent(0, P),
      use(10, WET.x, WET.y),
      { type: 'move', run: false, t: 20, playerId: P, dx: 1, dy: 1 },
      { type: 'move', run: false, t: 2000, playerId: P, dx: 0, dy: 0 },
    ]
    const until = 2 * MS_PER_DAY
    const hash = hashState(replay(7, log, until).state)
    expect(hashState(replay(7, log, until).state)).toBe(hash)
    expect(hashState(replay(8, log, until).state)).not.toBe(hash)
  })

  it('4-player cap: four joins succeed, a fifth is farmFull until someone leaves', () => {
    const state = createFarm(1)
    const ids = ['a', 'b', 'c', 'd', 'e']
    const events = advance(state, ids.map((id) => joinIntent(0, id)), TICK_MS)
    expect(eventsOfType(events, 'playerJoined').map((e) => e.playerId)).toEqual(ids.slice(0, MAX_PLAYERS))
    expect(eventsOfType(events, 'rejected').map((e) => [e.playerId, e.reason])).toEqual([['e', 'farmFull']])
    const later = advance(state, [{ type: 'leave', t: 10, playerId: 'b' }, joinIntent(10, 'e')], 20)
    expect(eventTypes(later)).toEqual(['playerLeft', 'playerJoined'])
    expect(playerOf(state, 'e').spawnIndex).toBe(1)
  })
})

function eventTypes(events: readonly { type: string }[]): string[] {
  return events.map((e) => e.type)
}

describe('performance guard', () => {
  // The vitest timeout is the bound (no clock is read in this folder); the verbose reporter prints the duration.
  it('advances an empty farm and a farm with one idle player through a year, one advance per day', () => {
    const days = DAYS_PER_SEASON * SEASONS.length
    for (const withPlayer of [false, true]) {
      const state = createFarm(3)
      if (withPlayer) advance(state, [joinIntent(0, P)], TICK_MS)
      let dayEnds = 0
      for (let day = 0; day < days; day++) {
        dayEnds += eventsOfType(advance(state, [], state.time + MS_PER_DAY - state.clockMs), 'dayEnded').length
      }
      expect(dayEnds).toBe(days)
      expect(state.year).toBe(2)
      expect(Object.keys(state.players)).toHaveLength(withPlayer ? 1 : 0)
    }
  }, PERF_TIMEOUT_MS)

  it('runs a full day with a player held against a wall (every tick simulated) inside the bound', () => {
    const state = createFarm(3)
    advance(state, [joinIntent(0, P), { type: 'move', run: false, t: 0, playerId: P, dx: 1, dy: -1 }], TICK_MS)
    advance(state, [], MS_PER_DAY + TICK_MS)
    expect(state.day).toBe(2)
    expect(playerOf(state, P).x).toBe(4500)
  }, PERF_TIMEOUT_MS)
})
