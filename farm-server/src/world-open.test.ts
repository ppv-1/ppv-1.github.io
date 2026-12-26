import { afterEach, describe, expect, it } from 'vitest'
import { SAVE_VERSION, advance, createFarm, tileIndex, toSave } from '../../src/farm/engine/index.ts'
import { ERR, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { WorldDoc } from '../../src/farm/protocol/index.ts'
import type { OpenResult } from './accounts/types.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import { Harness, TEST_TIMEOUT_MS, dropSocket, failure, sleep, waitFor, watchEnd } from './test-helpers.ts'
import { accountJoin, createWorld, makeUser, openWorld, startWith } from './world-helpers.ts'
import type { TestUser } from './world-helpers.ts'

let harness: Harness | null = null
afterEach(async () => {
  await harness?.stop()
  harness = null
})

/** A provider whose opens take a moment, so a second opener arrives while the first is still opening. */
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
    rev: 3,
    writer: 'old',
    updatedAt: 1000,
    save: JSON.stringify(toSave(createFarm(5))),
  })
}

describe('opening a world', () => {
  it('W-AC-7 puts two members who open at the same moment into one room', async () => {
    const backend = new SlowOpen()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend)
    const h = harness
    const [first, second] = await Promise.allSettled([openWorld(h, a, id), openWorld(h, b, id)])
    expect(first.status).toBe('fulfilled')
    expect(second.status).toBe('rejected')
    const refused = await failure(Promise.reject((second as PromiseRejectedResult).reason))
    expect(refused.code).toBe(ERR.worldOpen)
    const code = first.status === 'fulfilled' ? first.value.roomId : ''
    // The message is the room code, and the client joins that code.
    expect(refused.message).toBe(code)
    const joined = await h.join(code, 2, accountJoin(b))
    await waitFor('both players in the room', () => (h.server.inspect(code)?.state.players[b.playerId] ?? null) !== null)
    expect(joined.roomId).toBe(code)
    expect(backend.calls.filter((c) => c === 'openWorld')).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  it('W-AC-7 tells a non-member nothing about a running world', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const stranger = await makeUser(backend, 2)
    harness = await startWith(backend)
    await createWorld(harness, a)
    const id = worldSlotIds(a.uid)[0] ?? ''
    expect((await failure(openWorld(harness, stranger, id))).code).toBe(ERR.notMember)
  }, TEST_TIMEOUT_MS)

  it('W-AC-7 waits for the closing write, and then sees it', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend, { closeWriteMs: 3000 })
    const h = harness
    const first = await openWorld(h, a, id)
    const revAtOpen = backend.worldOf(id)?.doc.rev ?? 0
    const release = backend.hold('saveWorld')
    await first.leave(true)
    await waitFor('the closing write to start', () => backend.calls.includes('saveWorld'))
    let reopened: Awaited<ReturnType<typeof openWorld>> | null = null
    const pending = openWorld(h, b, id).then((r) => {
      reopened = r
    })
    await sleep(300)
    expect(reopened).toBeNull()
    expect(backend.calls.filter((c) => c === 'openWorld')).toHaveLength(1)
    release()
    await pending
    expect(reopened).not.toBeNull()
    // The write of the closing room is in the cloud before the new room read it.
    expect(backend.writes.at(-1)?.expectedRev).toBe(revAtOpen)
    // The new room carries on from that revision: its own interval write is not refused.
    const ended = watchEnd(reopened as unknown as Awaited<ReturnType<typeof openWorld>>)
    await waitFor('the new room writes', () => backend.writes.length >= 2)
    expect(ended.reason()).toBeNull()
    expect(backend.worldOf(id)?.doc.rev).toBeGreaterThan(revAtOpen + 1)
  }, TEST_TIMEOUT_MS)

  it('W-AC-7 answers worldBusy for a foreign lease and opens once it ran out', async () => {
    let wall = 1_000_000
    const backend = new MemoryAccounts({ now: () => wall })
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    const stored = backend.worldOf(id)
    if (stored === undefined) throw new Error('not seeded')
    backend.putWorld(stored.doc, { holder: 'another-server', until: wall + 90_000 })
    harness = await startWith(backend)
    const h = harness
    expect((await failure(openWorld(h, a, id))).code).toBe(ERR.worldBusy)
    // The document is untouched by the refusal.
    expect(backend.worldOf(id)?.live?.holder).toBe('another-server')
    expect(backend.worldOf(id)?.doc.rev).toBe(3)
    wall += 90_001
    const room = await openWorld(h, a, id)
    expect(room.roomId).toHaveLength(6)
    expect(backend.worldOf(id)?.live?.holder).not.toBe('another-server')
  }, TEST_TIMEOUT_MS)

  it('W-AC-9 refuses an unreadable and a newer save and leaves the document byte for byte', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend)
    const h = harness
    const farm = toSave(createFarm(9))
    const cases: [string, string, number][] = [
      ['broken', '{"version": 1, "seed"', ERR.badSave],
      ['newer', JSON.stringify({ ...farm, version: 999 }), ERR.newerSave],
    ]
    for (const [i, [, save, code]] of cases.entries()) {
      const id = `${a.uid}-${i}`
      seed(backend, id, [a])
      const stored = backend.worldOf(id)
      if (stored === undefined) throw new Error('not seeded')
      backend.putWorld({ ...stored.doc, kind: 'solo', save })
      const before = JSON.stringify(backend.worldOf(id))
      expect((await failure(openWorld(h, a, id))).code).toBe(code)
      // Not changed at all: not its lease, not its kind, not its revision.
      expect(JSON.stringify(backend.worldOf(id))).toBe(before)
    }
  }, TEST_TIMEOUT_MS)
})

