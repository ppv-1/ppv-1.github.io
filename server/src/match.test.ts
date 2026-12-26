import { afterEach, describe, expect, it } from 'vitest'
import { createHarness } from './test-helpers.ts'
import type { Harness, TestClient } from './test-helpers.ts'
import type { HandlingSettings } from '../../src/tet/engine/types.ts'

let h: Harness | null = null
afterEach(async () => {
  await h?.stop()
  h = null
})

async function pair(options = {}): Promise<{ s: Harness; a: TestClient; b: TestClient }> {
  const s = await createHarness(options)
  h = s
  const a = await s.connect()
  const b = await s.connect()
  await a.next('welcome')
  await b.next('welcome')
  await s.lobby(a, b)
  return { s, a, b }
}

describe('ready and start', () => {
  it('P-AC-6 both ready: same start with seed, countdown and handling by slot', async () => {
    const { a, b } = await pair({ countdownMs: 1234 })
    const ha: HandlingSettings = { das: 100, arr: 5, sdf: 30 }
    const hb: HandlingSettings = { das: 200, arr: 0, sdf: 'instant' }
    a.send({ type: 'ready', ready: true, handling: ha })
    expect((await a.next('room')).players).toEqual([{ ready: true }, { ready: false }])
    expect((await b.next('room')).players).toEqual([{ ready: true }, { ready: false }])
    b.send({ type: 'ready', ready: true, handling: hb })
    await a.next('room')
    await b.next('room')
    const sa = await a.next('start')
    const sb = await b.next('start')
    expect(sa).toEqual(sb)
    expect(Number.isInteger(sa.seed)).toBe(true)
    expect(sa.seed).toBeGreaterThanOrEqual(0)
    expect(sa.seed).toBeLessThanOrEqual(4294967295)
    expect(sa.countdownMs).toBe(1234)
    expect(sa.handling).toEqual([ha, hb])
  })

  it('ready can be withdrawn before the other is ready', async () => {
    const { a, b } = await pair()
    a.send({ type: 'ready', ready: true, handling: { das: 1, arr: 1, sdf: 1 } })
    await a.next('room')
    await b.next('room')
    a.send({ type: 'ready', ready: false, handling: { das: 1, arr: 1, sdf: 1 } })
    expect((await b.next('room')).players).toEqual([{ ready: false }, { ready: false }])
    await a.next('room')
    expect(a.inbox).toEqual([])
  })

  it('P-AC-7 rematches draw seeds from the injected source', async () => {
    const seeds = [111, 222, 4294967295]
    let i = 0
    const { s, a, b } = await pair({ seed: () => seeds[i++] ?? 0 })
    const got: number[] = []
    for (let round = 0; round < 3; round++) {
      a.send({ type: 'ready', ready: true, handling: { das: 133, arr: 10, sdf: 20 } })
      await a.next('room')
      await b.next('room')
      b.send({ type: 'ready', ready: true, handling: { das: 133, arr: 10, sdf: 20 } })
      await a.next('room')
      await b.next('room')
      got.push((await a.next('start')).seed)
      await b.next('start')
      b.send({ type: 'topOut', t: 5 })
      expect((await a.next('result')).winner).toBe(0)
      await b.next('result')
    }
    expect(got).toEqual(seeds)
    expect(s.relay.roomCount()).toBe(1)
  })
})

describe('relaying during a match', () => {
  it('P-AC-8 inputs reach the opponent unchanged, in order, not echoed', async () => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    const e1 = [{ type: 'press', t: 3, action: 'moveLeft' }, { type: 'garbage', t: 7, rows: 2 }]
    a.send({ type: 'inputs', seq: 0, upTo: 50, events: e1 })
    a.send({ type: 'inputs', seq: 1, upTo: 100, events: [] })
    expect(await b.next('opponentInputs')).toEqual({ type: 'opponentInputs', seq: 0, upTo: 50, events: e1 })
    expect(await b.next('opponentInputs')).toEqual({ type: 'opponentInputs', seq: 1, upTo: 100, events: [] })
    await s.waitPlaying(a, b)
    b.send({ type: 'attack', t: 1, lines: 4 })
    // The next message a gets is the attack's garbage, so nothing was echoed before it.
    expect(await a.next('garbage')).toEqual({ type: 'garbage', lines: 4 })
  })

  it('inputs are accepted during the countdown', async () => {
    const { s, a, b } = await pair({ countdownMs: 60000 })
    await s.startMatch(a, b)
    a.send({ type: 'inputs', seq: 0, upTo: 10, events: [] })
    expect((await b.next('opponentInputs')).seq).toBe(0)
  })

  it.each([
    ['a gap in seq', [{ seq: 1, upTo: 10, events: [] }]],
    ['a decreasing upTo', [{ seq: 0, upTo: 100, events: [] }, { seq: 1, upTo: 50, events: [] }]],
    ['an event before the previous upTo', [
      { seq: 0, upTo: 100, events: [] },
      { seq: 1, upTo: 200, events: [{ type: 'press', t: 99, action: 'hold' }] },
    ]],
    ['an event at upTo', [{ seq: 0, upTo: 100, events: [{ type: 'press', t: 100, action: 'hold' }] }]],
    ['257 events', [{
      seq: 0, upTo: 100,
      events: Array.from({ length: 257 }, () => ({ type: 'press', t: 1, action: 'hold' })),
    }]],
    ['a repeated seq', [{ seq: 0, upTo: 10, events: [] }, { seq: 0, upTo: 20, events: [] }]],
  ])('P-AC-9 %s makes the sender lose with reason invalid', async (_name, batches) => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    for (const batch of batches) a.send({ type: 'inputs', ...batch })
    const resB = await b.until('result')
    const resA = await a.until('result')
    expect(resA).toEqual({ type: 'result', winner: 1, reason: 'invalid' })
    expect(resB).toEqual(resA)
  })

  it('P-AC-10 attack reaches only the other slot as garbage', async () => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    await s.waitPlaying(a, b)
    b.send({ type: 'attack', t: 10, lines: 3 })
    expect(await a.next('garbage')).toEqual({ type: 'garbage', lines: 3 })
    // b gets nothing from its own attack: its next message is the answer to this probe.
    b.send({ type: 'ready', ready: true, handling: { das: 1, arr: 1, sdf: 1 } })
    expect((await b.next('error')).code).toBe('bad-phase')
  })
})

