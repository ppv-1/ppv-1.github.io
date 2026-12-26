import { afterEach, describe, expect, it } from 'vitest'
import { createFarm, toSave, zeroTally } from '../../src/farm/engine/index.ts'
import { DELETE_ACCOUNT_PATH, DELETE_WORLD_PATH, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { WorldDoc } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import { startGateway } from './gateway.ts'
import type { Gateway } from './gateway.ts'
import { Harness, TEST_TIMEOUT_MS, waitFor, watchEnd } from './test-helpers.ts'
import { accountJoin, makeUser, openWorld, startWith } from './world-helpers.ts'
import type { TestUser } from './world-helpers.ts'

let harness: Harness | null = null
let gateway: Gateway | null = null
afterEach(async () => {
  await gateway?.close()
  gateway = null
  await harness?.stop()
  harness = null
})

function post(port: number, body: unknown, path = DELETE_ACCOUNT_PATH, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

/** A world of these members; the save holds a record for each. */
function seed(backend: MemoryAccounts, id: string, users: TestUser[]): void {
  const state = createFarm(3)
  const save = toSave(state)
  save.players = users.map((u) => ({
    id: u.playerId,
    name: u.name,
    inventory: Array.from({ length: 24 }, () => null),
    selectedSlot: 0,
    energy: 100,
    today: zeroTally(),
    thisSeason: zeroTally(),
    casts: 0,
    thisYear: zeroTally(),
    coat: 'own',
  }))
  save.players.sort((x, y) => (x.id < y.id ? -1 : 1))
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
}

function savedIds(backend: MemoryAccounts, id: string): string[] {
  const doc = backend.worldOf(id)?.doc
  return (JSON.parse(doc?.save ?? '{"players":[]}') as { players: { id: string }[] }).players.map((p) => p.id)
}

describe('deleting an account', () => {
  it('W-AC-12 deletes a world with one member, hands over a shared one, and deletes the account', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const alone = worldSlotIds(a.uid)[0] ?? ''
    const shared = worldSlotIds(a.uid)[1] ?? ''
    seed(backend, alone, [a])
    seed(backend, shared, [a, b])
    harness = await startWith(backend)
    const res = await post(harness.server.port, { token: a.token })
    expect(res.status).toBe(200)
    expect(backend.worldOf(alone)).toBeUndefined()
    const doc = backend.worldOf(shared)?.doc
    expect(doc?.memberUids).toEqual([b.uid])
    expect(doc?.ownerUid).toBe(b.uid)
    expect(doc?.members[a.uid]).toBeUndefined()
    expect(savedIds(backend, shared)).toEqual([b.playerId])
    expect(backend.data.deletedUsers.has(a.uid)).toBe(true)
    // Sent again (the first answer was lost): the token is genuine, the account is gone, so it is a success.
    expect((await post(harness.server.port, { token: a.token })).status).toBe(200)
    expect(backend.worldOf(shared)?.doc.memberUids).toEqual([b.uid])
  }, TEST_TIMEOUT_MS)

  it('W-AC-12 can be repeated after a failure half way', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const shared = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, shared, [a, b])
    harness = await startWith(backend)
    const restore = backend.failOnly('deleteUser')
    expect((await post(harness.server.port, { token: a.token })).status).toBe(503)
    expect(backend.worldOf(shared)?.doc.memberUids).toEqual([b.uid])
    restore()
    expect((await post(harness.server.port, { token: a.token })).status).toBe(200)
    expect(backend.data.deletedUsers.has(a.uid)).toBe(true)
    expect(backend.worldOf(shared)?.doc.memberUids).toEqual([b.uid])
  }, TEST_TIMEOUT_MS)

  it('W-AC-12 sends the player out of a running world and the others go on', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const first = await openWorld(h, a, id)
    const second = await h.join(first.roomId, 2, accountJoin(b))
    const kicked = watchEnd(first)
    const staying = watchEnd(second)
    await waitFor('both players', () => Object.keys(h.server.inspect(first.roomId)?.state.players ?? {}).length === 2)
    const res = await post(h.server.port, { token: a.token })
    expect(res.status).toBe(200)
    await waitFor('the account out', () => kicked.closed())
    expect(staying.closed()).toBe(false)
    expect(h.server.inspect(first.roomId)).not.toBeNull()
    const stored = backend.worldOf(id)
    expect(stored?.doc.memberUids).toEqual([b.uid])
    expect(stored?.doc.ownerUid).toBe(b.uid)
    expect(savedIds(backend, id)).toEqual([b.playerId])
    // The room still holds the world and keeps saving it without the deleted account.
    expect(stored?.live).not.toBeNull()
    await waitFor('the player to leave the farm', () => h.server.inspect(first.roomId)?.state.players[a.playerId] === undefined)
  }, TEST_TIMEOUT_MS)

  it('W-AC-12 ends the room and deletes the world when its only member is deleted', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    harness = await startWith(backend)
    const h = harness
    const room = await openWorld(h, a, id)
    const ended = watchEnd(room)
    const res = await post(h.server.port, { token: a.token })
    expect(res.status).toBe(200)
    await waitFor('the room to end', () => ended.reason() === 'worldLost')
    expect(backend.worldOf(id)).toBeUndefined()
    expect(h.server.inspect(room.roomId)).toBeNull()
    expect(backend.data.deletedUsers.has(a.uid)).toBe(true)
  }, TEST_TIMEOUT_MS)

  it('W-AC-12 answers 400, 401, 503 and the CORS preflight', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    backend.addToken('expired', a.uid, 'expired')
    harness = await startWith(backend)
    const port = harness.server.port
    expect((await post(port, 'not json')).status).toBe(400)
    expect((await post(port, {})).status).toBe(400)
    expect((await post(port, { token: 7 })).status).toBe(400)
    expect((await post(port, { token: 'x'.repeat(20_000) })).status).toBe(400)
    expect((await post(port, { token: 'expired' })).status).toBe(401)
    expect((await post(port, { token: 'unknown' })).status).toBe(401)
    expect(backend.data.deletedUsers.size).toBe(0)
    backend.down = true
    expect((await post(port, { token: a.token })).status).toBe(503)
    backend.down = false
    const pre = await fetch(`http://127.0.0.1:${port}${DELETE_ACCOUNT_PATH}`, {
      method: 'OPTIONS',
      headers: { origin: 'https://example.test', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
    })
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-origin')).toBe('https://example.test')
    const ok = await post(port, 'not json', DELETE_ACCOUNT_PATH, { origin: 'https://example.test' })
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://example.test')
  }, TEST_TIMEOUT_MS)

  it('W-AC-12 answers 503 when this server has no accounts, and is reached through the gateway', async () => {
    harness = new Harness()
    await harness.start()
    expect((await post(harness.server.port, { token: 'any' })).status).toBe(503)
    const other = new MemoryAccounts()
    const a = await makeUser(other, 1)
    await harness.stop()
    harness = await startWith(other)
    gateway = await startGateway({ port: 0, relayPort: 1, farmPort: harness.server.port, listenHost: '127.0.0.1' })
    const res = await post(gateway.port, { token: a.token }, `/farm${DELETE_ACCOUNT_PATH}`)
    expect(res.status).toBe(200)
    expect(other.data.deletedUsers.has(a.uid)).toBe(true)
  }, TEST_TIMEOUT_MS)
})

