import { describe, expect, it } from 'vitest'
import { advance, createGame, hashBoard } from '../engine/index.ts'
import type { GameState, HandlingSettings, InputEvent } from '../engine/types.ts'
import { createStream } from './stream.ts'
import type { OpponentInputsMsg } from './protocol.ts'

const BATCH_MS = 50
const SEED = 20240607

function newGame(seed: number, handling: HandlingSettings): GameState {
  return createGame({ seed, lineGoal: null, garbage: true, handling })
}

/** Batching never calls the engine, so a state with only a clock is enough here. */
interface Clock { time: number }
function clockState(time: number): GameState & Clock {
  const state: unknown = { time }
  return state as GameState & Clock
}

describe('createStream batching', () => {
  it('P-AC-26 seq counts 0, 1, 2 and upTo is local.time each time', () => {
    const local = clockState(0)
    const stream = createStream(local, clockState(0))
    const seqs: number[] = []
    const ups: number[] = []
    for (const time of [100, 250, 250]) {
      local.time = time
      const b = stream.nextBatch()
      seqs.push(b.seq)
      ups.push(b.upTo)
      expect(b.type).toBe('inputs')
      expect(b.events).toEqual([])
    }
    expect(seqs).toEqual([0, 1, 2])
    expect(ups).toEqual([100, 250, 250])
  })

  it('P-AC-26 each recorded event appears in exactly one batch, in log order', () => {
    const local = clockState(60)
    const stream = createStream(local, clockState(0))
    const e1: InputEvent[] = [
      { type: 'press', t: 5, action: 'moveLeft' },
      { type: 'release', t: 20, action: 'moveLeft' },
    ]
    stream.record(e1)
    const e2: InputEvent[] = [{ type: 'press', t: 70, action: 'rotateCW' }]
    expect(stream.nextBatch().events).toEqual(e1)
    local.time = 120
    stream.record(e2)
    expect(stream.nextBatch().events).toEqual(e2)
    expect(stream.nextBatch().events).toEqual([])
  })

  it('P-AC-27 stampGarbage uses local.time and the stamped event is batched once', () => {
    const local = clockState(1234)
    const stream = createStream(local, clockState(0))
    const g = stream.stampGarbage(4)
    expect(g).toEqual({ type: 'garbage', t: 1234, rows: 4 })
    // stampGarbage does not log by itself.
    expect(stream.nextBatch().events).toEqual([])
    local.time = 1300
    stream.record([g])
    expect(stream.nextBatch().events).toEqual([g])
    expect(stream.nextBatch().events).toEqual([])
  })
})

describe('createStream round trip', () => {
  it('P-AC-23 batches fed to a second engine reproduce the local board hash, with garbage', () => {
    const sender: HandlingSettings = { das: 90, arr: 3, sdf: 'instant' }
    const local = newGame(SEED, sender)
    const remote = newGame(SEED, sender)
    const stream = createStream(local, remote)

    // A scripted player: moves, rotations and hard drops, plus garbage arriving at known times.
    const script: InputEvent[] = []
    const actions = ['moveLeft', 'moveLeft', 'rotateCW', 'hardDrop', 'moveRight', 'moveRight', 'moveRight', 'hold', 'rotateCCW', 'hardDrop'] as const
    for (let i = 0; i < 50; i++) {
      const action = actions[i % actions.length] ?? 'hardDrop'
      const t = 40 + i * 37
      script.push({ type: 'press', t, action })
      script.push({ type: 'release', t: t + 20, action })
    }
    script.sort((a, b) => a.t - b.t)
    const garbageAt = new Map<number, number>([[300, 2], [900, 3]])

    let next = 0
    let fed = 0
    const pending: InputEvent[] = []
    // Advances the local game to `until`, as the session does, and logs exactly what it passed.
    const step = (until: number): void => {
      const events: InputEvent[] = pending.splice(0)
      while (script[next] !== undefined && (script[next]?.t ?? 0) < until) {
        const ev = script[next]
        next += 1
        if (ev !== undefined && ev.t >= local.time) events.push(ev)
      }
      events.sort((x, y) => x.t - y.t)
      advance(local, events, until)
      stream.record(events)
    }
    for (let now = BATCH_MS; now <= 1300; now += BATCH_MS) {
      for (const [at, rows] of garbageAt) {
        if (at >= now - BATCH_MS && at < now) {
          step(at)
          pending.push(stream.stampGarbage(rows))
        }
      }
      step(now)
      const batch = stream.nextBatch()
      const msg: OpponentInputsMsg = { type: 'opponentInputs', seq: batch.seq, upTo: batch.upTo, events: batch.events }
      // Through JSON, as on the wire.
      stream.feedOpponent(JSON.parse(JSON.stringify(msg)) as OpponentInputsMsg)
      fed += batch.events.length
    }
    expect(local.toppedOut).toBe(false)
    expect(fed).toBeGreaterThan(20)
    expect(remote.time).toBe(local.time)
    expect(hashBoard(remote.board)).toBe(hashBoard(local.board))
    expect(local.stats.garbageReceived).toBe(5)
    expect(local.stats.piecesPlaced).toBeGreaterThan(5)
    expect(JSON.stringify(remote)).toBe(JSON.stringify(local))
  })
})
