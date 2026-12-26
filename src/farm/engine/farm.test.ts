import { describe, expect, it } from 'vitest'
import { advance, applyIntent, canUseItem, createFarm, playerIds, runTick, validateIntent } from './farm.ts'
import { applyTime, isIntent } from './intents.ts'
import { replay } from './replay.ts'
import { clockOf } from './clock.ts'
import { zeroTally } from './common.ts'
import { DEFAULT_SETTINGS, MAX_GOLD, MOVE_SPEED_UNITS, MS_PER_DAY, SETTING_VALUES, STARTING_GOLD, TICK_MS } from './constants.ts'
import { addPlayer, clockMsAt, eventTypes, joinIntent, makeState, playerOf, starterSlots } from './test-helpers.ts'
import type { GameEvent, Intent, WorldSettings } from './types.ts'

function soloFarm() {
  const state = createFarm(1)
  advance(state, [joinIntent(0, 'p1')], 10)
  return state
}

describe('createFarm (rule 18.1)', () => {
  it('builds the rule-18.1 state', () => {
    expect(createFarm(7)).toEqual(makeState({ seed: 7, settings: DEFAULT_SETTINGS }))
    expect(createFarm(0xffffffff).rng).toBe(0xffffffff)
    expect(createFarm(1).gold).toBe(STARTING_GOLD)
  })
  it('throws RangeError for a seed outside 0..2^32-1 or not an integer', () => {
    for (const seed of [-1, 2 ** 32, 1.5, Number.NaN, Infinity]) expect(() => createFarm(seed)).toThrow(RangeError)
  })
})

describe('world settings in the farm (almanac.md rule 14)', () => {
  it('AL-AC-31 createFarm(seed) equals createFarm(seed, DEFAULT_SETTINGS, 150) and keeps its own copy', () => {
    const settings = { ...DEFAULT_SETTINGS }
    const state = createFarm(7, settings, 150)
    expect(createFarm(7)).toEqual(state)
    settings.energy = 200
    expect(state.settings).toEqual(DEFAULT_SETTINGS)
    expect(createFarm(7, settings, 1500)).toMatchObject({ gold: 1500, settings })
  })

  it('createFarm throws RangeError for bad settings or starting gold', () => {
    expect(() => createFarm(1, { ...DEFAULT_SETTINGS, dayMinutes: 7 } as unknown as WorldSettings)).toThrow(RangeError)
    for (const gold of [-1, 1.5, Number.NaN, MAX_GOLD + 1]) expect(() => createFarm(1, DEFAULT_SETTINGS, gold)).toThrow(RangeError)
  })

  it.each(SETTING_VALUES.dayMinutes)('AL-AC-32 a %i-minute day ends after that many real minutes, 01:59 just before', (dayMinutes) => {
    const state = createFarm(1, { ...DEFAULT_SETTINGS, dayMinutes })
    const length = dayMinutes * 60000
    expect(advance(state, [], length - TICK_MS)).toEqual([])
    expect(clockOf(state)).toMatchObject({ hour: 1, minute: 59 })
    expect(eventTypes(advance(state, [], length))).toEqual(['dayEnded'])
    expect([state.day, state.clockMs]).toEqual([2, 0])
  })
})

describe('ping (almanac.md rule 7.1)', () => {
  it('gives its event and changes nothing', () => {
    const state = makeState({ clockMs: clockMsAt(9, 0), gold: 5000 })
    addPlayer(state, 'p1', { tile: { x: 15, y: 4 } })
    const before = JSON.stringify(state)
    const base = { t: 0, playerId: 'p1' } as const
    const events: GameEvent[] = []
    applyIntent(state, { ...base, type: 'ping', kind: 'look', tx: 1, ty: 1 }, events)
    expect(eventTypes(events)).toEqual(['pinged'])
    expect(JSON.stringify(state)).toBe(before)
    playerOf(state, 'p1').asleep = true
    expect(validateIntent(state, { ...base, type: 'ping', kind: 'look', tx: 1, ty: 1 })).toBe('asleep')
    expect(validateIntent(state, { ...base, playerId: 'p2', type: 'ping', kind: 'look', tx: 1, ty: 1 })).toBe('unknownPlayer')
  })
})

