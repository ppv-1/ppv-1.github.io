// G-AC-45, G-AC-46: determinism. The same seed and intent log give the same state, events and hash, in one call,
// in chunks, through a JSON clone or through `replay`. G-AC-53: purity of every source file of this folder.
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MS_PER_DAY, TICK_MS } from './constants.ts'
import { advance, createFarm } from './farm.ts'
import { hashState } from './hash.ts'
import { applyTime } from './intents.ts'
import { tileIndex } from './map.ts'
import { rollRarity } from './rarity.ts'
import { replay } from './replay.ts'
import { cloneState, eventsOfType, eventTypes, joinIntent } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, IntentType, WorldSettings } from './types.ts'

const SEED = 1
const A = 'ana' // spawn 0, (4,5): reaches the door and the soil (4,6)
const B = 'bo' // spawn 1, (6,5): reaches the door and the soil (6,6)
const HOE = 0
const CAN = 1
const SEEDS = 2
/** The first free slot of the starter bag, after the two clearing tools (clearing.md rule 4.2). */
const FREE = 5

/** The day-end tick runs at the sleep time, so the next day starts one tick later. */
const DAY2 = 90000 + TICK_MS
const DAY3 = DAY2 + 1000 + TICK_MS
const DAY4 = DAY3 + 1000 + TICK_MS
/** Day 4 runs to its forced end at 02:00; the log stops a little into day 5. */
const UNTIL = DAY4 + MS_PER_DAY + 5000

function move(t: number, playerId: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1): Intent {
  return { type: 'move', run: false, t, playerId, dx, dy }
}
function use(t: number, playerId: string, tx: number, ty: number): Intent {
  return { type: 'useItem', t, playerId, tx, ty }
}
function select(t: number, playerId: string, slot: number): Intent {
  return { type: 'selectSlot', t, playerId, slot }
}
function sleep(t: number, playerId: string): Intent {
  return { type: 'sleep', t, playerId }
}

/**
 * A two-player co-op log over four days with every intent type of game.md and `deliver`: till, water and plant on day 1; bo walks to the
 * counter and buys; ana sleeps, wakes and sleeps again; bo leaves and rejoins on day 2; both harvest on day 4,
 * ana walks to the bin and ships; day 4 ends by force. A tile takes 250 ms; a
 * new direction from standing needs a turn and then the walk, and letting go mid-step finishes the step.
 */
