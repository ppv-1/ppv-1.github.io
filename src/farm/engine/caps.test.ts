// Numeric caps of a save and the saturation of live play at them (specs/farm/game.md rules 17.2 and 17.6, G-AC-54).
import { describe, expect, it } from 'vitest'
import { nextDate } from './clock.ts'
import {
  DAYS_PER_SEASON,
  DEFAULT_SETTINGS,
  FIRST_YEAR,
  MAX_BIN_COUNT,
  MAX_GOLD,
  MAX_STACK,
  MAX_TIME,
  MAX_YEAR,
  MS_PER_DAY,
  SEASONS,
  MOVE_SPEED_UNITS,
  TICK_MS,
  UNITS_PER_TILE,
} from './constants.ts'
import { advance, createFarm, runTick } from './farm.ts'
import { BIN_TILE, spawnCentre, spawnTile, tileCentre } from './map.ts'
import { fromSave, toSave } from './save.ts'
import {
  addAbsent,
  addPlayer,
  clockMsAt,
  eventsOfType,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setSlot,
  slotsWith,
  starterSlots,
} from './test-helpers.ts'
import type { CropId, FarmState, GameEvent, Intent } from './types.ts'

/** Path tile below the bin: the bin is in reach. */
const AT_BIN = { x: BIN_TILE.x, y: BIN_TILE.y + 1 }
const CROP_IDS: readonly CropId[] = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot']

function saveOf(state: FarmState): Record<string, unknown> {
  return JSON.parse(JSON.stringify(toSave(state))) as Record<string, unknown>
}

function accepted(state: FarmState): boolean {
  return fromSave(saveOf(state)) !== null
}

describe('save caps (rule 17.2)', () => {
  const base = (): Record<string, unknown> => saveOf(makeState({ year: 3 }))

  it('G-AC-54 refuses a save just over each cap, without throwing', () => {
    const over: [string, unknown][] = [
      ['time', MAX_TIME + TICK_MS],
      ['year', MAX_YEAR + 1],
      ['bin', [{ item: 'dewbulb', count: MAX_BIN_COUNT + 1 }]],
      ['time', Number.MAX_SAFE_INTEGER - 1],
      ['year', Number.MAX_SAFE_INTEGER],
      ['bin', [{ item: 'sunpod', count: 9e15 }]],
    ]
    for (const [key, value] of over) {
      const save = base()
      save[key] = value
      expect(fromSave(save)).toBeNull()
    }
  })

  it('G-AC-54 accepts a save at each cap', () => {
    const save = base()
    Object.assign(save, { time: MAX_TIME, year: MAX_YEAR, gold: MAX_GOLD })
    save.bin = CROP_IDS.map((item) => ({ item, count: MAX_BIN_COUNT }))
    const state = fromSave(save)
    expect(state).not.toBeNull()
    expect(state?.time).toBe(MAX_TIME)
    expect(state?.year).toBe(MAX_YEAR)
    expect(state?.bin.every((e) => e.count === MAX_BIN_COUNT)).toBe(true)
  })

  it('caps fit their schema fields with room and keep the arithmetic exact', () => {
    expect(MAX_TIME).toBe(MAX_YEAR * SEASONS.length * DAYS_PER_SEASON * MS_PER_DAY)
    expect(MAX_TIME % TICK_MS).toBe(0)
    expect(MAX_TIME + MS_PER_DAY).toBeLessThan(Number.MAX_SAFE_INTEGER)
    expect(MAX_YEAR).toBeLessThan(0xffff)
    expect(MAX_BIN_COUNT).toBeLessThan(0xffffffff)
    // The largest possible earnings: every crop at the cap, at the highest sell price.
    expect(CROP_IDS.length * MAX_BIN_COUNT * 170).toBeLessThan(2 ** 31)
  })
})