describe('applyTime (rule 1.3)', () => {
  it('maps t to the first tick boundary at or after t', () => {
    expect(applyTime(0)).toBe(0)
    expect(applyTime(1)).toBe(10)
    expect(applyTime(10)).toBe(10)
    expect(applyTime(11)).toBe(20)
  })
})

describe('advance timing', () => {
  it('G-AC-1 advance to 25 leaves time 30', () => {
    const state = createFarm(1)
    advance(state, [], 25)
    expect(state.time).toBe(30)
    expect(state.clockMs).toBe(30)
  })

  it('G-AC-1 a move at t 1 has not moved the player at 10 and has started its step at 20', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1')], 10)
    expect(playerOf(state, 'p1').y).toBe(5500)
    advance(state, [{ type: 'move', run: false, t: 1, playerId: 'p1', dx: 0, dy: 1 }], 20)
    expect(state.time).toBe(20)
    expect(playerOf(state, 'p1').y).toBe(5500 + 2 * MOVE_SPEED_UNITS.normal)
  })

  it('advance with untilMs equal to time runs no tick', () => {
    const state = createFarm(1)
    expect(advance(state, [], 0)).toEqual([])
    expect(state.time).toBe(0)
  })
})

describe('advance validation (rule 1.2)', () => {
  const bad: [string, Intent[], number][] = [
    ['decreasing t', [joinIntent(15, 'p1'), joinIntent(5, 'p2')], 100],
    ['applyTime(t) >= untilMs', [joinIntent(95, 'p1')], 100],
    ['applyTime(t) == untilMs', [joinIntent(100, 'p1')], 100],
    ['untilMs < time', [], 40],
    ['NaN untilMs', [], Number.NaN],
    ['infinite untilMs', [], Infinity],
    ['an intent failing isIntent', [{ type: 'move', run: false, t: 60, playerId: 'p1', dx: 2, dy: 0 } as unknown as Intent], 100],
    ['applyTime(t) < time', [joinIntent(40, 'p1')], 100],
  ]
  for (const [name, intents, until] of bad) {
    it(`G-AC-2 throws RangeError and leaves the state unchanged for ${name}`, () => {
      const state = createFarm(1)
      advance(state, [joinIntent(0, 'p0')], 50)
      const before = JSON.stringify(state)
      expect(() => advance(state, intents, until)).toThrow(RangeError)
      expect(JSON.stringify(state)).toBe(before)
    })
  }

  it('G-AC-2 a later bad intent rejects the whole call, so earlier good ones do not run', () => {
    const state = createFarm(1)
    const before = JSON.stringify(state)
    expect(() => advance(state, [joinIntent(0, 'p1'), joinIntent(500, 'p2')], 100)).toThrow(RangeError)
    expect(JSON.stringify(state)).toBe(before)
  })

  it('accepts t 41..50 at time 50 when they apply at 50', () => {
    const state = createFarm(1)
    advance(state, [], 41)
    expect(state.time).toBe(50)
    expect(() => advance(state, [joinIntent(41, 'p1')], 51)).not.toThrow()
  })
})

