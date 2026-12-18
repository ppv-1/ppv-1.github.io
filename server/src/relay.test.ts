import { afterEach, describe, expect, it } from 'vitest'
import { createHarness } from './test-helpers.ts'
import type { Harness } from './test-helpers.ts'

let h: Harness | null = null
async function setup(options = {}): Promise<Harness> {
  h = await createHarness(options)
  return h
}
afterEach(async () => {
  await h?.stop()
  h = null
})

describe('relay connect, create, join, leave', () => {
  it('P-AC-1 sends welcome on connect', async () => {
    const s = await setup()
    const c = await s.connect()
    expect(await c.next('welcome')).toEqual({ type: 'welcome', v: 1 })
  })

  it('P-AC-2 create returns a room in waiting', async () => {
    const s = await setup()
    const c = await s.connect()
    await c.next('welcome')
    c.send({ type: 'create', v: 1 })
    const room = await c.next('room')
    expect(room.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect(room.you).toBe(0)
    expect(room.phase).toBe('waiting')
    expect(room.players).toEqual([{ ready: false }, null])
    expect(s.relay.roomCount()).toBe(1)
  })

  it('P-AC-3 join with a lower-case code puts both in lobby', async () => {
    const s = await setup()
    const a = await s.connect()
    const b = await s.connect()
    await a.next('welcome')
    await b.next('welcome')
    a.send({ type: 'create', v: 1 })
    const created = await a.next('room')
    b.send({ type: 'join', v: 1, code: created.code.toLowerCase() })
    const ra = await a.next('room')
    const rb = await b.next('room')
    expect(ra.phase).toBe('lobby')
    expect(rb.phase).toBe('lobby')
    expect(ra.you).toBe(0)
    expect(rb.you).toBe(1)
    expect(ra.players).toEqual([{ ready: false }, { ready: false }])
    expect(rb.code).toBe(created.code)
  })

  it('P-AC-4 unknown code gets no-room, a third client gets room-full', async () => {
    const s = await setup()
    const a = await s.connect()
    const b = await s.connect()
    const c = await s.connect()
    await Promise.all([a.next('welcome'), b.next('welcome'), c.next('welcome')])
    c.send({ type: 'join', v: 1, code: 'ZZZZZZ' })
    expect((await c.next('error')).code).toBe('no-room')
    const code = await s.lobby(a, b)
    c.send({ type: 'join', v: 1, code })
    expect((await c.next('error')).code).toBe('room-full')
  })

  it('P-AC-5 create with v 2 gets bad-version and closes 4001', async () => {
    const s = await setup()
    const c = await s.connect()
    await c.next('welcome')
    c.send({ type: 'create', v: 2 })
    expect((await c.next('error')).code).toBe('bad-version')
    expect(await c.closed).toBe(4001)
  })

  it('P-AC-13 leave in lobby gives the other waiting; the last leave deletes the room', async () => {
    const s = await setup()
    const a = await s.connect()
    const b = await s.connect()
    await Promise.all([a.next('welcome'), b.next('welcome')])
    await s.lobby(a, b)
    expect(s.relay.roomCount()).toBe(1)
    b.send({ type: 'leave' })
    const room = await a.next('room')
    expect(room.phase).toBe('waiting')
    expect(room.players).toEqual([{ ready: false }, null])
    a.send({ type: 'leave' })
    // Same socket, so this reply proves the first leave was processed.
    a.send({ type: 'leave' })
    expect((await a.next('error')).code).toBe('bad-phase')
    expect(s.relay.roomCount()).toBe(0)
  })

  it('a waiting room is reusable by a newcomer in the free seat', async () => {
    const s = await setup()
    const a = await s.connect()
    const b = await s.connect()
    const c = await s.connect()
    await Promise.all([a.next('welcome'), b.next('welcome'), c.next('welcome')])
    const code = await s.lobby(a, b)
    a.send({ type: 'leave' })
    expect((await b.next('room')).phase).toBe('waiting')
    c.send({ type: 'join', v: 1, code })
    const joined = await c.next('room')
    expect(joined.you).toBe(0)
    expect(joined.players).toEqual([{ ready: false }, { ready: false }])
  })

  it('create while in a room gets already-in-room', async () => {
    const s = await setup()
    const a = await s.connect()
    await a.next('welcome')
    a.send({ type: 'create', v: 1 })
    await a.next('room')
    a.send({ type: 'create', v: 1 })
    expect((await a.next('error')).code).toBe('already-in-room')
  })

  it('P-AC-18 maxRooms 2: a third create gets server-full', async () => {
    const s = await setup({ maxRooms: 2 })
    const cs = [await s.connect(), await s.connect(), await s.connect()]
    for (const c of cs) await c.next('welcome')
    for (const c of cs.slice(0, 2)) {
      c.send({ type: 'create', v: 1 })
      await c.next('room')
    }
    cs[2]?.send({ type: 'create', v: 1 })
    expect((await cs[2]?.next('error'))?.code).toBe('server-full')
    expect(s.relay.roomCount()).toBe(2)
  })
})
