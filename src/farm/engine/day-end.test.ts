import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MAP_W, MAX_ENERGY, MAX_GOLD, MS_PER_DAY, PASS_OUT_ENERGY, STARTING_GOLD, TICK_MS } from './constants.ts'
import { applySleep, applyWake, checkSleep, checkWake, endDay } from './day-end.ts'
import { advance, createFarm } from './farm.ts'
import {
  addAbsent,
  addPlayer,
  centreOf,
  cloneState,
  clockMsAt,
  eventTypes,
  eventsOfType,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setEnergy,
  setPlot,
  slotsWith,
} from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, SleepIntent, TileXY, WakeIntent } from './types.ts'

/** An intent without its time stamp; distributive so each member keeps its own fields. */
type Untimed<I = Intent> = I extends Intent ? Omit<I, 't'> : never

function key(x: number, y: number): string {
  return String(y * MAP_W + x)
}

function sleep(playerId = 'p1', t = 0): SleepIntent {
  return { type: 'sleep', t, playerId }
}

function wake(playerId = 'p1', t = 0): WakeIntent {
  return { type: 'wake', t, playerId }
}

function runEndDay(state: FarmState, forced: boolean): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, forced, events)
  return events
}

describe('sleep and wake (G-AC-8, G-AC-10)', () => {
  it('G-AC-8 sleep with the door out of reach is notAtBed', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    expect(checkSleep(state, sleep())).toBe('notAtBed')
    addPlayer(state, 'p2', { tile: { x: 7, y: 5 } }) // two columns right of the door
    expect(checkSleep(state, sleep('p2'))).toBe('notAtBed')
  })

  it('G-AC-8 within reach it emits slept and the player is asleep with move 0', () => {
    const state = makeState({ time: 340 })
    const p = addPlayer(state, 'p1') // spawn 0 (4,5), diagonal to the door (5,4)
    p.moveX = 1
    p.moveY = -1
    expect(checkSleep(state, sleep())).toBeNull()
    const events: GameEvent[] = []
    applySleep(state, sleep(), events)
    expect(p.asleep).toBe(true)
    expect([p.moveX, p.moveY]).toEqual([0, 0])
    expect(events).toEqual([{ type: 'slept', t: 340, playerId: 'p1' }])
  })

  it('sleep row order: unknownPlayer, asleep, notAtBed', () => {
    const state = makeState()
    expect(checkSleep(state, sleep('ghost'))).toBe('unknownPlayer')
    addPlayer(state, 'p1', { tile: { x: 20, y: 20 }, asleep: true })
    expect(checkSleep(state, sleep())).toBe('asleep')
  })

  it('G-AC-24 a player at energy 0 can still sleep', () => {
    const state = makeState()
    addPlayer(state, 'p1', { energy: 0 })
    expect(checkSleep(state, sleep())).toBeNull()
  })

  it('G-AC-10 wake emits woke; wake while awake is notAsleep; unknown id is unknownPlayer', () => {
    const state = makeState({ time: 70 })
    const p = addPlayer(state, 'p1', { asleep: true })
    expect(checkWake(state, wake('ghost'))).toBe('unknownPlayer')
    expect(checkWake(state, wake())).toBeNull()
    const events: GameEvent[] = []
    applyWake(state, wake(), events)
    expect(p.asleep).toBe(false)
    expect(events).toEqual([{ type: 'woke', t: 70, playerId: 'p1' }])
    expect(checkWake(state, wake())).toBe('notAsleep')
  })

  it('checks read only', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    const before = cloneState(state)
    checkSleep(state, sleep())
    checkWake(state, wake())
    expect(state).toEqual(before)
  })
})