describe('saturation at the caps (rule 17.6)', () => {
  function shipInto(binCount: number, shipped: number): { state: FarmState; events: GameEvent[] } {
    const state = makeState({ clockMs: clockMsAt(9, 0) })
    addPlayer(state, 's', { tile: AT_BIN })
    setSlot(state, 's', 3, { item: 'dewbulb', count: shipped })
    state.bin = [{ item: 'dewbulb', count: binCount }]
    const events = advance(state, [{ type: 'ship', t: state.time, playerId: 's', slot: 3, count: shipped }], state.time + TICK_MS)
    return { state, events }
  }

  it('G-AC-54 shipping into a full bin entry saturates at MAX_BIN_COUNT; the items still leave the slot', () => {
    const { state, events } = shipInto(MAX_BIN_COUNT - 2, 5)
    expect(state.bin).toEqual([{ item: 'dewbulb', count: MAX_BIN_COUNT }])
    expect(playerOf(state, 's').inventory[3]).toBeNull()
    expect(eventsOfType(events, 'shipped')[0]).toMatchObject({ count: 5, value: 250 })
    expect(accepted(state)).toBe(true)
    // Already at the cap: it stays there.
    const again = shipInto(MAX_BIN_COUNT, MAX_STACK)
    expect(again.state.bin[0]?.count).toBe(MAX_BIN_COUNT)
    expect(accepted(again.state)).toBe(true)
  })

  it('G-AC-54 below the cap shipping adds exactly', () => {
    expect(shipInto(MAX_BIN_COUNT - 5, 5).state.bin[0]?.count).toBe(MAX_BIN_COUNT)
    expect(shipInto(10, 5).state.bin[0]?.count).toBe(15)
  })

  it('G-AC-54 a bin at every cap pays safe-integer earnings at day end', () => {
    const state = makeState({ clockMs: MS_PER_DAY - TICK_MS, gold: MAX_GOLD - 1 })
    state.bin = CROP_IDS.map((item) => ({ item, count: MAX_BIN_COUNT }))
    const ended = eventsOfType(advance(state, [], state.time + TICK_MS), 'dayEnded')[0]
    expect(ended && Number.isSafeInteger(ended.earnings)).toBe(true)
    expect(ended?.breakdown.every((l) => Number.isSafeInteger(l.gold))).toBe(true)
    expect(state.gold).toBe(MAX_GOLD)
    expect(accepted(state)).toBe(true)
  })

  it('G-AC-54 after winter day 7 of MAX_YEAR comes spring day 1 of MAX_YEAR, with the season change as usual', () => {
    const state = makeState({ year: MAX_YEAR, season: 'winter', day: DAYS_PER_SEASON, clockMs: MS_PER_DAY - TICK_MS })
    setCrop(state, 10, 10, { kind: 'snowknot', days: 1 })
    const events = advance(state, [], state.time + TICK_MS)
    expect([state.year, state.season, state.day]).toEqual([MAX_YEAR, 'spring', 1])
    expect(eventsOfType(events, 'seasonChanged')).toEqual([{ type: 'seasonChanged', t: state.time, season: 'spring', year: MAX_YEAR }])
    expect(eventsOfType(events, 'withered')).toHaveLength(1)
    expect(accepted(state)).toBe(true)
  })

  it('G-AC-54 below MAX_YEAR the year still rolls over', () => {
    expect(nextDate({ year: MAX_YEAR - 1, season: 'winter', day: DAYS_PER_SEASON }, DEFAULT_SETTINGS)).toEqual({ year: MAX_YEAR, season: 'spring', day: 1 })
    expect(nextDate({ year: MAX_YEAR, season: 'winter', day: DAYS_PER_SEASON }, DEFAULT_SETTINGS)).toEqual({ year: MAX_YEAR, season: 'spring', day: 1 })
    expect(nextDate({ year: MAX_YEAR, season: 'autumn', day: DAYS_PER_SEASON }, DEFAULT_SETTINGS)).toEqual({ year: MAX_YEAR, season: 'winter', day: 1 })
    expect(nextDate({ year: FIRST_YEAR, season: 'winter', day: DAYS_PER_SEASON }, DEFAULT_SETTINGS).year).toBe(FIRST_YEAR + 1)
  })

  it('G-AC-54 time stops at MAX_TIME: advance runs no tick at or past it and the state stays accepted', () => {
    const state = makeState({ time: MAX_TIME - 2 * TICK_MS, clockMs: 1000 })
    addPlayer(state, 'p', { facing: 'right' })
    advance(state, [{ type: 'move', run: false, t: state.time, playerId: 'p', dx: 1, dy: 0 }], MAX_TIME + 5000)
    expect(state.time).toBe(MAX_TIME)
    expect(state.clockMs).toBe(1000 + 2 * TICK_MS)
    expect(playerOf(state, 'p').x).toBe(4500 + 3 * 40) // starting the step, then 2 ticks
    expect(accepted(state)).toBe(true)
    const frozen = JSON.stringify(state)
    // Intents due at or after MAX_TIME pass validation but are never applied.
    const events = advance(state, [joinIntent(MAX_TIME, 'q'), { type: 'move', run: false, t: MAX_TIME + 10, playerId: 'p', dx: 0, dy: 0 }], MAX_TIME + MS_PER_DAY)
    expect(events).toEqual([])
    expect(JSON.stringify(state)).toBe(frozen)
    const tickEvents: GameEvent[] = []
    runTick(state, [joinIntent(MAX_TIME, 'q')], tickEvents)
    expect(tickEvents).toEqual([])
    expect(JSON.stringify(state)).toBe(frozen)
  })

  it('G-AC-54 time stops at MAX_TIME also on the idle fast path and when a day end is due', () => {
    const idle = makeState({ time: MAX_TIME - 100 * TICK_MS })
    advance(idle, [], MAX_TIME + MS_PER_DAY)
    expect(idle.time).toBe(MAX_TIME)
    expect(idle.clockMs).toBe(100 * TICK_MS)
    const dayEnd = makeState({ time: MAX_TIME - TICK_MS, clockMs: MS_PER_DAY - TICK_MS })
    const events = advance(dayEnd, [], MAX_TIME + MS_PER_DAY)
    expect(eventsOfType(events, 'dayEnded')).toHaveLength(1)
    expect(dayEnd.time).toBe(MAX_TIME)
    expect(accepted(dayEnd)).toBe(true)
  })
})

