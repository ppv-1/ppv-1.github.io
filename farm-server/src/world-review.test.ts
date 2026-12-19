// Defects found in review of the saved-world server: each test fails without its fix.
import { matchMaker } from '@colyseus/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFarm, toSave } from '../../src/farm/engine/index.ts'
import { DELETE_ACCOUNT_PATH, ERR, FarmRoomState, ROOM_NAME, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { WorldDoc } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import type { OpenResult } from './accounts/types.ts'
import type { FarmRoomClient , Harness} from './test-helpers.ts'
import { TEST_TIMEOUT_MS, dropSocket, failure, sleep, waitFor, watchEnd } from './test-helpers.ts'
import { accountCreate, accountJoin, createWorld, makeUser, openWorld, startWith } from './world-helpers.ts'
import type { TestUser } from './world-helpers.ts'

// Read when Colyseus loads: a room's seat timer is 1 s here, shorter than the slow opens below.
vi.hoisted(() => {
  process.env.COLYSEUS_SEAT_RESERVATION_TIME = '1'
})

let harness: Harness | null = null
afterEach(async () => {
  await harness?.stop()
  harness = null
})

function seed(backend: MemoryAccounts, id: string, users: TestUser[]): void {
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
    save: JSON.stringify(toSave(createFarm(3))),
  })
}

function post(port: number, body: unknown): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}${DELETE_ACCOUNT_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('review: identity and opening', () => {
  it('1 an unused creator seat cannot be used with the creator token and another account player id', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const seat = await matchMaker.create(ROOM_NAME, accountCreate(a, { open: id }))
    const refused = await failure(h.client.joinById(seat.roomId, { ...accountJoin(a), playerId: b.playerId }))
    expect(refused.code).toBe(ERR.auth)
  }, TEST_TIMEOUT_MS)

  it('2 an open slower than the seat timer still ends with a live room, a final write and a free registry', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const release = backend.hold('createWorld')
    const pending = createWorld(h, a)
    await sleep(1600)
    release()
    const room = await pending
    await sleep(1300)
    expect(h.server.inspect(room.roomId)).not.toBeNull()
    const id = worldSlotIds(a.uid)[0] ?? ''
    await room.leave(true)
    await waitFor('the lease to be given back', () => backend.worldOf(id)?.live === null)
    expect(backend.writes.length).toBeGreaterThanOrEqual(1)
    const again = await openWorld(h, a, id)
    expect(again.roomId).toHaveLength(6)
  }, TEST_TIMEOUT_MS)

  it('8 a provider failure on open or create is cloudDown, and a lost answer does not keep the world busy', async () => {
    class LostAnswer extends MemoryAccounts {
      override async openWorld(input: Parameters<MemoryAccounts['openWorld']>[0]): Promise<OpenResult> {
        await super.openWorld(input)
        throw new Error('answer lost')
      }
    }
    const backend = new LostAnswer()
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    harness = await startWith(backend)
    const h = harness
    expect((await failure(openWorld(h, a, id))).code).toBe(ERR.cloudDown)
    expect(backend.worldOf(id)?.live).toBeNull()
    const restore = backend.failOnly('createWorld')
    expect((await failure(createWorld(h, a))).code).toBe(ERR.cloudDown)
    restore()
  }, TEST_TIMEOUT_MS)
})