function coopLog(): Intent[] {
  return [
    joinIntent(0, A, 'Ana'),
    joinIntent(0, B, 'Bo'),
    use(10, A, 4, 6),
    use(10, B, 6, 6),
    select(20, A, CAN),
    select(20, B, SEEDS),
    use(30, A, 4, 6),
    use(30, B, 6, 6),
    select(40, A, SEEDS),
    select(40, B, CAN),
    use(50, A, 4, 6),
    use(50, B, 6, 6),
    { type: 'moveItem', t: 60, playerId: A, from: SEEDS, to: FREE },
    { type: 'moveItem', t: 70, playerId: A, from: FREE, to: SEEDS },
    { type: 'wake', t: 80, playerId: B },
    move(100, B, 1, 0),
    move(110, B, 1, 0), // 8 tiles: (6,5) to (14,5)
    move(2000, B, 0, -1), // up at the next centre, to (14,4)
    move(2300, B, 0, 0),
    { type: 'buy', t: 80000, playerId: B, item: 'sunpodSeed', count: 2 },
    move(80010, B, 0, 1),
    move(80020, B, 0, 1),
    move(80200, B, -1, 0),
    move(82100, B, 0, 0),
    sleep(85000, A),
    { type: 'wake', t: 86000, playerId: A },
    sleep(90000, A),
    sleep(90000, B),
    // Day 2
    select(DAY2 + 10, A, CAN),
    use(DAY2 + 20, A, 4, 6),
    use(DAY2 + 20, B, 6, 6),
    { type: 'leave', t: DAY2 + 100, playerId: B },
    joinIntent(DAY2 + 200, B, 'Bo'),
    sleep(DAY2 + 1000, A),
    sleep(DAY2 + 1000, B),
    // Day 3
    use(DAY3 + 20, A, 4, 6),
    use(DAY3 + 20, B, 6, 6),
    sleep(DAY3 + 1000, A),
    sleep(DAY3 + 1000, B),
    // Day 4: both crops are ripe.
    { type: 'harvest', t: DAY4 + 10, playerId: A, tx: 4, ty: 6 },
    { type: 'harvest', t: DAY4 + 10, playerId: B, tx: 6, ty: 6 },
    move(DAY4 + 10, B, 0, 1), // one step down, out of ana's way
    move(DAY4 + 10, B, 0, 0),
    move(DAY4 + 20, A, 1, 0),
    move(DAY4 + 30, A, 1, 0), // 17 tiles: spawn (4,5) to (21,5), below the bin
    move(DAY4 + 4200, A, 0, 0),
    { type: 'ship', t: DAY4 + 4350, playerId: A, slot: FREE, count: 1 },
    select(DAY4 + 4360, A, HOE),
    move(DAY4 + 5000, B, 1, 0),
    move(DAY4 + 5010, B, 1, 0), // 9 tiles: (6,6) to (15,6)
    move(DAY4 + 7200, B, 0, -1), // up at the next centre, to (15,5), below the quest board
    move(DAY4 + 7500, B, 0, 0),
    { type: 'deliver', t: DAY4 + 8000, playerId: B, order: 1, slot: FREE + 1, count: 1 },
    { type: 'ping', t: DAY4 + 9000, playerId: B, kind: 'look', tx: 21, ty: 4 },
  ]
}

/** Advances a fresh farm in chunks of `chunk` ms, passing each chunk exactly the intents that apply in it. */
function advanceInChunks(seed: number, log: readonly Intent[], untilMs: number, chunk: number, gold?: number, settings?: WorldSettings): { state: FarmState; events: GameEvent[] } {
  const state = createFarm(seed, settings, gold)
  const events: GameEvent[] = []
  let next = 0
  while (state.time < untilMs) {
    const end = Math.min(state.time + chunk, untilMs)
    const start = next
    while (next < log.length && applyTime((log[next] as Intent).t) < end) next++
    events.push(...advance(state, log.slice(start, next), end))
  }
  return { state, events }
}

describe('the co-op log', () => {
  it('uses every intent type of game.md and deliver, two players and four day ends, and its actions succeed', () => {
    const log = coopLog()
    const types = new Set<IntentType>(log.map((i) => i.type))
    expect([...types].sort()).toEqual(
      ['buy', 'deliver', 'harvest', 'join', 'leave', 'move', 'moveItem', 'ping', 'selectSlot', 'ship', 'sleep', 'useItem', 'wake'].sort(),
    )
    const { state, events } = replay(SEED, log, UNTIL, { ...DEFAULT_SETTINGS, weather: 'off' }) // rain would make the can reject
    expect(eventsOfType(events, 'rejected').map((e) => [e.playerId, e.reason])).toEqual([[B, 'notAsleep']])
    const days = eventsOfType(events, 'dayEnded')
    expect(days.map((d) => [d.day, d.forced])).toEqual([
      [2, false],
      [3, false],
      [4, false],
      [5, true],
    ])
    // On the wide map ana's dewbulb ripens rare in the night of day 3 and bo's common: 75 gold, not 50.
    expect([4, 6].map((x) => rollRarity(SEED, 2, tileIndex(x, 6), 1))).toEqual(['rare', 'common'])
    expect(days[3]?.earnings).toBe(75)
    expect(eventsOfType(events, 'bought')).toEqual([{ type: 'bought', t: 80000, playerId: B, item: 'sunpodSeed', count: 2, cost: 80 }])
    expect(eventsOfType(events, 'harvested').map((e) => [e.playerId, e.crop])).toEqual([
      [A, 'dewbulb'],
      [B, 'dewbulb'],
    ])
    expect(days[0]?.tallies.map((r) => [r.playerId, r.tilled, r.planted, r.watered])).toEqual([[A, 1, 1, 1], [B, 1, 1, 1]])
    expect(days[3]?.tallies.map((r) => [r.playerId, r.earned, r.harvested])).toEqual([[A, 75, 1], [B, 50, 2]]) // ship, deliver
    expect(days[3]?.seasonTallies).toBeNull()
    expect(eventsOfType(events, 'pinged')).toEqual([{ type: 'pinged', t: DAY4 + 9000, playerId: B, kind: 'look', tx: 21, ty: 4 }])
    expect(eventsOfType(events, 'delivered').map((e) => [e.playerId, e.order, e.count])).toEqual([[B, 1, 1]])
    expect(state.orders.progress).toEqual([0, 1, 0, 3, 75]) // three harvested, one of them a bonus; the big day earned 75
    expect(eventsOfType(events, 'shipped').map((e) => e.value)).toEqual([75])
    expect(eventsOfType(events, 'playerJoined').map((e) => e.restored)).toEqual([false, false, true])
    expect(eventTypes(events).filter((t) => t === 'woke')).toHaveLength(1)
    expect(state.day).toBe(5)
    expect(state.gold).toBe(150 - 80 + 75)
    expect(Object.keys(state.players).sort()).toEqual([A, B])
  })
})