describe('endDay (G-AC-5, 6, 7, 11, 12, 14, 15, 34)', () => {
  it('G-AC-5 day 7 of spring ends into summer day 1 with seasonChanged', () => {
    const state = makeState({ day: 7 })
    const events = runEndDay(state, true)
    expect([state.year, state.season, state.day, state.clockMs]).toEqual([1, 'summer', 1, 0])
    expect(eventsOfType(events, 'seasonChanged')).toEqual([{ type: 'seasonChanged', t: TICK_MS, season: 'summer', year: 1 }])
  })

  it('G-AC-5 day 7 of winter ends into spring day 1 of year 2', () => {
    const state = makeState({ season: 'winter', day: 7 })
    const events = runEndDay(state, true)
    expect([state.year, state.season, state.day]).toEqual([2, 'spring', 1])
    expect(eventsOfType(events, 'seasonChanged')[0]).toMatchObject({ season: 'spring', year: 2 })
    expect(eventsOfType(events, 'dayEnded')[0]).toMatchObject({ year: 2, season: 'spring', day: 1 })
  })

  it('a mid-season day end advances the day only and emits dayEnded alone', () => {
    const state = makeState({ day: 3, clockMs: MS_PER_DAY - TICK_MS, time: 5000, settings: { weather: 'off' } }) // seed 1 has rain on day 4
    const events = runEndDay(state, false)
    expect([state.season, state.day, state.clockMs]).toEqual(['spring', 4, 0])
    expect(events).toEqual([
      {
        type: 'dayEnded',
        t: 5010,
        earnings: 0,
        breakdown: [],
        passedOut: [],
        forced: false,
        year: 1,
        season: 'spring',
        day: 4,
        weather: 'clear',
        paidBack: 0,
        tallies: [],
        seasonTallies: null,
        unfed: 0,
        skillUps: [],
        yearEnd: null,
      },
    ])
  })

  it('AL-AC-35 energy 200: a sleeper and an absent player wake at 200, a passed-out one at 100', () => {
    const state = makeState({ settings: { energy: 200 } })
    addPlayer(state, 'p1', { asleep: true, energy: 3 })
    addPlayer(state, 'p2', { energy: 3 })
    addAbsent(state, 'p3', { energy: 3 })
    runEndDay(state, true)
    expect([playerOf(state, 'p1').energy, playerOf(state, 'p2').energy, state.absent.p3?.energy]).toEqual([200, 100, 200])
  })

  it('AL-AC-32 with 14-day seasons crops wither only after day 14', () => {
    const state = makeState({ day: 7, settings: { seasonDays: 14 } })
    setCrop(state, 10, 10, { kind: 'dewbulb', days: 1 })
    expect(eventTypes(runEndDay(state, true))).toEqual(['dayEnded'])
    expect([state.season, state.day]).toEqual(['spring', 8])
    state.day = 14
    expect(eventTypes(runEndDay(state, true))).toEqual(['dayEnded', 'seasonChanged', 'withered'])
    expect([state.season, state.day]).toEqual(['summer', 1])
  })

  it('G-AC-6 day-end order: bin pays first, a watered dewbulb at 2 grows to 3 then withers; event order', () => {
    const state = makeState({ day: 7, time: 1000 })
    addPlayer(state, 'p1', { asleep: true })
    state.bin = [
      { item: 'dewbulb', count: 2 },
      { item: 'flarecurl', count: 1 },
    ]
    setCrop(state, 10, 10, { kind: 'dewbulb', days: 2 }, true)
    const events = runEndDay(state, false)
    expect(state.plots[key(10, 10)]?.crop).toEqual({ kind: 'dewbulb', days: 3, withered: true })
    expect(eventTypes(events)).toEqual(['dayEnded', 'seasonChanged', 'withered'])
    const ended = eventsOfType(events, 'dayEnded')[0]
    expect(ended?.earnings).toBe(2 * 50 + 120)
    expect(ended?.breakdown).toEqual([
      { item: 'dewbulb', count: 2, gold: 100 },
      { item: 'flarecurl', count: 1, gold: 120 },
    ])
    expect(state.gold).toBe(STARTING_GOLD + 220)
    expect(state.bin).toEqual([])
    expect(events.every((e) => e.t === 1010)).toBe(true)
    expect(eventsOfType(events, 'withered')[0]?.tiles).toEqual([10 * MAP_W + 10])
  })

  it('gold is clamped to MAX_GOLD; earnings report the unclamped sum', () => {
    const state = makeState({ gold: MAX_GOLD - 10 })
    state.bin = [{ item: 'duskgourd', count: 1 }]
    const events = runEndDay(state, true)
    expect(state.gold).toBe(MAX_GOLD)
    expect(eventsOfType(events, 'dayEnded')[0]?.earnings).toBe(170)
  })

  it('G-AC-7 after a day end every plot is unwatered and every present player is at spawn, down, awake, move 0', () => {
    const state = makeState({ settings: { weather: 'off' } }) // rain would water the plots in the morning
    const a = addPlayer(state, 'p1', { tile: { x: 12, y: 15 }, facing: 'left', asleep: true })
    const b = addPlayer(state, 'p2', { spawnIndex: 3, tile: { x: 30, y: 20 }, facing: 'up' })
    b.moveX = -1
    b.moveY = 1
    setPlot(state, 3, 9, { watered: true, crop: null })
    setCrop(state, 4, 9, { kind: 'sunpod', days: 1 }, true)
    setCrop(state, 5, 9, { kind: 'sunpod', days: 1 }, false)
    runEndDay(state, true)
    for (const plot of Object.values(state.plots)) expect(plot.watered).toBe(false)
    expect([a.x, a.y, a.facing, a.asleep, a.moveX, a.moveY]).toEqual([4500, 5500, 'down', false, 0, 0])
    const spawn3: TileXY = { x: 7, y: 5 }
    expect([b.x, b.y, b.facing, b.asleep, b.moveX, b.moveY]).toEqual([
      centreOf(spawn3).x,
      centreOf(spawn3).y,
      'down',
      false,
      0,
      0,
    ])
  })

  it('G-AC-9 energy after an unforced end is MAX_ENERGY for sleepers', () => {
    const state = makeState({ settings: DEFAULT_SETTINGS })
    addPlayer(state, 'p1', { asleep: true, energy: 3 })
    const events = runEndDay(state, false)
    expect(playerOf(state, 'p1').energy).toBe(MAX_ENERGY)
    expect(eventsOfType(events, 'dayEnded')[0]?.passedOut).toEqual([])
  })

  it('G-AC-11 forced end: passedOut lists the awake ids ascending at 75 (even from 80); sleepers get 150', () => {
    const state = makeState({ settings: DEFAULT_SETTINGS })
    addPlayer(state, 'zed', { energy: 80 })
    addPlayer(state, 'amy', { energy: 10 })
    addPlayer(state, 'bob', { asleep: true, energy: 20 })
    addAbsent(state, 'gone', { energy: 7 })
    const events = runEndDay(state, true)
    const ended = eventsOfType(events, 'dayEnded')[0]
    expect(ended?.passedOut).toEqual(['amy', 'zed'])
    expect(ended?.forced).toBe(true)
    expect(playerOf(state, 'zed').energy).toBe(PASS_OUT_ENERGY)
    expect(playerOf(state, 'amy').energy).toBe(PASS_OUT_ENERGY)
    expect(playerOf(state, 'bob').energy).toBe(MAX_ENERGY)
    expect(state.absent['gone']?.energy).toBe(MAX_ENERGY)
  })

  it('G-AC-12 a farm with no present players: passedOut [], absent records restored', () => {
    const state = makeState({ settings: DEFAULT_SETTINGS })
    addAbsent(state, 'p1', { energy: 0 })
    const events = runEndDay(state, true)
    expect(eventsOfType(events, 'dayEnded')[0]?.passedOut).toEqual([])
    expect(state.absent['p1']?.energy).toBe(MAX_ENERGY)
  })

  it('G-AC-14 a watered crop gains one day; unwatered keeps its days and lives; ripe stays at growthDays', () => {
    const state = makeState({ settings: { weather: 'off' } }) // storm and rain nights change the growth
    setCrop(state, 3, 9, { kind: 'flarecurl', days: 1 }, true)
    setCrop(state, 4, 9, { kind: 'flarecurl', days: 1 }, false)
    setCrop(state, 5, 9, { kind: 'flarecurl', days: 5 }, true)
    for (let d = 0; d < 3; d++) runEndDay(state, true)
    expect(state.plots[key(3, 9)]?.crop).toEqual({ kind: 'flarecurl', days: 2, withered: false })
    expect(state.plots[key(4, 9)]?.crop).toEqual({ kind: 'flarecurl', days: 1, withered: false })
    expect(state.plots[key(5, 9)]?.crop).toEqual({ kind: 'flarecurl', days: 5, withered: false })
    const p = state.plots[key(4, 9)]
    if (p !== undefined) p.watered = true
    runEndDay(state, true)
    expect(state.plots[key(4, 9)]?.crop?.days).toBe(2)
  })

  it('G-AC-15 at a season change crops lacking the new season wither, sunpod into summer does not; tiles ascending', () => {
    const state = makeState({ day: 7 })
    setCrop(state, 30, 20, { kind: 'dewbulb', days: 1 })
    setCrop(state, 3, 9, { kind: 'dewbulb', days: 3 })
    setCrop(state, 15, 9, { kind: 'sunpod', days: 2 })
    setCrop(state, 3, 22, { kind: 'dewbulb', days: 0, withered: true })
    const events = runEndDay(state, true)
    expect(eventsOfType(events, 'withered')[0]?.tiles).toEqual([9 * MAP_W + 3, 20 * MAP_W + 30])
    expect(state.plots[key(15, 9)]?.crop?.withered).toBe(false)
    expect(state.plots[key(3, 22)]?.crop?.withered).toBe(true)
  })

  it('G-AC-15 a withered crop never grows', () => {
    const state = makeState()
    setCrop(state, 3, 9, { kind: 'dewbulb', days: 1, withered: true }, true)
    runEndDay(state, true)
    expect(state.plots[key(3, 9)]?.crop).toEqual({ kind: 'dewbulb', days: 1, withered: true })
  })

  it('no withered event when nothing withers at a season change', () => {
    const state = makeState({ day: 7 })
    setCrop(state, 3, 9, { kind: 'sunpod', days: 1 })
    expect(eventTypes(runEndDay(state, true))).toEqual(['dayEnded', 'seasonChanged'])
  })

  it('G-AC-34 the bin of several players pays into the one shared gold, breakdown per item in bin order', () => {
    const state = makeState({ gold: 40 })
    addPlayer(state, 'p1')
    addPlayer(state, 'p2')
    state.bin = [
      { item: 'sunpod', count: 3 },
      { item: 'dewbulb', count: 2 },
    ]
    const events = runEndDay(state, true)
    expect(eventsOfType(events, 'dayEnded')[0]?.breakdown).toEqual([
      { item: 'sunpod', count: 3, gold: 90 },
      { item: 'dewbulb', count: 2, gold: 100 },
    ])
    expect(state.gold).toBe(40 + 190)
    expect(state.bin).toEqual([])
  })
})

