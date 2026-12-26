import { matchMaker } from '@colyseus/core'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { fromSave, toSave } from '../../src/farm/engine/index.ts'
import { MAX_SAVE_CHARS, MSG } from '../../src/farm/protocol/index.ts'
import { SAVE_REQUEST_COOLDOWN_MS } from './room.ts'
import {
  Harness,
  TEST_TIMEOUT_MS,
  act,
  collectSnapshots,
  dropSocket,
  failure,
  joinOptions,
  pkey,
  sleep,
  waitFor,
  waitForPlayer,
  watchEnd,
} from './test-helpers.ts'

const h = new Harness()
beforeAll(() => h.start({ snapshotIntervalMs: 700, reconnectWindowS: 1 }), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

describe('snapshots (N-AC-18)', () => {
  it('sends the host a dayEnd snapshot with day 2 that survives fromSave and toSave', async () => {
    const host = await h.create(1)
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(host, 2)
    await waitForPlayer(guest, 1)
    const hostSnaps = collectSnapshots(host)
    const guestSnaps = collectSnapshots(guest)
    act(host, 1, { type: 'sleep' })
    act(guest, 1, { type: 'sleep' })
    await waitFor('dayEnd snapshot', () => hostSnaps.some((s) => s.reason === 'dayEnd'))
    const snap = hostSnaps.find((s) => s.reason === 'dayEnd')
    expect(snap?.save.day).toBe(2)
    const restored = fromSave(snap?.save)
    expect(restored).not.toBeNull()
    if (restored === null) return
    expect(toSave(restored)).toEqual(snap?.save)
    expect(guestSnaps).toHaveLength(0)
  }, TEST_TIMEOUT_MS)

  it('sends interval snapshots and answers requestSave with reason request', async () => {
    const host = await h.create(1)
    await waitForPlayer(host, 1)
    const snaps = collectSnapshots(host)
    await waitFor('an interval snapshot', () => snaps.some((s) => s.reason === 'interval'))
    host.send(MSG.requestSave, {})
    await waitFor('a request snapshot', () => snaps.some((s) => s.reason === 'request'))
    expect(fromSave(snaps.find((s) => s.reason === 'request')?.save)).not.toBeNull()
  }, TEST_TIMEOUT_MS)

  it('serves one requestSave per cooldown, however many arrive', async () => {
    const host = await h.create(1)
    await waitForPlayer(host, 1)
    const snaps = collectSnapshots(host)
    const served = () => snaps.filter((s) => s.reason === 'request').length
    for (let i = 0; i < 10; i++) host.send(MSG.requestSave, {})
    await sleep(400)
    expect(served()).toBe(1)
    await sleep(SAVE_REQUEST_COOLDOWN_MS)
    host.send(MSG.requestSave, {})
    await waitFor('the second request snapshot', () => served() === 2)
  }, TEST_TIMEOUT_MS)

  it('queues no snapshot for a host that has a whole save still unsent', async () => {
    const host = await h.create(1)
    await waitForPlayer(host, 1)
    const snaps = collectSnapshots(host)
    const socket = matchMaker.getLocalRoomById(host.roomId)?.clients.getById(host.sessionId)?.ref
    if (socket === undefined) throw new Error('no server socket')
    Object.defineProperty(socket, 'bufferedAmount', { configurable: true, get: () => MAX_SAVE_CHARS + 1 })
    host.send(MSG.requestSave, {})
    await sleep(900) // past one snapshot interval as well
    expect(snaps).toHaveLength(0)
    delete (socket as { bufferedAmount?: number }).bufferedAmount
    await waitFor('the interval snapshot, once the socket drained', () => snaps.length > 0)
  }, TEST_TIMEOUT_MS)

  it('keeps a departed guest record in later snapshots', async () => {
    const host = await h.create(1)
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(host, 2)
    const snaps = collectSnapshots(host)
    await guest.leave()
    await waitFor('guest gone', () => !host.state.players.has(pkey(2)))
    host.send(MSG.requestSave, {})
    await waitFor('a request snapshot', () => snaps.some((s) => s.reason === 'request'))
    const ids = snaps.find((s) => s.reason === 'request')?.save.players.map((p) => p.id)
    expect(ids).toEqual([pkey(1), pkey(2)])
  }, TEST_TIMEOUT_MS)
})

describe('host leaving (N-AC-21)', () => {
  async function codeGone(code: string): Promise<string> {
    let last = ''
    await waitFor('the code to be gone', () => {
      void failure(h.client.joinById(code, joinOptions(9))).then(
        (f) => {
          last = `${f.code} ${f.message}`
        },
        () => {
          last = 'joined'
        },
      )
      return last.includes('not found')
    })
    return last
  }

  it('ends the room for the guest when the host leaves on purpose', async () => {
    const host = await h.create(1)
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(guest, 1)
    const end = watchEnd(guest)
    await host.leave()
    await waitFor('ended message', () => end.reason() !== null)
    expect(end.reason()).toBe('hostLeft')
    await waitFor('guest socket closed', () => end.closed())
    expect(await codeGone(host.roomId)).toContain('522')
  }, TEST_TIMEOUT_MS)

  it('ends the room when the host connection is lost and the window expires', async () => {
    const host = await h.create(1)
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(guest, 1)
    const end = watchEnd(guest)
    dropSocket(host)
    await waitFor('host marked disconnected', () => guest.state.players.get(pkey(1))?.connected === false)
    expect(end.reason()).toBeNull()
    await waitFor('ended message', () => end.reason() !== null)
    expect(end.reason()).toBe('hostLeft')
    await waitFor('guest socket closed', () => end.closed())
    expect(await codeGone(host.roomId)).toContain('not found')
  }, TEST_TIMEOUT_MS)
})