describe('determinism (rule 18.3, G-AC-45, G-AC-46)', () => {
  it('G-AC-45 determinism replay: the log replayed twice gives equal states, events and hashState', () => {
    const first = replay(SEED, coopLog(), UNTIL)
    const second = replay(SEED, coopLog(), UNTIL)
    expect(JSON.stringify(second.state)).toBe(JSON.stringify(first.state))
    expect(second.events).toEqual(first.events)
    expect(hashState(second.state)).toBe(hashState(first.state))
  })

  it('G-AC-46 advancing in chunks of 10, 170 and 100000 ms equals one advance', () => {
    const whole = replay(SEED, coopLog(), UNTIL)
    for (const chunk of [10, 170, 100000]) {
      const chunked = advanceInChunks(SEED, coopLog(), UNTIL, chunk)
      expect(JSON.stringify(chunked.state)).toBe(JSON.stringify(whole.state))
      expect(chunked.events).toEqual(whole.events)
      expect(hashState(chunked.state)).toBe(hashState(whole.state))
    }
  })

  it('G-AC-46 a JSON clone taken mid-log continues identically', () => {
    const log = coopLog()
    const mid = DAY3 + 500
    const original = createFarm(SEED)
    const before = log.filter((i) => applyTime(i.t) < mid)
    const after = log.filter((i) => applyTime(i.t) >= mid)
    const firstEvents = advance(original, before, mid)
    const clone = cloneState(original)
    const a = advance(original, after, UNTIL)
    const b = advance(clone, after, UNTIL)
    expect(b).toEqual(a)
    expect(JSON.stringify(clone)).toBe(JSON.stringify(original))
    expect([...firstEvents, ...a]).toEqual(replay(SEED, log, UNTIL).events)
  })

  it('G-AC-45 a log recorded live in uneven steps replays through replay to the same hash', () => {
    const log = coopLog()
    const live = createFarm(SEED)
    const recorded: Intent[] = []
    let next = 0
    let step = 0
    while (live.time < UNTIL) {
      step++
      const end = Math.min(live.time + TICK_MS * (1 + ((step * 37) % 900)), UNTIL)
      const batch: Intent[] = []
      while (next < log.length && applyTime((log[next] as Intent).t) < end) batch.push(log[next++] as Intent)
      advance(live, batch, end)
      recorded.push(...batch)
    }
    expect(hashState(replay(SEED, recorded, UNTIL).state)).toBe(hashState(live))
  })

  it('AL-AC-19 replay with other settings and gold equals a chunked run with the same two', () => {
    const settings = { ...DEFAULT_SETTINGS, dayMinutes: 6, seasonDays: 14, energy: 150, moveSpeed: 'fast' } as const
    const log = coopLog().filter((i) => i.t < 85000)
    const until = 370000
    const whole = replay(SEED, log, until, settings, 1500)
    const state = createFarm(SEED, settings, 1500)
    const events = [...advance(state, log.filter((i) => i.t < 5000), 5000), ...advance(state, log.filter((i) => i.t >= 5000), until)]
    expect(state).toEqual(whole.state)
    expect(events).toEqual(whole.events)
    expect([state.day, state.players[A]?.energy]).toEqual([2, 75])
  })

  it('AL-AC-19 a log with upgrades and wide actions replays equally, in one call and in chunks', () => {
    const extra: Intent[] = [
      { type: 'upgrade', t: 80000, playerId: B, line: 'hoe', level: 2 },
      { type: 'upgrade', t: 80000, playerId: B, line: 'wateringCan', level: 2 },
      { type: 'upgrade', t: 80000, playerId: B, line: 'basket', level: 2 },
      { type: 'upgrade', t: 80000, playerId: B, line: 'sluice', level: 2 }, // refused: 1500 gold does not pay for it
      select(80300, A, HOE),
      use(80310, A, 3, 6),
      select(80320, A, SEEDS),
      use(80330, A, 3, 6),
      select(80340, A, CAN),
      use(80350, A, 3, 6),
    ]
    const dry: WorldSettings = { ...DEFAULT_SETTINGS, weather: 'off' } // rain would make the can reject
    const log = [...coopLog(), ...extra].sort((a, b) => a.t - b.t)
    const whole = replay(SEED, log, UNTIL, dry, 1500)
    expect(eventsOfType(whole.events, 'upgraded').map((e) => [e.line, e.level, e.cost])).toEqual([
      ['hoe', 2, 300],
      ['wateringCan', 2, 500],
      ['basket', 2, 400],
    ])
    expect(eventsOfType(whole.events, 'rejected').map((e) => e.reason)).toEqual(['notAsleep', 'notEnoughGold'])
    expect(eventsOfType(whole.events, 'tilled').slice(2).map((e) => [e.tx, e.ty])).toEqual([[3, 6], [2, 6]])
    expect(eventsOfType(whole.events, 'harvested').map((e) => [e.playerId, e.tx])).toEqual([[A, 4], [A, 3], [B, 6]])
    expect(whole.state.upgrades).toEqual({ hoe: 2, wateringCan: 2, basket: 2, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 })
    expect(replay(SEED, log, UNTIL, dry, 1500)).toEqual(whole)
    for (const chunk of [10, 170, 100000]) expect(advanceInChunks(SEED, log, UNTIL, chunk, 1500, dry)).toEqual(whole)
  })

  it('AL-AC-19 a log that buys, lays and lifts channels replays equally, in one call and in chunks', () => {
    const extra: Intent[] = [
      { type: 'buy', t: 80000, playerId: B, item: 'channel', count: 2 }, // slot FREE + 1, after the sunpod seeds
      select(80001, B, FREE + 1),
      use(80011, B, 14, 5),
      select(80100, B, HOE),
      use(80110, B, 14, 5),
      select(80120, B, FREE + 1),
      use(80130, B, 13, 5),
    ]
    const log = [...coopLog(), ...extra].sort((a, b) => a.t - b.t)
    const whole = replay(SEED, log, UNTIL, undefined, 1500)
    expect(eventsOfType(whole.events, 'channelLaid').map((e) => e.tx)).toEqual([14, 13])
    expect(eventsOfType(whole.events, 'channelLifted').map((e) => e.tx)).toEqual([14])
    expect(whole.state.channels).toHaveLength(1)
    for (const chunk of [10, 170, 100000]) expect(advanceInChunks(SEED, log, UNTIL, chunk, 1500)).toEqual(whole)
  })

  it('AL-AC-19 a log that buys a mystery pack and plants from it replays equally, in one call and in chunks', () => {
    const extra: Intent[] = [
      { type: 'buyPack', t: 80000, playerId: B, size: 3 }, // slots FREE + 1 to FREE + 3, after the sunpod seeds
      { type: 'buyPack', t: 80005, playerId: B, size: 3 },
      select(DAY2 + 1, B, HOE),
      use(DAY2 + 2, B, 5, 6),
      select(DAY2 + 11, B, FREE + 2), // the mistcup of rule 17.12
      use(DAY2 + 12, B, 5, 6),
      select(DAY2 + 13, B, CAN),
    ]
    const log = [...coopLog(), ...extra].sort((a, b) => a.t - b.t)
    const whole = replay(1, log, UNTIL, undefined, 1500)
    expect(eventsOfType(whole.events, 'packOpened').map((e) => [e.playerId, e.size, e.seeds[1]])).toEqual([[B, 3, 'mistcupSeed']])
    expect(eventsOfType(whole.events, 'rejected').filter((e) => e.intent === 'buyPack').map((e) => e.reason)).toEqual(['packSoldOut'])
    expect(eventsOfType(whole.events, 'planted').map((e) => e.crop)).toContain('mistcup')
    expect([whole.state.packDraws, whole.state.packBought]).toEqual([3, false])
    for (const chunk of [10, 170, 100000]) expect(advanceInChunks(1, log, UNTIL, chunk, 1500)).toEqual(whole)
  })

  it('G-AC-45 a different seed or one changed intent gives a different hash', () => {
    const base = hashState(replay(SEED, coopLog(), UNTIL).state)
    expect(hashState(replay(SEED + 1, coopLog(), UNTIL).state)).not.toBe(base)
    const changed = coopLog().map((i) => (i.type === 'buy' ? { ...i, count: 1 } : i))
    expect(hashState(replay(SEED, changed, UNTIL).state)).not.toBe(base)
    const moved = coopLog().map((i) => (i.type === 'useItem' && i.playerId === B && i.t === 10 ? { ...i, tx: 7 } : i))
    expect(hashState(replay(SEED, moved, UNTIL).state)).not.toBe(base)
  })
})

