// Shared fixtures for the saved-world tests (not part of the server): a memory provider, signed-in clients, and a
// restart that keeps the provider's data.
import { randomBytes } from 'node:crypto'
import { DEFAULT_SETTINGS, STARTING_GOLD } from '../../src/farm/engine/index.ts'
import { FarmRoomState, ACCOUNT_PROTOCOL_VERSION, MSG, ROOM_NAME, accountPlayerId } from '../../src/farm/protocol/index.ts'
import type { CloudMessage, CreateOptions, JoinOptions, WorldChoice } from '../../src/farm/protocol/index.ts'
import type { MemoryAccounts } from './accounts/memory.ts'
import { Harness, waitFor } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'
import type { FarmServerOptions } from './server.ts'

/** Short timers so a test never waits for the real 60 s. */
export const FAST_WORLD: Partial<FarmServerOptions> = { worldSaveIntervalMs: 250, worldSaveRetryMs: 150, closeWriteMs: 800 }

export interface TestUser {
  uid: string
  token: string
  playerId: string
  name: string
}

export async function makeUser(backend: MemoryAccounts, n: number): Promise<TestUser> {
  const uid = `user${n}`
  const token = `token-${n}`
  backend.addToken(token, uid)
  return { uid, token, playerId: await accountPlayerId(uid), name: `Farmer${n}` }
}

/** A create without a key gets a new random one, as a client's first try would. */
export function accountCreate(user: TestUser, choice: WorldChoice | { create: string }): CreateOptions {
  const world: WorldChoice = 'create' in choice && !('key' in choice) ? { create: choice.create, key: randomBytes(16).toString('hex') } : (choice as WorldChoice)
  return { v: ACCOUNT_PROTOCOL_VERSION, playerId: user.playerId, name: user.name, save: null, token: user.token, world, settings: DEFAULT_SETTINGS, startingGold: STARTING_GOLD }
}

export function accountJoin(user: TestUser): JoinOptions {
  return { v: ACCOUNT_PROTOCOL_VERSION, playerId: user.playerId, name: user.name, token: user.token }
}

export async function createWorld(h: Harness, user: TestUser, name = 'Our farm'): Promise<FarmRoomClient> {
  return h.track(await h.client.create(ROOM_NAME, accountCreate(user, { create: name }), FarmRoomState))
}

export async function openWorld(h: Harness, user: TestUser, id: string): Promise<FarmRoomClient> {
  return h.track(await h.client.create(ROOM_NAME, accountCreate(user, { open: id }), FarmRoomState))
}

/** Records the `cloud` messages of a client room. */
export function collectCloud(room: FarmRoomClient): CloudMessage[] {
  const seen: CloudMessage[] = []
  room.onMessage(MSG.cloud, (m: CloudMessage) => {
    seen.push(m)
  })
  return seen
}

/** A server over the provider; `stop()` closes it. A second call with the same backend data is a restart. */
export async function startWith(backend: MemoryAccounts, extra: Partial<FarmServerOptions> = {}): Promise<Harness> {
  const h = new Harness()
  await h.start({ accounts: backend, ...FAST_WORLD, ...extra })
  return h
}

/** The first message of a type, or a timeout. */
export async function waitForMessage<T>(room: FarmRoomClient, type: string, ms = 5000): Promise<T> {
  let got: { value: T } | null = null
  room.onMessage(type, (m: T) => {
    got ??= { value: m }
  })
  await waitFor(`message ${type}`, () => got !== null, ms)
  return (got as unknown as { value: T }).value
}