describe('weather at day end (AL-AC-3, specs/farm/almanac.md rules 2 and 8)', () => {
  // Seed 1, rule 2.4 (spring has 7 days): 1 clear, 2 storm, 3 rain, 4 rain, 5 clear, 6 rain, 7 clear; summer 1 rain, 2 bright.
  function night(day: number, season: 'spring' | 'summer', settings: { weather?: 'off' } = {}): { state: FarmState; events: GameEvent[] } {
    const state = makeState({ seed: 1, season, day, settings })
    setCrop(state, 5, 5, { kind: 'dewbulb', days: 0 }, true) // watered, far from ripe
    setCrop(state, 6, 5, { kind: 'dewbulb', days: 2 }, true) // one day short of ripe
    setCrop(state, 7, 5, { kind: 'dewbulb', days: 0 }, false) // dry
    return { state, events: runEndDay(state, false) }
  }
  const days = (state: FarmState): number[] => [5, 6, 7].map((x) => state.plots[key(x, 5)]?.crop?.days ?? -1)
  const watered = (state: FarmState): (boolean | undefined)[] => [5, 6, 7].map((x) => state.plots[key(x, 5)]?.watered)

  it('a storm night grows watered crops 2 days, never past ripe, and a dry crop none', () => {
    expect(days(night(2, 'spring').state)).toEqual([2, 3, 0]) // spring 2 is the storm that ends
  })
  it('rain and clear nights grow 1 day, by the weather of the day that ended', () => {
    expect(days(night(3, 'spring').state)).toEqual([1, 3, 0])
    expect(days(night(5, 'spring').state)).toEqual([1, 3, 0])
  })
  it('the morning of a rain or storm day waters every plot', () => {
    for (const day of [1, 5]) expect(watered(night(day, 'spring').state)).toEqual([true, true, true]) // next: storm, rain
  })
  it('the morning of a clear or bright day leaves every plot dry', () => {
    for (const [day, season] of [[6, 'spring'], [1, 'summer']] as const) {
      expect(watered(night(day, season).state)).toEqual([false, false, false]) // next: clear, bright
    }
  })
  it('dayEnded carries the weather of the new day', () => {
    const got = ([[1, 'spring'], [2, 'spring'], [6, 'spring'], [1, 'summer']] as const).map(
      ([d, s]) => eventsOfType(night(d, s).events, 'dayEnded')[0]?.weather,
    )
    expect(got).toEqual(['storm', 'rain', 'clear', 'bright'])
  })
  it('weather off: no storm growth and no morning water', () => {
    const { state, events } = night(2, 'spring', { weather: 'off' })
    expect(days(state)).toEqual([1, 3, 0])
    expect(watered(state)).toEqual([false, false, false])
    expect(eventsOfType(events, 'dayEnded')[0]?.weather).toBe('clear')
  })
})