/** Takes the fields of the Ledger update out of a save, all but `version`. */
function dropLedgerFields(save: Record<string, unknown>): void {
  for (const key of ['skills', 'log', 'goals', 'stamps', 'house']) delete save[key]
  for (const player of save.players as Record<string, unknown>[]) {
    delete player.thisYear
    delete player.coat
  }
}

/** Takes the fields of the Pond and pantry update and the one after it out of a save, all but `version`. */
function dropPantryFields(save: Record<string, unknown>): void {
  dropLedgerFields(save)
  for (const key of ['machines', 'mostPlayers']) delete save[key]
  delete (save.orders as Record<string, unknown>).extras
  for (const player of save.players as (Record<'today' | 'thisSeason', Record<string, unknown>> & { casts?: unknown })[]) {
    delete player.casts
    for (const tally of [player.today, player.thisSeason]) {
      delete tally.fished
      delete tally.made
    }
  }
}

/** Takes the fields of the Stock update out of a save, all but `version`. */
function dropStockFields(save: Record<string, unknown>): void {
  for (const key of ['pens', 'trees', 'decor']) delete save[key]
  delete (save.orders as Record<string, unknown>).animals
  for (const player of save.players as Record<'today' | 'thisSeason', Record<string, unknown>>[]) {
    for (const tally of [player.today, player.thisSeason]) {
      delete tally.tended
      delete tally.collected
    }
  }
}

describe('a world saved before the Ledger update', () => {
  it('LG-AC-20 opens a version 5 save and writes it back in the current version, with the season so far as the year so far', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    const stored = backend.worldOf(id)
    if (stored === undefined) throw new Error('not seeded')
    const farm = createFarm(5)
    advance(farm, [{ type: 'join', t: 0, playerId: a.playerId, name: a.name, record: null }], 10)
    const old = JSON.parse(JSON.stringify(toSave(farm))) as Record<string, unknown> & { players: Record<'thisSeason', Record<string, unknown>>[] }
    old.version = 5
    old.gold = 4321
    dropLedgerFields(old)
    Object.assign(old.players[0]?.thisSeason ?? {}, { harvested: 12 })
    backend.putWorld({ ...stored.doc, save: JSON.stringify(old) })
    harness = await startWith(backend)
    const room = await openWorld(harness, a, id)
    await expect.poll(() => room.state?.gold, { timeout: 5000 }).toBe(4321)
    expect([[...room.state.skills], room.state.log.length, [...room.state.goalProgress], room.state.stamps, room.state.house]).toEqual([[0, 0, 0, 0], 0, [0, 0, 0, 0, 0], 0, 0])
    await room.leave(true)
    await expect.poll(() => JSON.parse(backend.worldOf(id)?.doc.save ?? '{}') as unknown, { timeout: 5000 }).toMatchObject({
      version: SAVE_VERSION,
      gold: 4321,
      skills: { field: 0, stock: 0, water: 0, workshop: 0 },
      log: [],
      goals: { size: 1, progress: [0, 0, 0, 0, 0] },
      stamps: 0,
      house: 'plain',
      players: [{ coat: 'own', thisSeason: { harvested: 12 }, thisYear: { harvested: 12 } }],
    })
  }, TEST_TIMEOUT_MS)
})

describe('a world saved before the Pond and pantry update', () => {
  it('PP-AC-21 opens a version 4 save and writes it back as the current version, with mostPlayers from the season\'s first morning', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    const stored = backend.worldOf(id)
    if (stored === undefined) throw new Error('not seeded')
    const old = JSON.parse(stored.doc.save) as Record<string, unknown> & { orders: Record<string, unknown> }
    old.version = 4
    old.gold = 4321
    old.orders.size = 3
    dropPantryFields(old)
    backend.putWorld({ ...stored.doc, save: JSON.stringify(old) })
    harness = await startWith(backend)
    const room = await openWorld(harness, a, id)
    await expect.poll(() => room.state?.gold, { timeout: 5000 }).toBe(4321)
    expect([room.state.machines.size, room.state.orderExtras, room.state.mostPlayers]).toEqual([0, 0, 3])
    await room.leave(true)
    await expect.poll(() => JSON.parse(backend.worldOf(id)?.doc.save ?? '{}') as unknown, { timeout: 5000 }).toMatchObject({
      version: SAVE_VERSION,
      gold: 4321,
      machines: {},
      mostPlayers: 3,
      orders: { size: 3, extras: { catch: false, make: false } },
      players: [{ casts: 0, today: { fished: 0, made: 0 } }],
    })
  }, TEST_TIMEOUT_MS)
})

