import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { RATE_LIMIT_MESSAGES } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, act, collectEvents, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'

const h = new Harness()
beforeAll(() => h.start(), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

function me(room: FarmRoomClient): NonNullable<ReturnType<typeof room.state.players.get>> {
  const p = room.state.players.get(pkey(1))
  if (p === undefined) throw new Error('no player')
  return p
}

/** Sends seq 1..RATE_LIMIT_MESSAGES: the first is `first`, the rest are harmless acts that fill the window. */
function fillWindow(room: FarmRoomClient, first: Record<string, unknown>): number {
  act(room, 1, first)
  for (let seq = 2; seq <= RATE_LIMIT_MESSAGES; seq++) act(room, seq, { type: 'selectSlot', slot: 1 })
  return RATE_LIMIT_MESSAGES
}

describe('the last move wins under the rate limit (N-AC-33)', () => {
  it('still stops the player when the stop is refused', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    const last = fillWindow(room, { type: 'move', run: false, dx: 0, dy: 1 })
    act(room, last + 1, { type: 'move', run: false, dx: 0, dy: 0 }) // refused
    await waitFor('ack of the refused stop', () => me(room).lastSeq === last + 1)
    await waitFor('the stop to apply', () => me(room).moveY === 0)
    await sleep(400) // the step in progress finishes
    const y = me(room).y
    await sleep(400)
    expect(me(room).moveX).toBe(0)
    expect(me(room).y).toBe(y)
  }, TEST_TIMEOUT_MS)

  it('keeps run on a refused move', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    const last = fillWindow(room, { type: 'move', run: false, dx: 0, dy: 1 })
    act(room, last + 1, { type: 'move', run: true, dx: 0, dy: 1 }) // refused
    await waitFor('the run to reach the synced state', () => me(room).run)
    expect(me(room).moveY).toBe(1)
  }, TEST_TIMEOUT_MS)

  it('keeps an accepted newer move over a refused older one', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    // The 30 sends fill the window; the 31st is refused. A later window then accepts a newer move.
    const last = fillWindow(room, { type: 'move', run: false, dx: 0, dy: 1 })
    act(room, last + 1, { type: 'move', run: false, dx: 0, dy: 0 }) // refused, deferred
    await waitFor('ack of the refused move', () => me(room).lastSeq === last + 1)
    await sleep(1100) // a new rate window
    act(room, last + 2, { type: 'move', run: false, dx: 0, dy: 1 }) // accepted, newer
    await waitFor('ack of the accepted move', () => me(room).lastSeq === last + 2)
    expect(me(room).moveX).toBe(0)
    expect(me(room).moveY).toBe(1)
  }, TEST_TIMEOUT_MS)

  it('changes nothing for a refused act that is not a move', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    const last = fillWindow(room, { type: 'move', run: false, dx: 0, dy: 1 })
    act(room, last + 1, { type: 'selectSlot', slot: 5 }) // refused
    await waitFor('ack of the refused act', () => me(room).lastSeq === last + 1)
    expect(me(room).selectedSlot).toBe(1)
    expect(me(room).moveY).toBe(1)
  }, TEST_TIMEOUT_MS)

  it('counts tend like any act: one in the window reaches the engine, one past it does not', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    const events = collectEvents(room)
    const tends = (): number => events.filter((e) => e.type === 'rejected' && e.intent === 'tend').length
    const last = fillWindow(room, { type: 'tend', tx: 4, ty: 6 })
    act(room, last + 1, { type: 'tend', tx: 4, ty: 6 }) // refused
    await waitFor('the engine to answer the first', () => tends() > 0)
    await waitFor('ack of the refused act', () => me(room).lastSeq === last + 1)
    await sleep(200)
    expect(tends()).toBe(1)
  }, TEST_TIMEOUT_MS)
})