/** Deterministic test-only generator (an LCG), so the busy farm is the same every run. */
function lcg(seed: number): (n: number) => number {
  let s = seed >>> 0
  return (n) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return Math.floor((s / 2 ** 32) * n)
  }
}

const A = 'a'
const B = 'b'
/** Soil in reach of spawn 0 (4,5). */
const FIELD = [
  { x: 3, y: 6 },
  { x: 4, y: 6 },
  { x: 5, y: 6 },
]
/** Time to walk from spawn 0 (4,5) east to the tile below the bin, at the normal speed. */
const WALK_MS = (((BIN_TILE.x - spawnTile(0).x) * UNITS_PER_TILE) / MOVE_SPEED_UNITS.normal) * TICK_MS

/** Random noise from player B: walking, tools, trades and sleep, mostly rejected, at time t. */
function noise(rand: (n: number) => number, t: number): Intent[] {
  const out: Intent[] = []
  const count = rand(4)
  for (let i = 0; i < count; i++) {
    switch (rand(7)) {
      case 0:
        out.push({ type: 'move', run: false, t, playerId: B, dx: (rand(3) - 1) as -1 | 0 | 1, dy: (rand(3) - 1) as -1 | 0 | 1 })
        break
      case 1:
        out.push({ type: 'selectSlot', t, playerId: B, slot: rand(8) })
        break
      case 2:
        out.push({ type: 'useItem', t, playerId: B, tx: rand(40), ty: rand(28) })
        break
      case 3:
        out.push({ type: 'harvest', t, playerId: B, tx: rand(40), ty: rand(28) })
        break
      case 4:
        out.push({ type: 'ship', t, playerId: B, slot: rand(24), count: 1 + rand(99) })
        break
      case 5:
        out.push({ type: 'buy', t, playerId: B, item: 'snowknotSeed', count: 1 + rand(99) })
        break
      default:
        out.push({ type: rand(2) === 0 ? 'sleep' : 'wake', t, playerId: B })
    }
  }
  return out
}

/**
 * One scripted day: A works the field, sets off east, ships every produce stack at the bin and sleeps at the door; B
 * adds noise and may stand in the way, so A is put at the bin and back at the door. Checks after every advance that the state still saves and loads. Returns the events of the day.
 */