describe('a world saved before the Stock update', () => {
  it('SK-AC-1 opens a version 3 save and writes it back as the current version', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    const stored = backend.worldOf(id)
    if (stored === undefined) throw new Error('not seeded')
    const old = JSON.parse(stored.doc.save) as Record<string, unknown>
    old.version = 3
    old.gold = 4321
    dropPantryFields(old)
    dropStockFields(old)
    backend.putWorld({ ...stored.doc, save: JSON.stringify(old) })
    harness = await startWith(backend)
    const room = await openWorld(harness, a, id)
    await expect.poll(() => room.state?.gold, { timeout: 5000 }).toBe(4321)
    expect([room.state.pens.size, room.state.trees.size, room.state.decor.size, room.state.orderAnimals]).toEqual([0, 0, 0, 0])
    await room.leave(true)
    await expect.poll(() => JSON.parse(backend.worldOf(id)?.doc.save ?? '{}') as unknown, { timeout: 5000 }).toMatchObject({
      version: SAVE_VERSION,
      gold: 4321,
      pens: {},
      trees: {},
      decor: {},
      orders: { animals: 0 },
    })
  }, TEST_TIMEOUT_MS)
})

describe('a world saved before the Clearing update', () => {
  it('opens a version 2 save and migrates it (clearing.md rule 11.3)', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a])
    const stored = backend.worldOf(id)
    if (stored === undefined) throw new Error('not seeded')
    const old = JSON.parse(stored.doc.save) as Record<string, Record<string, unknown>> & { version: unknown }
    old.version = 2
    delete old.objects
    delete old.chests
    delete old.clearHome
    delete old.settings?.overgrowth
    delete old.upgrades?.tanglehook
    delete old.upgrades?.rubblemaul
    delete old.upgrades?.energy
    delete old.upgrades?.withyRod
    dropPantryFields(old)
    dropStockFields(old)
    // Plot 244 of the 40-wide map is tile (4, 6).
    old.plots = { '244': { watered: false, crop: null } }
    backend.putWorld({ ...stored.doc, save: JSON.stringify(old) })
    harness = await startWith(backend)
    const room = await openWorld(harness, a, id)
    await expect.poll(() => room.state?.plots?.has(String(tileIndex(4, 6))), { timeout: 5000 }).toBe(true)
    expect(room.state.clearHome).toBe(true)
  }, TEST_TIMEOUT_MS)
})

describe('rooms without a host', () => {
  it('W-AC-10 goes on for the others when the opener leaves', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    const b = await makeUser(backend, 2)
    const id = worldSlotIds(a.uid)[0] ?? ''
    seed(backend, id, [a, b])
    harness = await startWith(backend)
    const h = harness
    const opener = await openWorld(h, a, id)
    const code = opener.roomId
    const other = await h.join(code, 2, accountJoin(b))
    const ended = watchEnd(other)
    await opener.leave(true)
    await sleep(300)
    expect(ended.reason()).toBeNull()
    expect(ended.closed()).toBe(false)
    const info = h.server.inspect(code)
    expect(info).not.toBeNull()
    expect(info?.hostId).toBe('')
    const t = info?.state.time ?? 0
    await waitFor('time to move', () => (h.server.inspect(code)?.state.time ?? 0) > t)
  }, TEST_TIMEOUT_MS)

  it('W-AC-10 stands still with nobody connected and loses no time on the way back', async () => {
    const backend = new MemoryAccounts()
    const a = await makeUser(backend, 1)
    harness = await startWith(backend)
    const h = harness
    const room = await createWorld(h, a)
    const code = room.roomId
    await waitFor('the farm to run', () => (h.server.inspect(code)?.state.time ?? 0) > 100)
    dropSocket(room)
    await sleep(200)
    const frozen = h.server.inspect(code)?.state.time ?? -1
    await sleep(700)
    expect(h.server.inspect(code)?.state.time).toBe(frozen)
    // Back inside the window: the same account takes its seat again.
    await h.join(code, 1, accountJoin(a))
    await sleep(100)
    const resumed = h.server.inspect(code)?.state.time ?? 0
    expect(resumed).toBeGreaterThan(frozen)
    expect(resumed - frozen).toBeLessThan(600)
  }, TEST_TIMEOUT_MS)

  it('W-AC-10 still ends a room without a world when its host leaves', async () => {
    harness = new Harness()
    await harness.start()
    const h = harness
    const host = await h.create(1)
    const guest = await h.join(host.roomId, 2)
    const ended = watchEnd(guest)
    await host.leave(true)
    await waitFor('the room to end', () => ended.reason() === 'hostLeft')
    await waitFor('the guest to be closed out', () => ended.closed())
    expect(h.server.inspect(host.roomId)).toBeNull()
  }, TEST_TIMEOUT_MS)
})
