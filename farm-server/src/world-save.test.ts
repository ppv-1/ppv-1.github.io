import { matchMaker } from '@colyseus/core'
import { afterEach, describe, expect, it } from 'vitest'
import { advance, createFarm, toSave } from '../../src/farm/engine/index.ts'
import type { FarmSave, PlayerRecord } from '../../src/farm/engine/index.ts'
import { MAX_WORLD_GUEST_RECORDS, MAX_WORLD_MEMBERS, ROOM_NAME, readSaveText, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { CloudMessage, WorldDoc } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import type { Harness} from './test-helpers.ts';
import { TEST_TIMEOUT_MS, act, joinOptions, pkey, sleep, waitFor, watchEnd } from './test-helpers.ts'
import { accountCreate, accountJoin, collectCloud, createWorld, makeUser, openWorld, startWith } from './world-helpers.ts'
import type { TestUser } from './world-helpers.ts'

let harness: Harness | null = null
afterEach(async () => {
  await harness?.stop()
  harness = null
})

const NEVER = 3_600_000

function recordsOf(text: string | undefined): PlayerRecord[] {
  const read = readSaveText(text ?? '')
  if (read.kind !== 'ok') throw new Error('save text is not readable')
  return read.save.players
}

/** A world of these members whose save already holds a record for each of them. */
function seedWithRecords(backend: MemoryAccounts, id: string, users: TestUser[]): FarmSave {
  const state = createFarm(7)
  // Only four fit at once: each batch plays a little and leaves, so its records wait in `absent`.
  for (let i = 0; i < users.length; i += 4) {
    const batch = users.slice(i, i + 4)
    const at = state.time
    advance(state, batch.map((u) => ({ type: 'join' as const, t: at, playerId: u.playerId, name: u.name, record: null })), at + 10)
    advance(state, batch.map((u) => ({ type: 'leave' as const, t: at + 10, playerId: u.playerId })), at + 20)
  }
  const save = toSave(state)
  const members: WorldDoc['members'] = {}
  for (const u of users) members[u.uid] = { playerId: u.playerId, name: u.name }
  backend.putWorld({
    id,
    kind: 'coop',
    name: 'Seeded',
    ownerUid: users[0]?.uid ?? '',
    memberUids: users.map((u) => u.uid),
    members,
    rev: 2,
    writer: 'old',
    updatedAt: 500,
    save: JSON.stringify(save),
  })
  return save
}

describe('saving a world', () => {
  it('W-AC-8 writes when a member is added, at day end, on the interval and when the room closes', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: NEVER })
    const h = harness
    const room = await createWorld(h, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const cloud = collectCloud(room)
    expect(backend.writes).toHaveLength(0)

    // Join: the new member is in the cloud at once.
    const second = await h.join(room.roomId, 2, accountJoin(b))
    await waitFor('the join write', () => backend.writes.length === 1)
    expect(backend.writes[0]?.memberUids).toEqual([a.uid, b.uid])
    expect(backend.worldOf(id)?.doc.members[b.uid]?.playerId).toBe(b.playerId)
    await waitFor('saved to be reported', () => cloud.at(-1)?.state === 'saved')

    // Day end: both go to bed.
    act(room, 1, { type: 'sleep' })
    act(second, 1, { type: 'sleep' })
    await waitFor('the day-end write', () => backend.writes.length === 2)
    expect(readSaveText(backend.writes[1]?.save ?? '')).toMatchObject({ kind: 'ok', save: { day: 2 } })

    // Close: the last write holds both records and the lease is given back.
    await second.leave(true)
    await room.leave(true)
    await waitFor('the lease to be released', () => backend.worldOf(id)?.live === null)
    expect(backend.writes.length).toBeGreaterThanOrEqual(3)
    expect(recordsOf(backend.worldOf(id)?.doc.save).map((r) => r.id).sort()).toEqual([a.playerId, b.playerId].sort())
    const states = cloud.map((m: CloudMessage) => m.state)
    expect(states).toContain('saving')
  }, TEST_TIMEOUT_MS)

  it('W-AC-8 writes on the interval', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 200 })
    await createWorld(harness, a)
    await waitFor('three interval writes', () => backend.writes.length >= 3)
    const revs = backend.writes.map((w) => w.expectedRev)
    expect(revs).toEqual([...revs].sort((x, y) => x - y))
    expect(new Set(revs).size).toBe(revs.length)
  }, TEST_TIMEOUT_MS)

  it('W-AC-8 writes and releases on shutdown, also for a room nobody joined', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: NEVER })
    const h = harness
    await createWorld(h, a)
    // A room whose creator never took its seat.
    await matchMaker.create(ROOM_NAME, accountCreate(b, { create: 'Empty' }))
    const idA = worldSlotIds(a.uid)[0] ?? ''
    const idB = worldSlotIds(b.uid)[0] ?? ''
    expect(backend.worldOf(idB)?.live).not.toBeNull()
    await h.server.close()
    expect(backend.worldOf(idA)?.live).toBeNull()
    expect(backend.worldOf(idB)?.live).toBeNull()
    expect(backend.writes.map((w) => w.worldId).sort()).toEqual([idA, idB].sort())
    harness = null
  }, TEST_TIMEOUT_MS)

  it('W-AC-8 opens again after a server restart, for the non-owner, with both inventories intact', async () => {
    const first = new MemoryAccounts()
    const a = await makeUser(first, 1)
    const b = await makeUser(first, 2)
    harness = await startWith(first, { worldSaveIntervalMs: NEVER })
    let h = harness
    const room = await createWorld(h, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const second = await h.join(room.roomId, 2, accountJoin(b))
    await waitFor('both players', () => Object.keys(h.server.inspect(room.roomId)?.state.players ?? {}).length === 2)
    act(room, 1, { type: 'moveItem', from: 0, to: 15 })
    act(second, 1, { type: 'moveItem', from: 1, to: 16 })
    const code = room.roomId
    const bag = (key: string): unknown => h.server.inspect(code)?.state.players[key]?.inventory
    await waitFor('the moves', () => bag(a.playerId) !== undefined && JSON.stringify(bag(a.playerId)) !== JSON.stringify(bag(b.playerId)))
    await sleep(150)
    const wanted = { a: structuredClone(bag(a.playerId)), b: structuredClone(bag(b.playerId)) }
    await h.stop()

    // A new process over the same provider data.
    const restarted = new MemoryAccounts({ data: first.data })
    harness = await startWith(restarted, { worldSaveIntervalMs: NEVER })
    h = harness
    const reopened = await openWorld(h, b, id)
    await waitFor('the opener in the farm', () => h.server.inspect(reopened.roomId)?.state.players[b.playerId] !== undefined)
    expect(h.server.inspect(reopened.roomId)?.state.players[b.playerId]?.inventory).toEqual(wanted.b)
    // The owner is away: the record waits in the farm until it joins.
    const rejoined = await h.join(reopened.roomId, 1, accountJoin(a))
    await waitFor('the owner back', () => h.server.inspect(reopened.roomId)?.state.players[a.playerId] !== undefined)
    expect(h.server.inspect(reopened.roomId)?.state.players[a.playerId]?.inventory).toEqual(wanted.a)
    expect(rejoined.roomId).toBe(reopened.roomId)
  }, TEST_TIMEOUT_MS)

  it('W-AC-9 ends the room with worldLost when the revision or the lease is not ours, and writes nothing more', async () => {
    for (const tamper of ['rev', 'lease'] as const) {
      const backend = new MemoryAccounts()
      const a = await makeUser(backend, 1)
      harness = await startWith(backend, { worldSaveIntervalMs: 200 })
      const room = await createWorld(harness, a)
      const ended = watchEnd(room)
      const id = worldSlotIds(a.uid)[0] ?? ''
      await waitFor('a first write', () => backend.writes.length >= 1)
      const stored = backend.worldOf(id)
      if (stored === undefined) throw new Error('world missing')
      if (tamper === 'rev') backend.putWorld({ ...stored.doc, rev: stored.doc.rev + 5, writer: 'someone-else' }, stored.live)
      else backend.putWorld(stored.doc, { holder: 'someone-else', until: Date.now() + 90_000 })
      await waitFor(`worldLost after a ${tamper} change`, () => ended.reason() === 'worldLost')
      const count = backend.writes.length
      await sleep(500)
      expect(backend.writes).toHaveLength(count)
      expect(harness.server.inspect(room.roomId)).toBeNull()
      // The foreign lease is not ours to give back.
      if (tamper === 'lease') expect(backend.worldOf(id)?.live?.holder).toBe('someone-else')
      await harness.stop()
      harness = null
    }
  }, TEST_TIMEOUT_MS)

  it('W-AC-9 retries a failed write and keeps what was newer', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: NEVER, worldSaveRetryMs: 150 })
    const h = harness
    const room = await createWorld(h, a)
    const cloud = collectCloud(room)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const restore = backend.failOnly('saveWorld')
    await h.join(room.roomId, 2, accountJoin(b))
    await waitFor('the failed state', () => cloud.some((m) => m.state === 'failed'))
    expect(backend.writes).toHaveLength(0)
    expect(backend.worldOf(id)?.doc.memberUids).toEqual([a.uid])
    restore()
    await waitFor('the retry', () => backend.worldOf(id)?.doc.memberUids.length === 2)
    await waitFor('saved again', () => cloud.at(-1)?.state === 'saved')
  }, TEST_TIMEOUT_MS)

  it('W-AC-9 does not mix up a join during a write', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const c = await makeUser(backend, 3)
    harness = await startWith(backend, { worldSaveIntervalMs: NEVER })
    const h = harness
    const room = await createWorld(h, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const release = backend.hold('saveWorld')
    await h.join(room.roomId, 2, accountJoin(b))
    await waitFor('the first write to start', () => backend.calls.includes('saveWorld'))
    await h.join(room.roomId, 3, accountJoin(c))
    release()
    await waitFor('both members in the cloud', () => backend.worldOf(id)?.doc.memberUids.length === 3)
    expect(backend.worldOf(id)?.doc.memberUids).toEqual([a.uid, b.uid, c.uid])
  }, TEST_TIMEOUT_MS)

  it('W-AC-11 keeps the record of every member, with 12 members and 6 players without an account', async () => {
    const backend = new MemoryAccounts()
    const users: TestUser[] = []
    for (let i = 1; i <= MAX_WORLD_MEMBERS; i++) users.push(await makeUser(backend, i))
    const first = users[0]
    if (first === undefined) throw new Error('no users')
    const id = worldSlotIds(first.uid)[0] ?? ''
    const save = seedWithRecords(backend, id, users)
    expect(save.players).toHaveLength(MAX_WORLD_MEMBERS)
    harness = await startWith(backend, { worldSaveIntervalMs: NEVER })
    const h = harness
    const room = await openWorld(h, first, id)
    for (let g = 1; g <= 6; g++) {
      const guest = await h.join(room.roomId, 100 + g, joinOptions(100 + g))
      await waitFor(`guest ${g} in`, () => h.server.inspect(room.roomId)?.state.players[pkey(100 + g)] !== undefined)
      await guest.leave(true)
      await waitFor(`guest ${g} out`, () => h.server.inspect(room.roomId)?.state.absent[pkey(100 + g)] !== undefined)
    }
    await room.leave(true)
    await waitFor('the lease to be released', () => backend.worldOf(id)?.live === null)
    const ids = recordsOf(backend.worldOf(id)?.doc.save).map((r) => r.id)
    for (const u of users) expect(ids).toContain(u.playerId)
    expect(ids.filter((k) => k.startsWith('0000'))).toHaveLength(MAX_WORLD_GUEST_RECORDS)
    expect(ids).toHaveLength(MAX_WORLD_MEMBERS + MAX_WORLD_GUEST_RECORDS)
  }, TEST_TIMEOUT_MS)
})
