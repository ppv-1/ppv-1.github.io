// sync.md rules 9.7 and 13.1a against a real room and two real clients. The room's clock is the test's, so a message
// arrives at an exact game time.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { claimedTile, tileIndex } from '../../src/farm/engine/index.ts'
import { MSG, RATE_LIMIT_MESSAGES, buildFarmState } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, act, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'

const h = new Harness()
let now = 0
beforeAll(() => h.start({ now: () => now, recordLog: true }), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

const RIGHT = { type: 'move', run: false, dx: 1, dy: 0 }
const STOP = { type: 'move', run: false, dx: 0, dy: 0 }

/** Player 1 walks right from tile (4,5); the state is that of game time 100 when the walk starts. */
async function walking() {
  const a = await h.create(1)
  const start = now
  const live = () => {
    const room = h.server.inspect(a.roomId)
    if (room === null) throw new Error('room not found')
    return room
  }
  /** Lets the room run to game time `t`, step by step, until both clients have it. */
  const to = async (t: number, ...rooms: FarmRoomClient[]): Promise<void> => {
    for (let next = live().state.time; next < t; ) {
      next = Math.min(next + 50, t)
      now = start + next
      await waitFor(`game time ${next}`, () => live().state.time === next)
    }
    await waitFor('the patch', () => [a, ...rooms].every((r) => r.state.time === t))
  }
  now += 50
  await waitForPlayer(a, 1)
  const b = await h.join(a.roomId, 2)
  now += 50
  await waitForPlayer(b, 2)
  await to(100, b)
  // A message is stamped when it arrives, so let it arrive before the clock moves.
  const send = async (seq: number, action: Record<string, unknown>, tile?: number): Promise<void> => {
    a.send(MSG.act, { seq, action, tile })
    await sleep(60)
  }
  // Player 2 joined on the next tile to the right.
  act(b, 1, { type: 'move', run: false, dx: 0, dy: 1 })
  await sleep(60)
  await to(400, b)
  act(b, 2, STOP)
  await sleep(60)
  await to(1000, b)
  await send(1, RIGHT)
  await send(2, RIGHT)
  const xOf = (room: FarmRoomClient) => room.state.players.get(pkey(1))?.x
  return { a, b, to, send, live, xOf }
}

/** The tile player 1 is on or heads to, in the state its client has. */
function seenTile(room: FarmRoomClient): number {
  const p = buildFarmState(room.state).players[pkey(1)]
  if (p === undefined) throw new Error('no player')
  const at = claimedTile(p)
  return tileIndex(at.x, at.y)
}

describe('a stop that reaches the room after the tile centre (N-AC-37)', () => {
  // The walk starts at 1000 and is on the centre of (6,5) at 1490; the key goes up at 1450.
  it.each([[60, 6500], [150, 6500], [260, 7500]])('sent at 1450, %i ms on the way: both clients end with x %i', async (late, x) => {
    const w = await walking()
    await w.to(1450, w.b)
    const tile = seenTile(w.a)
    expect(tile).toBe(tileIndex(6, 5))
    await w.to(1450 + late, w.b)
    await w.send(3, STOP, tile)
    await w.to(1450 + late + 50, w.b)
    if (x === 6500) expect([w.xOf(w.a), w.xOf(w.b)]).toEqual([x, x]) // at once, in the patch that acknowledges the stop
    await w.to(2300, w.b)
    expect([w.xOf(w.a), w.xOf(w.b)]).toEqual([x, x])
    expect(w.live().backs).toHaveLength(x === 6500 ? 1 : 0)
  }, TEST_TIMEOUT_MS)

  it('a stop the rate limiter refused still stops the player, but takes nothing back', async () => {
    const w = await walking()
    await w.to(1550, w.b)
    for (let seq = 3; seq <= 2 + RATE_LIMIT_MESSAGES; seq++) act(w.a, seq, { type: 'move', run: false, dx: 1, dy: 0 })
    await w.send(3 + RATE_LIMIT_MESSAGES, STOP, tileIndex(6, 5))
    await w.to(2300, w.b)
    expect([w.xOf(w.a), w.live().backs.length]).toEqual([7500, 0])
  }, TEST_TIMEOUT_MS)
})