describe('tick order (rule 1.1)', () => {
  it('intents run in log order at their tick and stamp t = T; movement runs after the intent phase', () => {
    const state = createFarm(1)
    const events = advance(
      state,
      [joinIntent(0, 'p1'), { type: 'move', run: false, t: 0, playerId: 'p1', dx: 0, dy: 1 }, joinIntent(0, 'p1')],
      10,
    )
    expect(eventTypes(events)).toEqual(['playerJoined', 'rejected'])
    expect(events.map((e) => e.t)).toEqual([0, 0])
    // Joined, then the move started a step, then the simulation phase of the same tick moved the player.
    expect(playerOf(state, 'p1').y).toBe(5500 + 2 * MOVE_SPEED_UNITS.normal)
  })

  it('runTick applies the intents, steps the clock and advances time by TICK_MS', () => {
    const state = makeState({ time: 120, clockMs: 120 })
    const events: GameEvent[] = []
    runTick(state, [joinIntent(120, 'p1')], events)
    expect(state.time).toBe(120 + TICK_MS)
    expect(state.clockMs).toBe(120 + TICK_MS)
    expect(events).toEqual([{ type: 'playerJoined', t: 120, playerId: 'p1', name: 'p1', restored: false }])
  })

  it('skipping idle ticks gives the same state and events as advancing one tick at a time (rule 1.5)', () => {
    const log: Intent[] = [
      joinIntent(0, 'p1'),
      joinIntent(3000, 'p2'),
      { type: 'move', run: false, t: 5000, playerId: 'p1', dx: 1, dy: 1 },
      { type: 'move', run: false, t: 5333, playerId: 'p1', dx: 0, dy: 0 },
      { type: 'selectSlot', t: 90001, playerId: 'p2', slot: 2 },
      { type: 'leave', t: 200000, playerId: 'p2' },
    ]
    const whole = replay(1, log, MS_PER_DAY - 20)
    const stepped = createFarm(1)
    const events: GameEvent[] = []
    for (let until = 10; until <= MS_PER_DAY - 20; until += 10) {
      events.push(...advance(stepped, log.filter((i) => applyTime(i.t) === until - 10), until))
    }
    expect(JSON.stringify(stepped)).toBe(JSON.stringify(whole.state))
    expect(events).toEqual(whole.events)
  })

  it('a walk gives the same state and events as `runTick` on every tick, also over a kept turn, a sleeper and the day end', () => {
    const move = (t: number, playerId: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1): Intent => ({ type: 'move', run: false, t, playerId, dx, dy })
    const log: Intent[] = [
      joinIntent(0, 'p1'),
      joinIntent(0, 'p2'),
      move(100, 'p1', 1, 0),
      move(110, 'p1', 1, 0),
      move(700, 'p1', 0, 1),
      move(730, 'p1', 0, 0), // let go during the step: the turn is kept for its end
      { type: 'sleep', t: 2000, playerId: 'p2' },
      move(3000, 'p1', 0, 1),
      move(3010, 'p1', 0, 1), // holds on into a wall and over midnight
      move(MS_PER_DAY + 500, 'p1', 1, 0),
      move(MS_PER_DAY + 510, 'p1', 1, 0),
    ]
    const until = MS_PER_DAY + 3000
    const whole = replay(1, log, until)
    expect(eventTypes(whole.events)).toContain('dayEnded')
    const ticked = createFarm(1)
    const events: GameEvent[] = []
    while (ticked.time < until) runTick(ticked, log.filter((i) => applyTime(i.t) === ticked.time), events)
    expect(JSON.stringify(ticked)).toBe(JSON.stringify(whole.state))
    expect(events).toEqual(whole.events)
  })

  it('a long idle stretch is fast (rule 1.5 skip)', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1')], 10)
    advance(state, [], MS_PER_DAY - 10)
    expect(state.time).toBe(MS_PER_DAY - 10)
    expect(state.clockMs).toBe(MS_PER_DAY - 10)
  })
})

describe('dispatcher (rule 15.3)', () => {
  it('a rejected intent emits exactly one rejected event and changes nothing else', () => {
    const state = soloFarm()
    const before = JSON.stringify({ ...state, time: 0, clockMs: 0 })
    const events: GameEvent[] = []
    applyIntent(state, { type: 'moveItem', t: 10, playerId: 'p1', from: 5, to: 6 }, events)
    expect(events).toEqual([{ type: 'rejected', t: 10, playerId: 'p1', intent: 'moveItem', reason: 'emptySlot' }])
    expect(JSON.stringify({ ...state, time: 0, clockMs: 0 })).toBe(before)
  })

  it('validateIntent gives the reason advance would give, and null for a valid intent', () => {
    const state = soloFarm()
    expect(validateIntent(state, { type: 'move', run: false, t: 10, playerId: 'p1', dx: 1, dy: 0 })).toBeNull()
    expect(validateIntent(state, { type: 'move', run: false, t: 10, playerId: 'zz', dx: 1, dy: 0 })).toBe('unknownPlayer')
    expect(validateIntent(state, joinIntent(10, 'p1'))).toBe('alreadyPresent')
    const events = advance(state, [joinIntent(10, 'p1')], 20)
    expect(events).toEqual([{ type: 'rejected', t: 10, playerId: 'p1', intent: 'join', reason: 'alreadyPresent' }])
  })

  it('canUseItem equals validateIntent of a useItem at (tx, ty)', () => {
    const state = soloFarm()
    for (const [tx, ty] of [
      [4, 6],
      [4, 8],
      [4, 5],
    ] as const) {
      expect(canUseItem(state, 'p1', tx, ty)).toBe(
        validateIntent(state, { type: 'useItem', t: state.time, playerId: 'p1', tx, ty }),
      )
    }
    expect(canUseItem(state, 'nobody', 4, 6)).toBe('unknownPlayer')
  })

  it('playerIds lists present ids ascending by code unit', () => {
    const state = makeState()
    addPlayer(state, 'b')
    addPlayer(state, 'B')
    addPlayer(state, 'a')
    expect(playerIds(state)).toEqual(['B', 'a', 'b'])
    expect(playerIds(makeState())).toEqual([])
  })
})