function playDay(state: FarmState, rand: (n: number) => number): GameEvent[] {
  const events: GameEvent[] = []
  const step = (intents: Intent[], untilMs: number): void => {
    events.push(...advance(state, intents, untilMs))
    expect(accepted(state)).toBe(true)
  }
  const startDay = state.day
  let t = state.time
  const work: Intent[] = []
  for (const tile of FIELD) {
    work.push(
      { type: 'harvest', t, playerId: A, tx: tile.x, ty: tile.y },
      { type: 'selectSlot', t, playerId: A, slot: 0 },
      { type: 'useItem', t, playerId: A, tx: tile.x, ty: tile.y },
      { type: 'selectSlot', t, playerId: A, slot: 2 },
      { type: 'useItem', t, playerId: A, tx: tile.x, ty: tile.y },
      { type: 'selectSlot', t, playerId: A, slot: 1 },
      { type: 'useItem', t, playerId: A, tx: tile.x, ty: tile.y },
    )
  }
  step([...work, ...noise(rand, t), { type: 'move', run: false, t, playerId: A, dx: 1, dy: 0 }], t + TICK_MS)
  t = state.time
  step([...noise(rand, t)], t + WALK_MS - TICK_MS)
  t = state.time
  const ships: Intent[] = [{ type: 'move', run: false, t, playerId: A, dx: 0, dy: 0 }]
  const a = state.players[A]
  if (a !== undefined && state.day === startDay) {
    Object.assign(a, tileCentre({ x: BIN_TILE.x, y: BIN_TILE.y + 1 }))
    a.inventory.forEach((slot, i) => {
      if (slot !== null && (CROP_IDS as readonly string[]).includes(slot.item)) {
        ships.push({ type: 'ship', t, playerId: A, slot: i, count: slot.count })
      }
    })
  }
  step([...ships, ...noise(rand, t), { type: 'move', run: false, t, playerId: A, dx: -1, dy: 0 }], t + TICK_MS)
  t = state.time
  step([], t + WALK_MS)
  t = state.time
  if (a !== undefined && state.players[A] === a) Object.assign(a, spawnCentre(0))
  step([{ type: 'move', run: false, t, playerId: A, dx: 0, dy: 0 }, { type: 'sleep', t, playerId: A }, ...noise(rand, t)], t + TICK_MS)
  // Run to the end of the day, forced if B is awake.
  if (eventsOfType(events, 'dayEnded').length === 0) step([], state.time + (MS_PER_DAY - state.clockMs))
  return events
}

describe('busy farm stays saveable (rule 17.6)', () => {
  it('G-AC-54 a scripted two-player farm from a seed saves and loads after every step for 10 days', () => {
    const state = createFarm(2026)
    advance(state, [joinIntent(0, A), joinIntent(0, B)], TICK_MS)
    const rand = lcg(7)
    let shipped = 0
    let dayEnds = 0
    for (let day = 0; day < 10; day++) {
      const events = playDay(state, rand)
      shipped += eventsOfType(events, 'shipped').length
      dayEnds += eventsOfType(events, 'dayEnded').length
      for (const e of eventsOfType(events, 'dayEnded')) expect(Number.isSafeInteger(e.earnings)).toBe(true)
    }
    expect(dayEnds).toBeGreaterThanOrEqual(10)
    expect(shipped).toBeGreaterThan(0)
  }, 20000)

  it('G-AC-54 the same farm loaded from a save at the caps saturates and stays saveable until time stops', () => {
    const edge = makeState({
      seed: 9,
      year: MAX_YEAR,
      season: 'winter',
      day: DAYS_PER_SEASON - 1,
      gold: MAX_GOLD - 100,
      time: MAX_TIME - 2 * MS_PER_DAY - MS_PER_DAY / 2,
    })
    edge.bin = [{ item: 'dewbulb', count: MAX_BIN_COUNT - 50 }]
    addAbsent(edge, A, { inventory: slotsWith({ 0: { item: 'hoe', count: 1 }, 1: { item: 'wateringCan', count: 1 }, 2: { item: 'snowknotSeed', count: 9 }, 5: { item: 'dewbulb', count: MAX_STACK } }) })
    addAbsent(edge, B, { inventory: starterSlots() })
    const state = fromSave(saveOf(edge))
    expect(state).not.toBeNull()
    if (state === null) return
    advance(state, [joinIntent(state.time, A), joinIntent(state.time, B)], state.time + TICK_MS)
    const rand = lcg(11)
    let first = true
    for (let day = 0; day < 5; day++) {
      const events = playDay(state, rand)
      if (first) {
        // A shipped 99 dewbulbs into an entry 50 short of the cap.
        expect(eventsOfType(events, 'dayEnded')[0]?.breakdown[0]).toEqual({ item: 'dewbulb', count: MAX_BIN_COUNT, gold: MAX_BIN_COUNT * 50 })
        first = false
      }
    }
    expect(state.time).toBe(MAX_TIME)
    expect([state.year, state.season]).toEqual([MAX_YEAR, 'spring'])
    expect(accepted(state)).toBe(true)
  }, 20000)
})