describe('review: create keys and repeated deletes', () => {
  it('A a create tried again with the same key opens the world it made, also when tried at once', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const options = accountCreate(a, { create: 'Once' })
    const results = await Promise.allSettled([h.client.create(ROOM_NAME, options, FarmRoomState), h.client.create(ROOM_NAME, options, FarmRoomState)])
    const ok = results.filter((r) => r.status === 'fulfilled')
    const refused = results.filter((r) => r.status === 'rejected')
    expect(ok).toHaveLength(1)
    expect(refused).toHaveLength(1)
    const first = (ok[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof h.client.create>>>).value
    h.track(first as unknown as FarmRoomClient)
    const err = await failure(Promise.reject((refused[0] as PromiseRejectedResult).reason))
    expect(err.code).toBe(ERR.worldOpen)
    expect(err.message).toBe(first.roomId)
    expect(await backend.worldsOf(a.uid)).toHaveLength(1)
    // Later, with the room closed, the same key opens the same world.
    await first.leave(true)
    await waitFor('the lease to be given back', () => backend.worldOf(`${a.uid}-0`)?.live === null)
    const again = await h.client.create(ROOM_NAME, options, FarmRoomState)
    h.track(again as unknown as FarmRoomClient)
    expect(again.roomId).toHaveLength(6)
    expect(await backend.worldsOf(a.uid)).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  it('A a failed create forgets its key', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend)
    const h = harness
    const options = accountCreate(a, { create: 'Retry' })
    const restore = backend.failOnly('createWorld')
    expect((await failure(h.client.create(ROOM_NAME, options, FarmRoomState))).code).toBe(ERR.cloudDown)
    restore()
    h.track((await h.client.create(ROOM_NAME, options, FarmRoomState)) as unknown as FarmRoomClient)
    expect(await backend.worldsOf(a.uid)).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  it('B answers 200 for a genuine token of a deleted account and 401 for a forged or expired one', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    backend.addToken('forged', a.uid, 'forged')
    backend.addToken('expired', a.uid, 'expired')
    harness = await startWith(backend)
    const port = harness.server.port
    expect((await post(port, { token: a.token })).status).toBe(200)
    expect((await post(port, { token: a.token })).status).toBe(200)
    expect((await post(port, { token: 'forged' })).status).toBe(401)
    expect((await post(port, { token: 'expired' })).status).toBe(401)
  }, TEST_TIMEOUT_MS)
})

describe('review: closing writes', () => {
  it('6 retries the closing write until it works', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000, closeWriteMs: 3000 })
    const room = await createWorld(harness, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const restore = backend.failOnly('saveWorld')
    await room.leave(true)
    await sleep(600)
    expect(backend.writes).toHaveLength(0)
    restore()
    await waitFor('the retried final write', () => backend.writes.length === 1)
    await waitFor('the release', () => backend.worldOf(id)?.live === null)
  }, TEST_TIMEOUT_MS)
})

describe('review: deleting an account', () => {
  it('4a keeps an evicted account out of the room until the account is gone', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const first = await openWorld(h, a, id)
    await h.join(first.roomId, 2, accountJoin(b))
    const release = backend.hold('deleteUser')
    const deleting = post(h.server.port, { token: a.token })
    await waitFor('the removal write', () => backend.worldOf(id)?.doc.memberUids.length === 1)
    const back = await failure(h.client.joinById(first.roomId, accountJoin(a)))
    expect(back.code).toBe(ERR.auth)
    release()
    expect((await deleting).status).toBe(200)
    expect(backend.worldOf(id)?.doc.memberUids).toEqual([b.uid])
  }, TEST_TIMEOUT_MS)

  it('4b 4c evicts a member whose join is not saved yet, and answers 503 while the removal is unsaved', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000, worldSaveRetryMs: 100 })
    const h = harness
    const room = await createWorld(h, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const restore = backend.failOnly('saveWorld')
    const second = await h.join(room.roomId, 2, accountJoin(b))
    const out = watchEnd(second)
    expect(backend.worldOf(id)?.doc.memberUids).toEqual([a.uid])
    const res = await post(h.server.port, { token: b.token })
    expect(res.status).toBe(503)
    await waitFor('the member to be sent out', () => out.closed())
    expect(backend.data.deletedUsers.has(b.uid)).toBe(false)
    restore()
    expect((await post(h.server.port, { token: b.token })).status).toBe(200)
    expect(backend.data.deletedUsers.has(b.uid)).toBe(true)
    expect(backend.worldOf(id)?.doc.memberUids).toEqual([a.uid])
  }, TEST_TIMEOUT_MS)

  it('7 a dropped, evicted player cannot come back with its seat token', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const first = await openWorld(h, a, id)
    const second = await h.join(first.roomId, 2, accountJoin(b))
    await waitFor('both players', () => Object.keys(h.server.inspect(first.roomId)?.state.players ?? {}).length === 2)
    const token = second.reconnectionToken
    dropSocket(second)
    await sleep(100)
    expect((await post(h.server.port, { token: b.token })).status).toBe(200)
    let back: Awaited<ReturnType<typeof h.client.reconnect>>
    try {
      back = await h.client.reconnect(token, FarmRoomState)
    } catch {
      return
    }
    h.track(back as unknown as FarmRoomClient)
    const out = watchEnd(back as unknown as FarmRoomClient)
    await waitFor('the reconnected client to be closed', () => out.closed())
  }, TEST_TIMEOUT_MS)

  it('N3 an account removed here cannot take its dropped seat over while its deletion is unfinished', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000, worldSaveRetryMs: 3_600_000 })
    const h = harness
    const first = await openWorld(h, a, id)
    const second = await h.join(first.roomId, 2, accountJoin(b))
    await waitFor('both players', () => Object.keys(h.server.inspect(first.roomId)?.state.players ?? {}).length === 2)
    dropSocket(second)
    await sleep(100)
    const restore = backend.failOnly('saveWorld')
    expect((await post(h.server.port, { token: b.token })).status).toBe(503)
    const back = await failure(h.client.joinById(first.roomId, accountJoin(b)))
    expect(back.code).toBe(ERR.notMember)
    restore()
  }, TEST_TIMEOUT_MS)

  it('N4 deletes an account whose create is still running, and leaves no world behind', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const release = backend.hold('createWorld')
    const creating = createWorld(h, a).catch(() => null)
    await waitFor('the create to be held', () => backend.calls.includes('createWorld'))
    const deleting = post(h.server.port, { token: a.token })
    await sleep(200)
    release()
    expect((await deleting).status).toBe(200)
    await creating
    expect(backend.data.deletedUsers.has(a.uid)).toBe(true)
    expect(backend.data.worlds.size).toBe(0)
  }, TEST_TIMEOUT_MS)

  it('N4 refuses a join that was verified before its account was deleted', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const room = await createWorld(h, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const release = backend.hold('deleteUser')
    const deleting = post(h.server.port, { token: b.token })
    await waitFor('the delete to be held', () => backend.calls.includes('deleteUser'))
    expect((await failure(h.client.joinById(room.roomId, accountJoin(b)))).code).toBe(ERR.auth)
    release()
    expect((await deleting).status).toBe(200)
    expect(backend.worldOf(id)?.doc.memberUids).toEqual([a.uid])
  }, TEST_TIMEOUT_MS)

  it('11 closes the connection after an oversized body', async () => {
    const backend = new MemoryAccounts()
    harness = await startWith(backend)
    const res = await post(harness.server.port, `{"token":"${'x'.repeat(40_000)}"}`).catch(() => null)
    if (res !== null) {
      expect(res.status).toBe(400)
      expect(res.headers.get('connection')).toBe('close')
    }
  }, TEST_TIMEOUT_MS)
})

