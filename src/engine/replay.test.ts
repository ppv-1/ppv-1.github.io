import { describe, expect, it } from 'vitest'
import { advance, createGame, defaultHandling, hashBoard, replay } from './index.ts'
import { newGame, ofType, press, release, setActive } from './test-helpers.ts'
import type { GameConfig, GameEvent, GameState, InputAction, InputEvent, ReplayLog } from './types.ts'

const CONFIG: GameConfig = { seed: 12345, lineGoal: null, garbage: true, handling: defaultHandling() }
const PIECE_GAP_MS = 37
const GARBAGE_EVERY = 25

function clone(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState
}

/** Board quality for the test driver: low, flat stacks without holes, and cleared lines. */
function evaluate(s: GameState): number {
  if (s.toppedOut) return -Infinity
  let aggregate = 0
  let holes = 0
  let bumpiness = 0
  let prev = -1
  for (let x = 0; x < 10; x++) {
    let height = 0
    for (let y = 39; y >= 0; y--) {
      if (s.board.cells[y * 10 + x] !== null) {
        if (height === 0) height = y + 1
      } else if (height > 0) holes++
    }
    aggregate += height
    if (prev >= 0) bumpiness += Math.abs(height - prev)
    prev = height
  }
  return -0.51 * aggregate + 0.76 * s.stats.linesCleared - 0.36 * holes - 0.18 * bumpiness
}

/** Press-release pairs at time t for one placement: rotation, then taps, then hard drop. */
function placement(t: number, turn: 0 | 1 | 2 | 3, dx: number): InputEvent[] {
  const out: InputEvent[] = []
  const tap = (a: InputAction): void => {
    out.push(press(t, a), release(t, a))
  }
  if (turn === 1) tap('rotateCW')
  if (turn === 2) tap('rotate180')
  if (turn === 3) tap('rotateCCW')
  for (let i = 0; i < Math.abs(dx); i++) tap(dx < 0 ? 'moveLeft' : 'moveRight')
  tap('hardDrop')
  return out
}

/** Plays a seeded game with a test-only driver and records every input passed to advance. */
function recordGame(pieces: number): { log: ReplayLog; live: GameState; liveEvents: GameEvent[] } {
  const live = createGame(CONFIG)
  const log: InputEvent[] = []
  const liveEvents: GameEvent[] = []
  for (let i = 0; i < pieces && !live.toppedOut; i++) {
    const t = live.time
    const prefix: InputEvent[] = i % GARBAGE_EVERY === GARBAGE_EVERY - 1 ? [{ type: 'garbage', t, rows: 1 }] : []
    let best: InputEvent[] = []
    let bestScore = -Infinity
    for (const turn of [0, 1, 2, 3] as const) {
      for (let dx = -5; dx <= 5; dx++) {
        const evs = [...prefix, ...placement(t, turn, dx)]
        const c = clone(live)
        advance(c, evs, t + 1)
        const score = evaluate(c)
        if (score > bestScore) {
          bestScore = score
          best = evs
        }
      }
    }
    liveEvents.push(...advance(live, best, t + 1))
    log.push(...best)
    liveEvents.push(...advance(live, [], t + PIECE_GAP_MS))
  }
  return { log: { version: 1, config: CONFIG, events: log, endTime: live.time }, live, liveEvents }
}

const recorded = recordGame(120)

function advanceInChunks(log: ReplayLog, chunk: number): GameState {
  const s = createGame(log.config)
  let i = 0
  for (let a = Math.min(chunk, log.endTime); ; a = Math.min(a + chunk, log.endTime)) {
    const evs: InputEvent[] = []
    while (i < log.events.length && log.events[i].t < a) evs.push(log.events[i++])
    advance(s, evs, a)
    if (a >= log.endTime) break
  }
  return s
}

describe('events', () => {
  it('E-AC-51: event-phase actions happen at T, timer-phase actions at T + 1', () => {
    const s = newGame({ das: 50, arr: 10 })
    setActive(s, 'T', 0, 4, 1)
    const ev = advance(s, [press(20, 'moveLeft')], 2000)
    const shifts = ofType(ev, 'shift').map((e) => e.t)
    expect(shifts.slice(0, 3)).toEqual([20, 70, 80])
    // Gravity lands the T at t 1000 (timer phase of T = 999); it locks at 1500 and the next piece spawns then.
    expect(ofType(ev, 'lock').map((e) => e.t)).toEqual([1500])
    expect(ofType(ev, 'spawn').map((e) => e.t)).toEqual([1500])

    const h = newGame()
    const hd = advance(h, [press(42, 'hardDrop')], 43)
    expect(ofType(hd, 'lock').map((e) => e.t)).toEqual([42])
    expect(ofType(hd, 'spawn').map((e) => e.t)).toEqual([42])
  })
})

describe('replay and determinism', () => {
  it('the recorded game is long enough and includes garbage', () => {
    expect(recorded.live.stats.piecesPlaced).toBeGreaterThanOrEqual(100)
    expect(recorded.live.toppedOut).toBe(false)
    expect(recorded.live.stats.garbageReceived).toBeGreaterThan(0)
    expect(recorded.live.stats.linesCleared).toBeGreaterThan(0)
  })

  it('E-AC-52: replaying the recorded log gives the same board hash, stats and events', () => {
    const r = replay(recorded.log)
    expect(hashBoard(r.state.board)).toBe(hashBoard(recorded.live.board))
    expect(r.state.stats).toEqual(recorded.live.stats)
    expect(r.events).toEqual(recorded.liveEvents)
    expect(JSON.stringify(r.state)).toBe(JSON.stringify(recorded.live))
  })

  it('replay rejects an unknown version', () => {
    const bad = { ...recorded.log, version: 2 } as unknown as ReplayLog
    expect(() => replay(bad)).toThrow(RangeError)
  })

  it('E-AC-53: advancing in chunks of 1, 17 and 1000 ms equals one advance', () => {
    const whole = JSON.stringify(replay(recorded.log).state)
    for (const chunk of [1, 17, 1000]) {
      expect(JSON.stringify(advanceInChunks(recorded.log, chunk)), `chunk ${chunk}`).toBe(whole)
    }
  })

  it('E-AC-54: a JSON clone taken mid-game continues identically', () => {
    const log = recorded.log
    const mid = Math.floor(log.endTime / 2)
    const a = createGame(log.config)
    advance(a, log.events.filter((e) => e.t < mid), mid)
    const b = clone(a)
    const rest = log.events.filter((e) => e.t >= mid)
    const ea = advance(a, rest, log.endTime)
    const eb = advance(b, rest, log.endTime)
    expect(eb).toEqual(ea)
    expect(JSON.stringify(b)).toBe(JSON.stringify(a))
    expect(JSON.stringify(a)).toBe(JSON.stringify(recorded.live))
  })

  it('the same seed and log give the same result twice', () => {
    expect(JSON.stringify(replay(recorded.log))).toBe(JSON.stringify(replay(recorded.log)))
  })
})
