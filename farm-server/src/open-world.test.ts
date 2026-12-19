import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFarm, toSave } from '../../src/farm/engine/index.ts'
import { ERR, OPEN_WORLD_PATH, PROTOCOL_VERSION, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { WorldDoc } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import type { OpenResult } from './accounts/types.ts'
import { startGateway } from './gateway.ts'
import type { Gateway } from './gateway.ts'
import { Harness, TEST_TIMEOUT_MS, pkey, sleep, waitFor } from './test-helpers.ts'
import { accountCreate, accountJoin, makeUser, startWith } from './world-helpers.ts'
import type { TestUser } from './world-helpers.ts'

// A seat nobody takes is given up after 1 s here (read when Colyseus loads).
vi.hoisted(() => {
  process.env.COLYSEUS_SEAT_RESERVATION_TIME = '1'
})

let harness: Harness | null = null
let gateway: Gateway | null = null
afterEach(async () => {
  await gateway?.close()
  gateway = null
  await harness?.stop()
  harness = null
})

class SlowOpen extends MemoryAccounts {
  override async openWorld(input: Parameters<MemoryAccounts['openWorld']>[0]): Promise<OpenResult> {
    await sleep(150)
    return super.openWorld(input)
  }
}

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

function open(port: number, body: unknown, path = OPEN_WORLD_PATH, init: RequestInit = {}): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  })
}

async function answer(res: Response): Promise<{ code?: string; error?: number }> {
  expect(res.status).toBe(200)
  return (await res.json()) as { code?: string; error?: number }
}

describe('POST /world/open (accounts rule 5.1)', () => {
  it('answers two simultaneous opens with the same code, both HTTP 200, and both join it', async () => {
    const backend = new SlowOpen()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend)
    const h = harness
    const [one, two] = await Promise.all([
      open(h.server.port, accountCreate(a, { open: id })).then(answer),
      open(h.server.port, accountCreate(b, { open: id })).then(answer),
    ])
    expect(one.code).toBeDefined()
    expect(two.code).toBe(one.code)
    const first = await h.join(one.code ?? '', 1, accountJoin(a))
    const second = await h.join(two.code ?? '', 2, accountJoin(b))
    expect(first.roomId).toBe(second.roomId)
    expect(backend.calls.filter((c) => c === 'openWorld')).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  it('leaves all 4 places free: an open takes no seat of its own', async () => {
    const backend = new MemoryAccounts()
    const users = await Promise.all([1, 2, 3, 4].map((n) => makeUser(backend, n)))
    const id = worldSlotIds(users[0]?.uid ?? '')[0] ?? ''
    seed(backend, id, users)
    harness = await startWith(backend)
    const h = harness
    const { code } = await open(h.server.port, accountCreate(users[0] as TestUser, { open: id })).then(answer)
    const rooms = await Promise.all(users.map((u, i) => h.join(code ?? '', i + 1, accountJoin(u))))
    expect(rooms).toHaveLength(4)
  }, TEST_TIMEOUT_MS)

  it('makes a world, and the same create key answers the same code', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend)
    const options = accountCreate(a, { create: 'New farm' })
    const first = await open(harness.server.port, options).then(answer)
    const again = await open(harness.server.port, options).then(answer)
    expect(again.code).toBe(first.code)
    expect(await backend.worldsOf(a.uid)).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  it('answers refusals with HTTP 200 and the error code', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    backend.addToken('forged', a.uid, 'forged')
    backend.addToken('expired', a.uid, 'expired')
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    harness = await startWith(backend)
    const port = harness.server.port
    const base = accountCreate(a, { open: id })
    expect(await open(port, { ...base, token: 'forged' }).then(answer)).toMatchObject({ error: ERR.auth })
    expect(await open(port, { ...base, token: 'expired' }).then(answer)).toMatchObject({ error: ERR.auth })
    expect(await open(port, { ...base, token: 'unknown' }).then(answer)).toMatchObject({ error: ERR.auth })
    expect(await open(port, { ...base, playerId: b.playerId }).then(answer)).toMatchObject({ error: ERR.auth })
    expect(await open(port, accountCreate(b, { open: id })).then(answer)).toMatchObject({ error: ERR.notMember })
    expect(await open(port, accountCreate(a, { open: `${a.uid}-7` })).then(answer)).toMatchObject({ error: ERR.notMember })
    // Not a world create: no world, no token, bad JSON.
    expect(await open(port, { v: PROTOCOL_VERSION, playerId: pkey(5), name: 'x', save: null }).then(answer)).toMatchObject({ error: ERR.badOptions })
    expect(await open(port, 'not json').then(answer)).toMatchObject({ error: ERR.badOptions })
    backend.down = true
    expect(await open(port, base).then(answer)).toMatchObject({ error: ERR.cloudDown })
    backend.down = false
    // No harm done: the world opens afterwards.
    expect((await open(port, base).then(answer)).code).toBeDefined()
  }, TEST_TIMEOUT_MS)

  it('answers accountsOff on a server without accounts, and keeps the HTTP guards', async () => {
    harness = new Harness()
    await harness.start()
    const port = harness.server.port
    const user = await makeUser(new MemoryAccounts(), 1)
    expect(await open(port, accountCreate(user, { create: 'x' })).then(answer)).toMatchObject({ error: ERR.accountsOff })
    const big = await open(port, `{"token":"${'x'.repeat(40_000)}"}`).catch(() => null)
    if (big !== null) {
      expect(big.status).toBe(400)
      expect(big.headers.get('connection')).toBe('close')
    }
    expect((await fetch(`http://127.0.0.1:${port}${OPEN_WORLD_PATH}`)).status).toBe(405)
    const pre = await fetch(`http://127.0.0.1:${port}${OPEN_WORLD_PATH}`, { method: 'OPTIONS', headers: { origin: 'https://example.test' } })
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-origin')).toBe('https://example.test')
  }, TEST_TIMEOUT_MS)

  it('is reached through the gateway at /farm/world/open', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend)
    gateway = await startGateway({ port: 0, relayPort: 1, farmPort: harness.server.port, listenHost: '127.0.0.1' })
    const res = await open(gateway.port, accountCreate(a, { create: 'Via gateway' }), `/farm${OPEN_WORLD_PATH}`)
    expect((await answer(res)).code).toBeDefined()
  }, TEST_TIMEOUT_MS)

  it('closes the room, with its final write and release, when the opener never joins', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend, { worldSaveIntervalMs: 3_600_000 })
    const h = harness
    const { code } = await open(h.server.port, accountCreate(a, { create: 'Nobody comes' })).then(answer)
    const id = worldSlotIds(a.uid)[0] ?? ''
    expect(backend.worldOf(id)?.live).not.toBeNull()
    await waitFor('the room to close by itself', () => h.server.inspect(code ?? '') === null, 6000)
    await waitFor('the lease to be given back', () => backend.worldOf(id)?.live === null)
    expect(backend.writes.length).toBeGreaterThanOrEqual(1)
  }, TEST_TIMEOUT_MS)
})
