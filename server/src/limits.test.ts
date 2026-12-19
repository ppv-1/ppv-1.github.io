import { afterEach, describe, expect, it } from 'vitest'
import { createHarness } from './test-helpers.ts'
import type { Harness, TestClient } from './test-helpers.ts'

let h: Harness | null = null
let timers: NodeJS.Timeout[] = []
afterEach(async () => {
  for (const t of timers) clearInterval(t)
  timers = []
  await h?.stop()
  h = null
})

async function setup(options = {}): Promise<Harness> {
  h = await createHarness(options)
  return h
}

async function connected(s: Harness, clientOptions = {}): Promise<TestClient> {
  const c = await s.connect(clientOptions)
  await c.next('welcome')
  return c
}

describe('invalid frames, size, rate', () => {
  it('P-AC-15 bad frames get bad-message; the 5th closes with 4002', async () => {
    const s = await setup()
    const c = await connected(s)
    const bad = ['not json', '[1,2]', '{"type":"dance"}', '{"type":"join","v":1,"code":"abc"}']
    for (const text of bad) {
      c.sendRaw(text)
      expect((await c.next('error')).code).toBe('bad-message')
    }
    c.ws.send(Buffer.from([1, 2, 3]))
    expect((await c.next('error')).code).toBe('bad-message')
    expect(await c.closed).toBe(4002)
  })

  it('valid frames do not count toward the invalid limit', async () => {
    const s = await setup()
    const c = await connected(s)
    for (let i = 0; i < 4; i++) {
      c.sendRaw('nope')
      await c.next('error')
    }
    for (let i = 0; i < 6; i++) {
      c.send({ type: 'leave' })
      expect((await c.next('error')).code).toBe('bad-phase')
    }
    expect(c.ws.readyState).toBe(1)
  })

  it('P-AC-16 a frame over 16384 bytes closes with 1009', async () => {
    const s = await setup()
    const c = await connected(s)
    c.sendRaw(JSON.stringify({ type: 'leave', pad: 'x'.repeat(16400) }))
    expect(await c.closed).toBe(1009)
  })

  it('a frame of exactly 16384 bytes is accepted', async () => {
    const s = await setup()
    const c = await connected(s)
    const base = JSON.stringify({ type: 'leave', pad: '' })
    c.sendRaw(JSON.stringify({ type: 'leave', pad: 'x'.repeat(16384 - base.length) }))
    expect((await c.next('error')).code).toBe('bad-phase')
  })

  it('P-AC-29 a client that stops reading is terminated once its send buffer passes the limit', async () => {
    // A high rate limit only makes the flood fast; the buffer limit itself is the real one.
    const s = await setup({ rateLimit: 1_000_000 })
    const a = await connected(s)
    const b = await connected(s)
    await s.lobby(a, b)
    await s.startMatch(a, b)
    b.ws.pause()
    const batchEvents = 256
    let seq = 0
    let result: unknown = null
    const started = Date.now()
    while (result === null && Date.now() - started < 4000) {
      for (let k = 0; k < 20; k++) {
        const events = Array.from({ length: batchEvents }, (_, i) => ({ type: 'press', t: seq * batchEvents + i, action: 'moveLeft' }))
        a.send({ type: 'inputs', seq, upTo: (seq + 1) * batchEvents, events })
        seq += 1
      }
      await new Promise<void>((resolve) => { setImmediate(resolve) })
      result = a.inbox.find((m) => m.type === 'result') ?? null
    }
    expect(result).toEqual({ type: 'result', winner: 0, reason: 'disconnect' })
    expect(a.ws.readyState).toBe(1)
  })

  it('P-AC-17 the 61st frame within 1000 ms gets rate-limit and closes 4008', async () => {
    const s = await setup()
    const c = await connected(s)
    for (let i = 0; i < 61; i++) c.send({ type: 'leave' })
    for (let i = 0; i < 60; i++) expect((await c.next('error')).code).toBe('bad-phase')
    expect((await c.next('error')).code).toBe('rate-limit')
    expect(await c.closed).toBe(4008)
  })
})

describe('stall, idle, heartbeat', () => {
  it('P-AC-19 a player who sends no inputs for stallMs loses with reason stall', async () => {
    const s = await setup({ stallMs: 200 })
    const a = await connected(s)
    const b = await connected(s)
    await s.lobby(a, b)
    await s.startMatch(a, b)
    await s.waitPlaying(a, b)
    // b keeps its stream alive; a is silent.
    let seq = 0
    timers.push(setInterval(() => {
      if (b.ws.readyState === 1) b.send({ type: 'inputs', seq, upTo: seq * 10 + 10, events: [] })
      seq += 1
    }, 20))
    const expected = { type: 'result', winner: 1, reason: 'stall' }
    expect(await a.until('result')).toEqual(expected)
    expect(await b.until('result')).toEqual(expected)
  })

  it('a stream that keeps sending does not stall', async () => {
    const s = await setup({ stallMs: 150 })
    const a = await connected(s)
    const b = await connected(s)
    await s.lobby(a, b)
    await s.startMatch(a, b)
    await s.waitPlaying(a, b)
    let seq = 0
    let sent = 0
    const done = new Promise<void>((resolve) => {
      timers.push(setInterval(() => {
        a.send({ type: 'inputs', seq, upTo: seq + 1, events: [] })
        b.send({ type: 'inputs', seq, upTo: seq + 1, events: [] })
        seq += 1
        sent += 1
        if (sent === 20) resolve()
      }, 20))
    })
    await done
    expect(a.inbox.filter((m) => m.type === 'result')).toEqual([])
    expect(b.inbox.filter((m) => m.type === 'result')).toEqual([])
  })

  it('P-AC-20 a lobby room idle past roomIdleMs closes both sockets with 4010', async () => {
    const s = await setup({ roomIdleMs: 150 })
    const a = await connected(s)
    const b = await connected(s)
    await s.lobby(a, b)
    expect(await a.closed).toBe(4010)
    expect(await b.closed).toBe(4010)
    expect(s.relay.roomCount()).toBe(0)
  })

  it('P-AC-20 a connection without a room closes with 4010', async () => {
    const s = await setup({ noRoomIdleMs: 100 })
    const c = await connected(s)
    expect(await c.closed).toBe(4010)
  })

  it('a connection that joined a room is not closed by the no-room timer', async () => {
    const s = await setup({ noRoomIdleMs: 100 })
    const c = await connected(s)
    c.send({ type: 'create', v: 1 })
    await c.next('room')
    // The room itself is the thing that must outlive noRoomIdleMs; a short wait on its own socket.
    const outcome = await Promise.race([
      c.closed.then(() => 'closed'),
      new Promise<string>((resolve) => { setTimeout(() => { resolve('open') }, 400) }),
    ])
    expect(outcome).toBe('open')
  })

  it('P-AC-21 a client that stops answering pings is terminated and counts as a disconnect', async () => {
    const s = await setup({ heartbeatMs: 50 })
    const a = await connected(s, { autoPong: false })
    const b = await connected(s)
    await s.lobby(a, b)
    const started = Date.now()
    expect(await a.closed).toBe(1006)
    expect(Date.now() - started).toBeLessThan(1500)
    const room = await b.next('room')
    expect(room.phase).toBe('waiting')
    expect(room.you).toBe(1)
    expect(room.players).toEqual([null, { ready: false }])
    expect(b.ws.readyState).toBe(1)
  })
})
