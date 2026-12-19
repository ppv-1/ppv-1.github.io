import { matchMaker } from '@colyseus/core'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { GameEvent } from '../../src/farm/engine/index.ts'
import { FarmRoomState, encodeItem } from '../../src/farm/protocol/index.ts'
import {
  Harness,
  TEST_TIMEOUT_MS,
  act,
  collectEvents,
  dropSocket,
  failure,
  joinOptions,
  pkey,
  sleep,
  waitFor,
  waitForPlayer,
} from './test-helpers.ts'

const CODE_FULL = 4106

describe('reconnect inside the window (N-AC-19)', () => {
  const h = new Harness()
  beforeAll(() => h.start({ reconnectWindowS: 15 }), TEST_TIMEOUT_MS)
  afterEach(() => h.leaveAll())
  afterAll(() => h.stop(), TEST_TIMEOUT_MS)

  it('keeps the session and the engine player, stops the player while away, and keeps seq counters', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    const aEvents = collectEvents(a)
    const sessionId = b.sessionId
    const token = b.reconnectionToken

    act(b, 1, { type: 'selectSlot', slot: 4 })
    act(b, 2, { type: 'move', run: false, dx: 0, dy: 1 })
    await waitFor('B moving on A', () => a.state.players.get(pkey(2))?.moveY === 1)

    dropSocket(b)
    await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)
    await waitFor('B stopped on A', () => a.state.players.get(pkey(2))?.moveY === 0)
    expect(a.state.players.has(pkey(2))).toBe(true)

    const b2 = h.track(await h.client.reconnect(token, FarmRoomState))
    expect(b2.sessionId).toBe(sessionId)
    await waitFor('B connected again on A', () => a.state.players.get(pkey(2))?.connected === true)
    await waitFor('B state on the new socket', () => b2.state?.players?.get(pkey(2))?.selectedSlot === 4)

    // The counters survive: an old seq is ignored, the next one is accepted.
    act(b2, 2, { type: 'selectSlot', slot: 6 })
    act(b2, 3, { type: 'selectSlot', slot: 5 })
    await waitFor('ack 3', () => a.state.players.get(pkey(2))?.lastSeq === 3)
    expect(a.state.players.get(pkey(2))?.selectedSlot).toBe(5)
    expect(aEvents.some((e) => e.type === 'playerLeft')).toBe(false)
  }, TEST_TIMEOUT_MS)

  it('lets a new connection with the same key take over a dropped seat without a leave', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    const aEvents = collectEvents(a)
    act(b, 1, { type: 'moveItem', from: 2, to: 12 })
    await waitFor('B inventory moved', () => a.state.players.get(pkey(2))?.invItem[12] === encodeItem('dewbulbSeed'))
    dropSocket(b)
    await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)

    const b2 = await h.join(a.roomId, 2)
    await waitFor('B connected again on A', () => a.state.players.get(pkey(2))?.connected === true)
    expect(b2.sessionId).not.toBe(b.sessionId)
    expect(a.state.players.get(pkey(2))?.lastSeq).toBe(0)
    expect(a.state.players.get(pkey(2))?.invItem[12]).toBe(encodeItem('dewbulbSeed'))
    act(b2, 1, { type: 'selectSlot', slot: 3 })
    await waitFor('takeover seq 1 acked', () => a.state.players.get(pkey(2))?.lastSeq === 1)
    expect(a.state.players.size).toBe(2)
    expect(aEvents.some((e) => e.type === 'playerLeft' || e.type === 'playerJoined')).toBe(false)
  }, TEST_TIMEOUT_MS)

  it('closes the old client with 4103 when it reconnects after a takeover (N-AC-31)', async () => {
    const a = await h.create(1)
    const old = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    const token = old.reconnectionToken
    dropSocket(old)
    await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)
    const taker = await h.join(a.roomId, 2)
    await waitFor('B connected again on A', () => a.state.players.get(pkey(2))?.connected === true)

    let closeCode = -1
    const ghost = h.track(await h.client.reconnect(token, FarmRoomState))
    ghost.onLeave((c) => {
      closeCode = c
    })
    await waitFor('the old client is closed', () => closeCode !== -1)
    expect(closeCode).toBe(4103)
    // Hosts A and the taker only: the ghost holds no seat.
    expect(matchMaker.getLocalRoomById(a.roomId)?.clients.length).toBe(2)

    act(taker, 1, { type: 'selectSlot', slot: 5 })
    await waitFor('taker action applied', () => a.state.players.get(pkey(2))?.selectedSlot === 5)

    // The seat count is right: A, B plus two more fit, a fifth is refused.
    await h.join(a.roomId, 3)
    await h.join(a.roomId, 4)
    expect((await failure(h.client.joinById(a.roomId, joinOptions(5)))).code).toBe(CODE_FULL)
  }, TEST_TIMEOUT_MS)

  it('lets a 4th player in while a taken-over seat is still reserved (N-AC-14)', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await h.join(a.roomId, 3)
    await waitFor('three players', () => a.state.players.size === 3)
    dropSocket(b)
    await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)
    await h.join(a.roomId, 2)
    await waitFor('B connected again on A', () => a.state.players.get(pkey(2))?.connected === true)
    await h.join(a.roomId, 4)
    await waitForPlayer(a, 4)
    expect((await failure(h.client.joinById(a.roomId, joinOptions(5)))).code).toBe(CODE_FULL)
  }, TEST_TIMEOUT_MS)

  it('lets a guest reload three times inside the window (N-AC-14)', async () => {
    const a = await h.create(1)
    let b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    for (let i = 0; i < 3; i++) {
      dropSocket(b)
      await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)
      b = await h.join(a.roomId, 2)
      await waitFor('B connected again on A', () => a.state.players.get(pkey(2))?.connected === true)
    }
    expect(a.state.players.size).toBe(2)
  }, TEST_TIMEOUT_MS)

  it('refuses a duplicate of a connected key even after other drops', async () => {
    const a = await h.create(1)
    await waitForPlayer(a, 1)
    expect((await failure(h.client.joinById(a.roomId, joinOptions(1)))).code).toBe(4103)
  }, TEST_TIMEOUT_MS)
})

