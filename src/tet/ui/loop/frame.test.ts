import { describe, expect, it } from 'vitest'
import { createGame, replay } from '../../engine/index.ts'
import type { GameEvent, GameState, InputAction, InputEvent } from '../../engine/index.ts'
import { createGameClock } from './clock.ts'
import { runFrame } from './frame.ts'
import type { AdvanceFn, LoopSession } from './frame.ts'
import { createInputQueue, pushHeldAtStart } from './queue.ts'

const HANDLING = { das: 133, arr: 10, sdf: 20 } as const

describe('GameClock and InputQueue (U-AC-38)', () => {
  it('target is floor(real - start) and stamp is never negative', () => {
    const clock = createGameClock()
    clock.start(1000)
    expect(clock.target(1000)).toBe(0)
    expect(clock.target(1500.9)).toBe(500)
    expect(clock.stamp(999)).toBe(0)
    expect(clock.stamp(1250.7)).toBe(250)
    clock.rebase(5000, 100)
    expect(clock.target(5000)).toBe(100)
    expect(clock.target(5050)).toBe(150)
  })
  it('take returns events below until, keeps the others, never goes below stateTime, keeps order', () => {
    const q = createInputQueue()
    q.push('moveLeft', 'press', 10)
    q.push('moveLeft', 'release', 20)
    q.push('hold', 'press', 30)
    q.push('hold', 'release', 40)
    expect(q.take(15, 30)).toEqual([
      { type: 'press', action: 'moveLeft', t: 15 },
      { type: 'release', action: 'moveLeft', t: 20 },
    ])
    expect(q.size()).toBe(2)
    expect(q.take(30, 40)).toEqual([{ type: 'press', action: 'hold', t: 30 }])
    expect(q.take(40, 1000)).toEqual([{ type: 'release', action: 'hold', t: 40 }])
    expect(q.size()).toBe(0)
  })
  it('keeps t non-decreasing even when stamps arrive out of order', () => {
    const q = createInputQueue()
    q.push('hold', 'press', 50)
    q.push('hold', 'release', 40)
    const out = q.take(0, 100)
    expect(out.map((e) => e.t)).toEqual([50, 50])
  })
})

describe('held-at-start (U-AC-40)', () => {
  it('queues press at t 0 in InputAction order and nothing else', () => {
    const q = createInputQueue()
    pushHeldAtStart(q, ['hold', 'moveRight', 'moveLeft'])
    expect(q.take(0, 1)).toEqual([
      { type: 'press', action: 'moveLeft', t: 0 },
      { type: 'press', action: 'moveRight', t: 0 },
      { type: 'press', action: 'hold', t: 0 },
    ])
    expect(q.size()).toBe(0)
  })
})

function fakeSession(): { session: LoopSession; calls: Array<{ from: number; until: number }>; advance: AdvanceFn } {
  const state = { time: 0, toppedOut: false, finished: false } as unknown as GameState
  const calls: Array<{ from: number; until: number }> = []
  const fake: AdvanceFn = (s, _events, until) => {
    calls.push({ from: s.time, until })
    s.time = until
    return []
  }
  const clock = createGameClock()
  clock.start(0)
  return { session: { state, clock, queue: createInputQueue(), log: [] }, calls, advance: fake }
}

describe('runFrame (U-AC-40)', () => {
  it('Sprint advances at most 250 ms after a 5000 ms real gap, then continues without a second jump', () => {
    const { session, calls, advance: fake } = fakeSession()
    runFrame(session, 5000, 'sprint', fake)
    expect(session.state.time).toBe(250)
    runFrame(session, 5016, 'sprint', fake)
    expect(session.state.time).toBe(266)
    expect(calls).toHaveLength(2)
  })
  it('U-AC-48: keys stamped inside a stalled gap are moved to the limited target, and later keys are not raised', () => {
    const { session, advance: fake } = fakeSession()
    session.state.time = 1000
    session.clock.rebase(1000, 1000)
    // Stall: real time jumps to 3000; a key pressed at real 2900 is stamped 2900 on the old clock.
    session.queue.push('hold', 'press', session.clock.stamp(2900))
    runFrame(session, 3000, 'sprint', fake)
    expect(session.state.time).toBe(1250)
    // A key pressed 10 ms after the frame is stamped on the rebased clock.
    session.queue.push('hold', 'release', session.clock.stamp(3010))
    runFrame(session, 3016, 'sprint', fake)
    const applied = session.log.map((e) => e.t)
    expect(applied).toEqual([1250, 1260])
    expect(session.state.time).toBe(1266)
  })
  it('Versus advances exactly 5000 ms in chunks of at most 1000', () => {
    const { session, calls, advance: fake } = fakeSession()
    runFrame(session, 5000, 'versus', fake)
    expect(session.state.time).toBe(5000)
    expect(calls.length).toBe(5)
    for (const c of calls) expect(c.until - c.from).toBeLessThanOrEqual(1000)
    runFrame(session, 5300, 'versus', fake)
    expect(session.state.time).toBe(5300)
  })
  it('does not advance a finished or topped-out game', () => {
    const { session, calls, advance: fake } = fakeSession()
    session.state.finished = true
    runFrame(session, 100, 'sprint', fake)
    expect(calls).toHaveLength(0)
  })
  it('stops when the advance function makes no progress', () => {
    const { session } = fakeSession()
    const stuck: AdvanceFn = () => []
    expect(runFrame(session, 100, 'versus', stuck)).toEqual([])
  })
})

describe('runFrame against the real engine (U-AC-39)', () => {
  const ACTIONS: InputAction[] = ['moveLeft', 'moveRight', 'softDrop', 'hardDrop', 'rotateCW', 'rotateCCW', 'rotate180', 'hold']

  function lcg(seed: number): () => number {
    let s = seed >>> 0
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      return s / 4294967296
    }
  }

  function drive(mode: 'sprint' | 'versus', seed: number): { session: LoopSession; emitted: GameEvent[] } {
    const rand = lcg(seed)
    const config = { seed, lineGoal: null, garbage: false, handling: HANDLING }
    const state = createGame(config)
    const clock = createGameClock()
    clock.start(0)
    const session: LoopSession = { state, clock, queue: createInputQueue(), log: [] }
    const down = new Set<InputAction>()
    const emitted: GameEvent[] = []
    let real = 0
    while (real < 20000 && !state.toppedOut) {
      const len = 1 + Math.floor(rand() * 40)
      const keyCount = Math.floor(rand() * 3)
      for (let i = 0; i < keyCount; i++) {
        const action = ACTIONS[Math.floor(rand() * ACTIONS.length)] as InputAction
        const stamp = real + Math.floor(rand() * len)
        if (down.has(action)) {
          down.delete(action)
          session.queue.push(action, 'release', clock.stamp(stamp))
        } else {
          down.add(action)
          session.queue.push(action, 'press', clock.stamp(stamp))
        }
      }
      real += len
      emitted.push(...runFrame(session, real, mode))
    }
    return { session, emitted }
  }

  for (const mode of ['sprint', 'versus'] as const) {
    it(`${mode}: final state equals replay of the session log`, () => {
      for (const seed of [1, 2, 3]) {
        const { session, emitted } = drive(mode, seed)
        const log: InputEvent[] = session.log
        const result = replay({ version: 1, config: session.state.config, events: log, endTime: session.state.time })
        expect(JSON.stringify(result.state)).toBe(JSON.stringify(session.state))
        expect(result.events.length).toBe(emitted.length)
        expect(log.length).toBeGreaterThan(10)
        expect(session.state.time > 1000).toBe(true)
      }
    })
  }
})