describe('isIntent (rule 15.1)', () => {
  const record = { id: 'p1', name: 'Ann', inventory: starterSlots(), selectedSlot: 0, energy: 100, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' }
  const valid: Intent[] = [
    { type: 'join', t: 0, playerId: 'p1', name: 'Ann', record: null },
    { type: 'leave', t: 5, playerId: 'p1' },
    { type: 'move', run: false, t: 5, playerId: 'p1', dx: -1, dy: 1 },
    { type: 'selectSlot', t: 5, playerId: 'p1', slot: 7 },
    { type: 'moveItem', t: 5, playerId: 'p1', from: 0, to: 23 },
    { type: 'useItem', t: 5, playerId: 'p1', tx: 95, ty: 63 },
    { type: 'harvest', t: 5, playerId: 'p1', tx: 0, ty: 0 },
    { type: 'buy', t: 5, playerId: 'p1', item: 'snowknotSeed', count: 99 },
    { type: 'ship', t: 5, playerId: 'p1', slot: 23, count: 1 },
    { type: 'sleep', t: 5, playerId: 'p1' },
    { type: 'wake', t: 5, playerId: 'p1' },
    { type: 'deliver', t: 5, playerId: 'p1', order: 4, slot: 23, count: 99 },
    { type: 'upgrade', t: 5, playerId: 'p1', line: 'sluice', level: 3 },
    { type: 'buyPack', t: 5, playerId: 'p1', size: 10 },
    { type: 'ping', t: 5, playerId: 'p1', kind: 'cheer', tx: 95, ty: 63 },
  ]

  it('G-AC-43 accepts one valid example of each of the 15 types, with extra fields ignored', () => {
    expect(new Set(valid.map((i) => i.type)).size).toBe(15)
    for (const intent of valid) {
      expect(isIntent(intent)).toBe(true)
      expect(isIntent({ ...intent, extra: 1 })).toBe(true)
    }
    expect(isIntent({ type: 'join', t: 0, playerId: 'p1', name: 'Ann', record })).toBe(true)
    for (const item of ['channel', 'gildplumSeed']) expect(isIntent({ type: 'buy', t: 5, playerId: 'p1', item, count: 1 })).toBe(true)
  })

  const base = { t: 5, playerId: 'p1' }
  const invalid: [string, unknown][] = [
    ['null', null],
    ['a number', 3],
    ['an array', []],
    ['unknown type', { ...base, type: 'jump' }],
    ['missing type', { ...base }],
    ['t negative', { type: 'leave', t: -1, playerId: 'p1' }],
    ['t float', { type: 'leave', t: 1.5, playerId: 'p1' }],
    ['t unsafe', { type: 'leave', t: 2 ** 53, playerId: 'p1' }],
    ['t string', { type: 'leave', t: '5', playerId: 'p1' }],
    ['playerId empty', { type: 'leave', t: 5, playerId: '' }],
    ['playerId 33 units', { type: 'leave', t: 5, playerId: 'x'.repeat(33) }],
    ['playerId number', { type: 'leave', t: 5, playerId: 1 }],
    ['join name empty', { ...base, type: 'join', name: '', record: null }],
    ['join name 17 units', { ...base, type: 'join', name: 'n'.repeat(17), record: null }],
    ['join record missing', { ...base, type: 'join', name: 'Ann' }],
    ['join record undefined', { ...base, type: 'join', name: 'Ann', record: undefined }],
    ['join record invalid', { ...base, type: 'join', name: 'Ann', record: { id: 'p1' } }],
    ['join record id mismatch', { ...base, type: 'join', name: 'Ann', record: { ...record, id: 'p2' } }],
    ['move dx 2', { ...base, type: 'move', run: false, dx: 2, dy: 0 }],
    ['move dy -2', { ...base, type: 'move', run: false, dx: 0, dy: -2 }],
    ['move dx 0.5', { ...base, type: 'move', run: false, dx: 0.5, dy: 0 }],
    ['move run missing', { ...base, type: 'move', dx: 0, dy: 0 }],
    ['move run 1', { ...base, type: 'move', dx: 0, dy: 0, run: 1 }],
    ['move dy missing', { ...base, type: 'move', run: false, dx: 0 }],
    ['selectSlot -1', { ...base, type: 'selectSlot', slot: -1 }],
    ['selectSlot 8', { ...base, type: 'selectSlot', slot: 8 }],
    ['moveItem from 24', { ...base, type: 'moveItem', from: 24, to: 0 }],
    ['moveItem to -1', { ...base, type: 'moveItem', from: 0, to: -1 }],
    ['useItem tx 96', { ...base, type: 'useItem', tx: 96, ty: 0 }],
    ['useItem ty 64', { ...base, type: 'useItem', tx: 0, ty: 64 }],
    ['useItem tx -1', { ...base, type: 'useItem', tx: -1, ty: 0 }],
    ['harvest tx 96', { ...base, type: 'harvest', tx: 96, ty: 0 }],
    ['harvest ty 1.5', { ...base, type: 'harvest', tx: 0, ty: 1.5 }],
    ['buy produce', { ...base, type: 'buy', item: 'dewbulb', count: 1 }],
    ['buy count 0', { ...base, type: 'buy', item: 'dewbulbSeed', count: 0 }],
    ['buy count 100', { ...base, type: 'buy', item: 'dewbulbSeed', count: 100 }],
    ['ship slot 24', { ...base, type: 'ship', slot: 24, count: 1 }],
    ['ship count 0', { ...base, type: 'ship', slot: 0, count: 0 }],
    ['ship count 100', { ...base, type: 'ship', slot: 0, count: 100 }],
    ['join record above every farm energy', { ...base, type: 'join', name: 'Ann', record: { ...record, energy: 241 } }],
    ['join record without a tally', { ...base, type: 'join', name: 'Ann', record: { ...record, today: undefined } }],
    ['deliver order 5', { ...base, type: 'deliver', order: 5, slot: 0, count: 1 }],
    ['deliver order -1', { ...base, type: 'deliver', order: -1, slot: 0, count: 1 }],
    ['deliver slot 24', { ...base, type: 'deliver', order: 0, slot: 24, count: 1 }],
    ['deliver count 0', { ...base, type: 'deliver', order: 0, slot: 0, count: 0 }],
    ['upgrade unknown line', { ...base, type: 'upgrade', line: 'constructor', level: 2 }],
    ['upgrade level 1', { ...base, type: 'upgrade', line: 'hoe', level: 1 }],
    ['upgrade level missing', { ...base, type: 'upgrade', line: 'hoe' }],
    ['upgrade line missing', { ...base, type: 'upgrade', level: 2 }],
    ['buyPack size 4', { ...base, type: 'buyPack', size: 4 }],
    ['buyPack size as text', { ...base, type: 'buyPack', size: '3' }],
    ['ping unknown kind', { ...base, type: 'ping', kind: 'wave', tx: 0, ty: 0 }],
    ['ping tx 96', { ...base, type: 'ping', kind: 'look', tx: 96, ty: 0 }],
    ['ping ty 64', { ...base, type: 'ping', kind: 'look', tx: 0, ty: 64 }],
  ]
  for (const [name, value] of invalid) {
    it(`G-AC-43 rejects ${name}`, () => {
      expect(isIntent(value)).toBe(false)
    })
  }
})