/** Source text of every non-test module of this folder, read through Vite so the test needs no Node import. */
const SOURCES: Record<string, string> = import.meta.glob(['./*.ts', '!./*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const FORBIDDEN: readonly RegExp[] = [
  /Date\.now/,
  /performance\./,
  /Math\.random/,
  /\bsetTimeout\b/,
  /\bsetInterval\b/,
  /\bwindow\b/,
  /\bdocument\b/,
]

describe('purity (rule 18, G-AC-53)', () => {
  it('G-AC-53 reads every source file of the folder', () => {
    const names = Object.keys(SOURCES).sort()
    for (const name of ['./farm.ts', './index.ts', './replay.ts', './save.ts', './types.ts', './test-helpers.ts']) {
      expect(names).toContain(name)
    }
    expect(names.some((n) => n.endsWith('.test.ts'))).toBe(false)
    for (const text of Object.values(SOURCES)) expect(text.length).toBeGreaterThan(0)
    expect(SOURCES['./farm.ts']).toContain('export function advance')
  })

  it('G-AC-53 no source file uses a clock, a timer, the DOM or Math.random', () => {
    for (const [name, text] of Object.entries(SOURCES)) {
      for (const pattern of FORBIDDEN) expect(pattern.test(text), `${name} matches ${String(pattern)}`).toBe(false)
    }
  })

  it('G-AC-53 no source file imports from outside the folder or a package', () => {
    const specifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g
    for (const [name, text] of Object.entries(SOURCES)) {
      for (const match of text.matchAll(specifier)) {
        const target = match[1] ?? ''
        expect(/^\.\/[\w.-]+\.ts$/.test(target), `${name} imports '${target}'`).toBe(true)
      }
    }
  })
})