describe('result, disconnect, wrong phase', () => {
  it('P-AC-11 topOut gives both the result; a later topOut changes nothing', async () => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    a.send({ type: 'topOut', t: 500 })
    const expected = { type: 'result', winner: 1, reason: 'topOut' }
    expect(await a.next('result')).toEqual(expected)
    expect(await b.next('result')).toEqual(expected)
    b.send({ type: 'topOut', t: 501 })
    expect((await b.next('error')).code).toBe('bad-phase')
    expect(a.inbox).toEqual([])
    expect(b.inbox).toEqual([])
  })

  it('P-AC-12 a disconnect during play gives the other a win, then waiting', async () => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    await s.waitPlaying(a, b)
    b.ws.terminate()
    expect(await a.next('result')).toEqual({ type: 'result', winner: 0, reason: 'disconnect' })
    const room = await a.next('room')
    expect(room.phase).toBe('waiting')
    expect(room.players).toEqual([{ ready: false }, null])
  })

  it('a disconnect during the countdown is also a loss', async () => {
    const { s, a, b } = await pair({ countdownMs: 60000 })
    await s.startMatch(a, b)
    a.ws.terminate()
    expect(await b.next('result')).toEqual({ type: 'result', winner: 1, reason: 'disconnect' })
    expect((await b.next('room')).phase).toBe('waiting')
  })

  it('leave during play gives the other a win with reason leave', async () => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    a.send({ type: 'leave' })
    expect(await b.next('result')).toEqual({ type: 'result', winner: 1, reason: 'leave' })
    expect((await b.next('room')).phase).toBe('waiting')
    // The leaver is out of the room and may create a new one.
    a.send({ type: 'create', v: 1 })
    expect((await a.next('room')).phase).toBe('waiting')
  })

  it('leave in the result phase returns the other to waiting', async () => {
    const { s, a, b } = await pair()
    await s.startMatch(a, b)
    a.send({ type: 'topOut', t: 1 })
    await a.next('result')
    await b.next('result')
    b.send({ type: 'leave' })
    const room = await a.next('room')
    expect(room.phase).toBe('waiting')
    expect(room.players).toEqual([{ ready: false }, null])
  })

  it('P-AC-14 messages in the wrong phase get bad-phase and change nothing', async () => {
    const { s, a, b } = await pair()
    a.send({ type: 'inputs', seq: 0, upTo: 10, events: [] })
    expect((await a.next('error')).code).toBe('bad-phase')
    a.send({ type: 'attack', t: 0, lines: 1 })
    expect((await a.next('error')).code).toBe('bad-phase')
    a.send({ type: 'topOut', t: 0 })
    expect((await a.next('error')).code).toBe('bad-phase')
    await s.startMatch(a, b)
    await s.waitPlaying(a, b)
    // waitPlaying's probe already sent a ready in play; it was rejected and nothing started.
    a.send({ type: 'ready', ready: false, handling: { das: 1, arr: 1, sdf: 1 } })
    expect((await a.next('error')).code).toBe('bad-phase')
    a.send({ type: 'create', v: 1 })
    expect((await a.next('error')).code).toBe('already-in-room')
    // The match is intact: inputs still relay.
    a.send({ type: 'inputs', seq: 0, upTo: 10, events: [] })
    expect((await b.next('opponentInputs')).upTo).toBe(10)
    expect(b.inbox).toEqual([])
  })

  it('ready in the waiting phase gets bad-phase', async () => {
    const s = await createHarness()
    h = s
    const a = await s.connect()
    await a.next('welcome')
    a.send({ type: 'create', v: 1 })
    await a.next('room')
    a.send({ type: 'ready', ready: true, handling: { das: 1, arr: 1, sdf: 1 } })
    expect((await a.next('error')).code).toBe('bad-phase')
  })
})