describe('reconnect outside the window (N-AC-20)', () => {
  const h = new Harness()
  beforeAll(() => h.start({ reconnectWindowS: 1 }), TEST_TIMEOUT_MS)
  afterEach(() => h.leaveAll())
  afterAll(() => h.stop(), TEST_TIMEOUT_MS)

  it('removes the player after the window, keeps its record, and restores it on a later join', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    const aEvents = collectEvents(a)
    act(b, 1, { type: 'moveItem', from: 2, to: 12 })
    await waitFor('B inventory moved', () => a.state.players.get(pkey(2))?.invItem[12] === encodeItem('dewbulbSeed'))

    const token = b.reconnectionToken
    dropSocket(b)
    await waitFor('B gone from A', () => !a.state.players.has(pkey(2)))
    expect(aEvents.some((e) => e.type === 'playerLeft' && e.playerId === pkey(2))).toBe(true)
    const info = h.server.inspect(a.roomId)
    expect(info?.state.absent[pkey(2)]).toBeDefined()
    expect(info?.state.players[pkey(2)]).toBeUndefined()

    // The token is dead too.
    expect((await failure(h.client.reconnect(token, FarmRoomState))).code).toBeGreaterThan(0)

    const b2 = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    await waitFor('restored event', () => aEvents.some(isRestoredJoin))
    expect(a.state.players.get(pkey(2))?.invItem[12]).toBe(encodeItem('dewbulbSeed'))
    await waitForPlayer(b2, 2)
  }, TEST_TIMEOUT_MS)

  it('does not remove a player whose seat was taken over when the old window ends', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    dropSocket(b)
    await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)
    await h.join(a.roomId, 2)
    await sleep(1500)
    expect(a.state.players.get(pkey(2))?.connected).toBe(true)
  }, TEST_TIMEOUT_MS)

  it('lets a dropped player take over in a full room and keeps it after the old window (N-AC-14)', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    for (const n of [3, 4]) await h.join(a.roomId, n)
    await waitFor('four players', () => a.state.players.size === 4)
    dropSocket(b)
    await waitFor('B disconnected on A', () => a.state.players.get(pkey(2))?.connected === false)
    const b2 = await h.join(a.roomId, 2)
    await waitFor('B connected again on A', () => a.state.players.get(pkey(2))?.connected === true)
    await sleep(1500)
    expect(a.state.players.get(pkey(2))?.connected).toBe(true)
    expect(a.state.players.size).toBe(4)
    act(b2, 1, { type: 'selectSlot', slot: 3 })
    await waitFor('taker action applied', () => a.state.players.get(pkey(2))?.selectedSlot === 3)
  }, TEST_TIMEOUT_MS)
})

function isRestoredJoin(e: GameEvent): boolean {
  return e.type === 'playerJoined' && e.playerId === pkey(2) && e.restored
}