describe('through advance', () => {
  function solo(seed = 1): FarmState {
    const state = createFarm(seed)
    advance(state, [joinIntent(0, 'p1')], 10)
    return state
  }

  /** Runs `intents` (stamped at `t`) and advances to `t + TICK_MS`. */
  function at(state: FarmState, t: number, intents: readonly Untimed[]): GameEvent[] {
    return advance(state, intents.map((i) => ({ ...i, t }) as Intent), t + TICK_MS)
  }

  /** Walks `ticks / 25` tiles in a direction starting at `t` (turning first); returns the time after the stop tick. */
  function walk(state: FarmState, t: number, dx: -1 | 0 | 1, dy: -1 | 0 | 1, ticks: number): number {
    const stop = t + ticks * TICK_MS
    advance(
      state,
      [
        { type: 'move', run: false, t, playerId: 'p1', dx, dy },
        { type: 'move', run: false, t, playerId: 'p1', dx, dy },
        // Let go during the last step; it finishes by itself.
        { type: 'move', run: false, t: stop - 100, playerId: 'p1', dx: 0, dy: 0 },
      ],
      stop + TICK_MS,
    )
    return stop + TICK_MS
  }

  it('G-AC-4 with no sleep, dayEnded (forced) is emitted at t 480000; then day 2, clockMs 0', () => {
    const state = solo()
    const events = advance(state, [], MS_PER_DAY)
    const ended = eventsOfType(events, 'dayEnded')
    expect(ended).toHaveLength(1)
    expect(ended[0]).toMatchObject({ t: MS_PER_DAY, forced: true, passedOut: ['p1'], day: 2 })
    expect([state.day, state.clockMs, state.time]).toEqual([2, 0, MS_PER_DAY])
    expect(playerOf(state, 'p1').energy).toBe(PASS_OUT_ENERGY)
  })

  it('G-AC-9 a solo player sleeping at t ends the day (forced false) at applyTime(t) + 10 with energy 150', () => {
    const state = solo()
    at(state, 10, [{ type: 'useItem', playerId: 'p1', tx: 4, ty: 6 }])
    expect(playerOf(state, 'p1').energy).toBe(MAX_ENERGY - 4)
    const events = advance(state, [sleep('p1', 1234)], 2000)
    expect(eventTypes(events)).toEqual(['slept', 'dayEnded'])
    expect(events[0]?.t).toBe(1240)
    expect(eventsOfType(events, 'dayEnded')[0]).toMatchObject({ t: 1250, forced: false, passedOut: [], day: 2 })
    expect(playerOf(state, 'p1').energy).toBe(MAX_ENERGY)
  })

  it('G-AC-8 sleep through advance: notAtBed away from the door', () => {
    const state = solo()
    walk(state, 10, 0, 1, 50) // to (4,7)
    const events = at(state, 600, [{ type: 'sleep', playerId: 'p1' }])
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['notAtBed'])
  })

  it('G-AC-10 two players, one asleep: day goes on; asleep move rejected; wake; notAsleep; a leave ends the day', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1'), joinIntent(0, 'p2')], 10)
    let events = advance(state, [sleep('p1', 10)], 100)
    expect(eventTypes(events)).toEqual(['slept'])
    events = advance(
      state,
      [
        { type: 'move', run: false, t: 100, playerId: 'p1', dx: 1, dy: 0 },
        wake('p1', 110),
        wake('p1', 120),
        sleep('p1', 130),
      ],
      200,
    )
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['asleep', 'notAsleep'])
    expect(eventTypes(events)).toEqual(['rejected', 'woke', 'rejected', 'slept'])
    expect(eventsOfType(events, 'dayEnded')).toHaveLength(0)
    events = advance(state, [{ type: 'leave', t: 200, playerId: 'p2' }], 300)
    expect(eventTypes(events)).toEqual(['playerLeft', 'dayEnded'])
    expect(eventsOfType(events, 'dayEnded')[0]).toMatchObject({ t: 210, forced: false })
  })

  it('G-AC-11 forced end through advance: the awake player passes out at 75, the sleeper gets 150', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1'), joinIntent(0, 'p2')], 10)
    setEnergy(state, 'p2', 80)
    const events = advance(state, [sleep('p1', 10)], MS_PER_DAY)
    expect(eventsOfType(events, 'dayEnded')[0]).toMatchObject({ forced: true, passedOut: ['p2'] })
    expect(playerOf(state, 'p1').energy).toBe(MAX_ENERGY)
    expect(playerOf(state, 'p2').energy).toBe(PASS_OUT_ENERGY)
  })

  it('G-AC-12 a farm with no present players ends days only at 480000 ms steps with passedOut []', () => {
    const state = createFarm(5)
    const events = advance(state, [], 2 * MS_PER_DAY + 5000)
    const ended = eventsOfType(events, 'dayEnded')
    expect(ended.map((e) => e.t)).toEqual([MS_PER_DAY, 2 * MS_PER_DAY])
    expect(ended.every((e) => e.passedOut.length === 0 && e.forced)).toBe(true)
  })

  it('G-AC-34 two players ship into one bin, the day pays one shared gold; a buy lowers the gold all see', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1'), joinIntent(0, 'p2')], 10)
    const p1 = playerOf(state, 'p1')
    const p2 = playerOf(state, 'p2')
    p1.inventory = slotsWith({ 0: { item: 'dewbulb', count: 2 } })
    p2.inventory = slotsWith({ 0: { item: 'sunpod', count: 3 } })
    Object.assign(p1, centreOf({ x: 21, y: 5 })) // the bin (21,4) is in reach of both
    Object.assign(p2, centreOf({ x: 22, y: 5 }))
    let events = advance(
      state,
      [
        { type: 'ship', t: 10, playerId: 'p1', slot: 0, count: 2 },
        { type: 'ship', t: 10, playerId: 'p2', slot: 0, count: 3 },
      ],
      20,
    )
    expect(eventsOfType(events, 'shipped')).toHaveLength(2)
    Object.assign(p2, centreOf({ x: 13, y: 4 }))
    state.clockMs = clockMsAt(9, 0)
    events = at(state, 20, [{ type: 'buy', playerId: 'p2', item: 'dewbulbSeed', count: 1 }])
    expect(eventsOfType(events, 'bought')).toHaveLength(1)
    expect(state.gold).toBe(STARTING_GOLD - 20)
    events = advance(state, [], 30 + MS_PER_DAY)
    const ended = eventsOfType(events, 'dayEnded')[0]
    expect(ended?.breakdown).toEqual([
      { item: 'dewbulb', count: 2, gold: 100 },
      { item: 'sunpod', count: 3, gold: 90 },
    ])
    expect(state.gold).toBe(STARTING_GOLD - 20 + 190)
    expect(state.bin).toEqual([])
  })

  it('G-AC-35 balance: 9 starter dewbulbs planted day 1, watered daily, harvested day 4, ship for 450', () => {
    const state = solo(1)
    state.settings.rarity = 'off' // common prices only
    const ring: TileXY[] = []
    for (let y = 6; y <= 8; y++) for (let x = 3; x <= 5; x++) ring.push({ x, y })
    const each = (type: 'useItem' | 'harvest'): Untimed[] =>
      ring.map((tile) => ({ type, playerId: 'p1', tx: tile.x, ty: tile.y }) as Untimed)
    const select = (slot: number): Untimed => ({ type: 'selectSlot', playerId: 'p1', slot }) as Untimed

    // Day 1: walk to (4,7), till, plant, water. 63 energy.
    let t = walk(state, 10, 0, 1, 50)
    expect(playerOf(state, 'p1').y).toBe(7500)
    at(state, t, [...each('useItem'), select(2), ...each('useItem'), select(1), ...each('useItem')])
    expect(playerOf(state, 'p1').energy).toBe(MAX_ENERGY - 63)
    expect(playerOf(state, 'p1').inventory[2]).toBeNull()
    advance(state, [], MS_PER_DAY)
    // Days 2 and 3: walk down and water.
    for (let d = 2; d <= 3; d++) {
      t = walk(state, (d - 1) * MS_PER_DAY, 0, 1, 50)
      at(state, t, [select(1), ...each('useItem')])
      advance(state, [], d * MS_PER_DAY)
    }
    for (const tile of ring) expect(state.plots[key(tile.x, tile.y)]?.crop).toEqual({ kind: 'dewbulb', days: 3, withered: false })
    // Day 4: harvest, walk to the bin, ship 9.
    t = walk(state, 3 * MS_PER_DAY, 0, 1, 50)
    const harvested = eventsOfType(at(state, t, each('harvest')), 'harvested')
    expect(harvested).toHaveLength(9)
    t = walk(state, t + TICK_MS, 0, -1, 50)
    t = walk(state, t, 1, 0, 425) // 17 tiles east, below the bin (21,4)
    expect([playerOf(state, 'p1').x, playerOf(state, 'p1').y]).toEqual([21500, 5500])
    at(state, t, [{ type: 'ship', playerId: 'p1', slot: 2, count: 9 } as Untimed])
    const ended = eventsOfType(advance(state, [], 4 * MS_PER_DAY), 'dayEnded')[0]
    expect(ended?.earnings).toBe(450)
    // The night also finishes the big-day order of 250 gold, which pays 100 (almanac.md rule 3.11).
    expect(state.gold).toBe(STARTING_GOLD + 450 + 100)
    expect(450).toBeGreaterThan(STARTING_GOLD)
  })
})
