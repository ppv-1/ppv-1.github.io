// almanac.md rules 6.4 and 7 against a real room: live tallies stay secret until the morning, pings reach everyone.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { PING_COOLDOWN_MS, MAP_H, MAP_W, zeroTally } from '../../src/farm/engine/index.ts'
import type { GameEvent } from '../../src/farm/engine/index.ts'
import { MSG } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, act, collectEvents, collectSnapshots, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'

const h = new Harness()
beforeAll(() => h.start(), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

/** Field names of the tally numbers and their two holders. `watered` and `tended` are left out: a plot and a pen have fields of those names. */
const TALLY_KEYS = ['earned', 'tilled', 'planted', 'harvested', 'collected', 'fished', 'made', 'casts', 'today', 'thisSeason', 'thisYear', 'tallies']

describe('live tallies are secret (rule 6.4)', () => {
  it('reach no client in the state, the events or a snapshot before the morning, then arrive in dayEnded', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    await waitForPlayer(b, 1)
    const aEvents = collectEvents(a)
    const bEvents = collectEvents(b)
    const snaps = collectSnapshots(a)

    act(a, 1, { type: 'useItem', tx: 4, ty: 6 }) // the hoe: one tile tilled
    await waitFor('B saw the tile tilled', () => bEvents.some((e) => e.type === 'tilled'))
    const live = h.server.inspect(a.roomId)
    expect(live?.state.players[pkey(1)]?.today.tilled).toBe(1) // the server does count

    for (const room of [a, b]) {
      const json = JSON.stringify(room.state.toJSON())
      for (const key of TALLY_KEYS) expect(json, `state of a client holds "${key}"`).not.toContain(`"${key}"`)
    }
    for (const events of [aEvents, bEvents]) expect(JSON.stringify(events)).not.toContain('allies')

    a.send(MSG.requestSave, {})
    await waitFor('a snapshot', () => snaps.length > 0)
    for (const snap of snaps) {
      for (const record of snap.save.players) {
        expect(record.today).toEqual(zeroTally())
        expect(record.thisSeason).toEqual(record.today)
        expect(record.thisYear).toEqual(record.today)
      }
    }

    act(b, 1, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 2, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 3, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('B on (5,5)', () => b.state.players.get(pkey(2))?.x === 5500)
    act(a, 2, { type: 'sleep' })
    act(b, 4, { type: 'sleep' })
    await waitFor('day 2', () => a.state.day === 2 && b.state.day === 2)
    for (const events of [aEvents, bEvents]) {
      await waitFor('dayEnded', () => events.some((e) => e.type === 'dayEnded'))
      const ended = events.find((e): e is Extract<GameEvent, { type: 'dayEnded' }> => e.type === 'dayEnded')
      expect(ended?.tallies.map((r) => [r.playerId, r.tilled])).toEqual([
        [pkey(1), 1],
        [pkey(2), 0],
      ])
      expect(ended?.seasonTallies).toBeNull()
    }
    expect(h.server.inspect(a.roomId)?.state.players[pkey(1)]?.today.tilled).toBe(0)
  }, TEST_TIMEOUT_MS)
})

describe('pings (rule 7.1 and 7.2)', () => {
  it('reach every player with the sender, and the server drops one inside the cooldown', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    await waitForPlayer(b, 1)
    const aEvents = collectEvents(a)
    const bEvents = collectEvents(b)
    const pings = (events: GameEvent[]): GameEvent[] => events.filter((e) => e.type === 'pinged')

    act(a, 1, { type: 'ping', kind: 'look', tx: MAP_W - 1, ty: MAP_H - 1 })
    act(a, 2, { type: 'ping', kind: 'cheer', tx: 0, ty: 0 }) // too soon
    await waitFor('B got a ping', () => pings(bEvents).length > 0)
    await waitFor('both pings acked', () => a.state.players.get(pkey(1))?.lastSeq === 2)
    const expected = { type: 'pinged', playerId: pkey(1), kind: 'look', tx: MAP_W - 1, ty: MAP_H - 1 }
    expect(pings(bEvents)).toMatchObject([expected])
    expect(pings(aEvents)).toMatchObject([expected])

    await sleep(PING_COOLDOWN_MS)
    act(a, 3, { type: 'ping', kind: 'cheer', tx: 1, ty: 1 })
    await waitFor('the next ping', () => pings(bEvents).length === 2)
    expect(pings(bEvents)[1]).toMatchObject({ kind: 'cheer', tx: 1, ty: 1 })
  }, TEST_TIMEOUT_MS)

  it('drops a ping with a bad kind or a tile off the map, and one from a sleeping player is rejected for that player only', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(b, 1)
    const aEvents = collectEvents(a)
    const bEvents = collectEvents(b)
    act(a, 1, { type: 'ping', kind: 'shout', tx: 1, ty: 1 })
    act(a, 2, { type: 'ping', kind: 'look', tx: MAP_W, ty: 1 })
    act(a, 3, { type: 'sleep' })
    await waitFor('A is asleep', () => a.state.players.get(pkey(1))?.asleep === true)
    act(a, 4, { type: 'ping', kind: 'look', tx: 1, ty: 1 })
    await waitFor('A rejected', () => aEvents.some((e) => e.type === 'rejected' && e.intent === 'ping'))
    expect(aEvents.some((e) => e.type === 'pinged')).toBe(false)
    expect(bEvents.some((e) => e.type === 'pinged' || e.type === 'rejected')).toBe(false)
  }, TEST_TIMEOUT_MS)
})
