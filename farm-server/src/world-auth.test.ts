import { afterEach, describe, expect, it } from 'vitest'
import { createFarm, toSave } from '../../src/farm/engine/index.ts'
import { ERR, MAX_WORLD_MEMBERS, PROTOCOL_VERSION, ROOM_NAME, accountPlayerId, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { WorldDoc } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import { Harness, TEST_TIMEOUT_MS, failure } from './test-helpers.ts'
import { accountCreate, accountJoin, createWorld, makeUser, openWorld, startWith } from './world-helpers.ts'

let harness: Harness | null = null
afterEach(async () => {
  await harness?.stop()
  harness = null
})

function seedDoc(id: string, memberUids: string[], playerIds: string[]): WorldDoc {
  const members: WorldDoc['members'] = {}
  memberUids.forEach((uid, i) => {
    members[uid] = { playerId: playerIds[i] ?? '', name: `M${i}` }
  })
  return {
    id,
    kind: 'coop',
    name: 'Seeded',
    ownerUid: memberUids[0] ?? '',
    memberUids,
    members,
    rev: 3,
    writer: 'old',
    updatedAt: 1000,
    save: JSON.stringify(toSave(createFarm(5))),
  }
}

describe('world accounts: tokens', () => {
  it('W-AC-5 refuses a forged, an expired and an unknown token, and a claimed player id of another account', async () => {
    const backend = new MemoryAccounts()
    const user = await makeUser(backend, 1)
    const other = await makeUser(backend, 2)
    backend.addToken('forged', user.uid, 'forged')
    backend.addToken('expired', user.uid, 'expired')
    harness = await startWith(backend)
    const h = harness
    for (const token of ['forged', 'expired', 'never-issued']) {
      const refused = await failure(h.client.create(ROOM_NAME, { ...accountCreate(user, { create: 'x' }), token }))
      expect(refused.code, token).toBe(ERR.auth)
    }
    // The token is user 1's; the player id is user 2's.
    const stolen = await failure(h.client.create(ROOM_NAME, { ...accountCreate(user, { create: 'x' }), playerId: other.playerId }))
    expect(stolen.code).toBe(ERR.auth)
    // An account player id without a token is an impersonation.
    const bare = await failure(
      h.client.create(ROOM_NAME, { v: PROTOCOL_VERSION, playerId: user.playerId, name: 'x', save: null }),
    )
    expect(bare.code).toBe(ERR.auth)
    expect(backend.worldOf(`${user.uid}-0`)).toBeUndefined()
  }, TEST_TIMEOUT_MS)

  it('W-AC-5 refuses the same on join', async () => {
    const backend = new MemoryAccounts()
    const user = await makeUser(backend, 1)
    const other = await makeUser(backend, 2)
    backend.addToken('forged', other.uid, 'forged')
    backend.addToken('expired', other.uid, 'expired')
    harness = await startWith(backend)
    const h = harness
    const room = await createWorld(h, user)
    const code = room.roomId
    for (const token of ['forged', 'expired', 'never-issued']) {
      const refused = await failure(h.client.joinById(code, { ...accountJoin(other), token }))
      expect(refused.code, token).toBe(ERR.auth)
    }
    const stolen = await failure(h.client.joinById(code, { ...accountJoin(other), playerId: user.playerId }))
    expect(stolen.code).toBe(ERR.auth)
    const bare = await failure(h.client.joinById(code, { v: PROTOCOL_VERSION, playerId: other.playerId, name: 'x' }))
    expect(bare.code).toBe(ERR.auth)
    // A good token still gets in afterwards.
    const ok = await h.join(code, 2, accountJoin(other))
    expect(ok.roomId).toBe(code)
  }, TEST_TIMEOUT_MS)

  it('W-AC-5 says cloudDown when the provider cannot be asked', async () => {
    const backend = new MemoryAccounts()
    const user = await makeUser(backend, 1)
    backend.down = true
    harness = await startWith(backend)
    const refused = await failure(harness.client.create(ROOM_NAME, accountCreate(user, { create: 'x' })))
    expect(refused.code).toBe(ERR.cloudDown)
  }, TEST_TIMEOUT_MS)
})

describe('world accounts: limits', () => {
  it('W-AC-6 gives a non-member and an unknown world the same notMember', async () => {
    const backend = new MemoryAccounts()
    const owner = await makeUser(backend, 1)
    const stranger = await makeUser(backend, 2)
    harness = await startWith(backend)
    const h = harness
    const room = await createWorld(h, owner)
    const id = worldSlotIds(owner.uid)[0] ?? ''
    expect((await failure(openWorld(h, stranger, id))).code).toBe(ERR.notMember)
    expect((await failure(openWorld(h, stranger, `nobody-3`))).code).toBe(ERR.notMember)
    expect((await failure(openWorld(h, owner, `${owner.uid}-7`))).code).toBe(ERR.notMember)
    await room.leave(true)
  }, TEST_TIMEOUT_MS)

  it('W-AC-6 says accountsOff when no provider is set up', async () => {
    const backend = new MemoryAccounts()
    const user = await makeUser(backend, 1)
    harness = new Harness()
    await harness.start()
    const refused = await failure(harness.client.create(ROOM_NAME, accountCreate(user, { create: 'x' })))
    expect(refused.code).toBe(ERR.accountsOff)
  }, TEST_TIMEOUT_MS)

  it('W-AC-6 refuses the 11th world with worldLimit', async () => {
    const backend = new MemoryAccounts()
    const user = await makeUser(backend, 1)
    harness = await startWith(backend)
    const h = harness
    for (let i = 0; i < 10; i++) await createWorld(h, user, `World ${i}`)
    expect((await failure(createWorld(h, user, 'One too many'))).code).toBe(ERR.worldLimit)
    expect(await backend.worldsOf(user.uid)).toHaveLength(10)
  }, TEST_TIMEOUT_MS)

  it('W-AC-6 refuses the 13th member with memberLimit, but lets a guest in', async () => {
    const backend = new MemoryAccounts()
    const users = []
    for (let i = 1; i <= MAX_WORLD_MEMBERS + 1; i++) users.push(await makeUser(backend, i))
    const members = users.slice(0, MAX_WORLD_MEMBERS)
    const thirteenth = users[MAX_WORLD_MEMBERS]
    if (thirteenth === undefined) throw new Error('no 13th user')
    const id = `${users[0]?.uid ?? ''}-0`
    backend.putWorld(seedDoc(id, members.map((u) => u.uid), members.map((u) => u.playerId)))
    harness = await startWith(backend)
    const h = harness
    const room = await openWorld(h, users[0] ?? thirteenth, id)
    expect((await failure(h.client.joinById(room.roomId, accountJoin(thirteenth)))).code).toBe(ERR.memberLimit)
    // A player without an account joins by code and is never a member.
    const guest = await h.join(room.roomId, 99)
    expect(guest.roomId).toBe(room.roomId)
    expect(backend.worldOf(id)?.doc.memberUids).toHaveLength(MAX_WORLD_MEMBERS)
    expect(await accountPlayerId(thirteenth.uid)).toBe(thirteenth.playerId)
  }, TEST_TIMEOUT_MS)
})