describe('review: second look', () => {
  it('N2 gives the lease back when the closing write lands after the bound', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000, closeWriteMs: 300 })
    const room = await createWorld(harness, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    const release = backend.hold('saveWorld')
    await room.leave(true)
    await sleep(900)
    release()
    await waitFor('the late write', () => backend.writes.length >= 1)
    await waitFor('the release', () => backend.worldOf(id)?.live === null)
  }, TEST_TIMEOUT_MS)

  it('N5 a create whose answer never came is found again by its key, with a lease of the new room', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const input = { uid: a.uid, playerId: a.playerId, memberName: 'A', name: 'W', save: '{}', createId: 'same' }
    const first = await backend.createWorld({ ...input, holder: 'one' })
    const second = await backend.createWorld({ ...input, holder: 'two' })
    expect(second.kind === 'ok' && first.kind === 'ok' && second.doc.id === first.doc.id).toBe(true)
    expect(await backend.worldsOf(a.uid)).toHaveLength(1)
    expect(backend.worldOf(`${a.uid}-0`)?.live?.holder).toBe('two')
  })
})

describe('review: the memory provider keeps the same rules as firebase', () => {
  it('5 treats a write after two lost answers as ours', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const made = await backend.createWorld({ uid: a.uid, playerId: a.playerId, memberName: 'A', name: 'W', save: '{}', holder: 'h', createId: 'c' })
    if (made.kind !== 'ok') throw new Error('not made')
    const base = { worldId: made.doc.id, holder: 'h', ownerUid: a.uid, memberUids: [a.uid], members: made.doc.members, save: '{}' }
    await backend.saveWorld({ ...base, expectedRev: 1 })
    await backend.saveWorld({ ...base, expectedRev: 2 })
    // Both answers were lost: the room still believes rev 1.
    // Without a known missing answer that is a stale write, and must not land on top of a newer save.
    expect(await backend.saveWorld({ ...base, expectedRev: 1 })).toMatchObject({ kind: 'lost' })
    expect(await backend.saveWorld({ ...base, expectedRev: 1, unconfirmed: true })).toMatchObject({ kind: 'ok', rev: 4 })
    expect(await backend.saveWorld({ ...base, holder: 'other', expectedRev: 4 })).toEqual({ kind: 'lost' })
  })

  it('10 gives a repeated createWorld of the same holder the same world, not a second slot', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const input = { uid: a.uid, playerId: a.playerId, memberName: 'A', name: 'W', save: '{}', holder: 'same', createId: 'same' }
    const first = await backend.createWorld(input)
    const second = await backend.createWorld(input)
    expect(first.kind === 'ok' && second.kind === 'ok' && first.doc.id === second.doc.id).toBe(true)
    expect(await backend.worldsOf(a.uid)).toHaveLength(1)
  })
})