describe('deleting one world (W-AC-19)', () => {
  it('deletes a world with one member, leaves a shared one to the others, and can be repeated', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const [alone = '', shared = '', other = ''] = worldSlotIds(a.uid)
    seed(backend, alone, [a])
    seed(backend, shared, [a, b])
    seed(backend, other, [a])
    harness = await startWith(backend)
    const port = harness.server.port
    for (let i = 0; i < 2; i++) {
      expect((await post(port, { token: a.token, world: alone }, DELETE_WORLD_PATH)).status).toBe(200)
      expect((await post(port, { token: a.token, world: shared }, DELETE_WORLD_PATH)).status).toBe(200)
    }
    expect(backend.worldOf(alone)).toBeUndefined()
    expect(backend.worldOf(shared)?.doc).toMatchObject({ ownerUid: b.uid, memberUids: [b.uid] })
    expect(savedIds(backend, shared)).toEqual([b.playerId])
    expect(backend.worldOf(other)?.doc.memberUids).toEqual([a.uid])
    expect(backend.data.deletedUsers.size).toBe(0)
  }, TEST_TIMEOUT_MS)

  it('ends a running world of its only member, and only sends the member out of a shared one', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const [alone = '', shared = ''] = worldSlotIds(a.uid)
    seed(backend, alone, [a])
    seed(backend, shared, [a, b])
    harness = await startWith(backend)
    const h = harness
    const ended = watchEnd(await openWorld(h, a, alone))
    expect((await post(h.server.port, { token: a.token, world: alone }, DELETE_WORLD_PATH)).status).toBe(200)
    await waitFor('the room to end', () => ended.reason() === 'worldLost')
    expect(backend.worldOf(alone)).toBeUndefined()

    const first = await openWorld(h, a, shared)
    const kicked = watchEnd(first)
    const staying = watchEnd(await h.join(first.roomId, 2, accountJoin(b)))
    expect((await post(h.server.port, { token: a.token, world: shared }, DELETE_WORLD_PATH)).status).toBe(200)
    await waitFor('the account out', () => kicked.closed())
    expect(staying.closed()).toBe(false)
    expect(backend.worldOf(shared)?.doc.memberUids).toEqual([b.uid])
  }, TEST_TIMEOUT_MS)

  it('changes nothing for a non-member, a bad token, a bad body or a provider that is down', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    harness = await startWith(backend)
    const port = harness.server.port
    const before = structuredClone(backend.worldOf(id)?.doc)
    expect((await post(port, { token: b.token, world: id }, DELETE_WORLD_PATH)).status).toBe(200)
    expect((await post(port, { token: 'unknown', world: id }, DELETE_WORLD_PATH)).status).toBe(401)
    expect((await post(port, { token: a.token }, DELETE_WORLD_PATH)).status).toBe(400)
    expect((await post(port, { token: a.token, world: '../x' }, DELETE_WORLD_PATH)).status).toBe(400)
    backend.down = true
    expect((await post(port, { token: a.token, world: id }, DELETE_WORLD_PATH)).status).toBe(503)
    backend.down = false
    expect(backend.worldOf(id)?.doc).toEqual(before)
  }, TEST_TIMEOUT_MS)
})
