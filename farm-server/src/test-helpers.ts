// Shared fixtures for the room tests (not part of the server). Tests boot a real server and use SDK clients.
import { Client } from '@colyseus/sdk'
import type { Room as ClientRoom } from '@colyseus/sdk'
import { advance, createFarm, DEFAULT_SETTINGS, STARTING_GOLD, tileIndex, toSave } from '../../src/farm/engine/index.ts'
import type { FarmSave, FarmState, GameEvent } from '../../src/farm/engine/index.ts'
import { FarmRoomState, MSG, PROTOCOL_VERSION, ROOM_NAME } from '../../src/farm/protocol/index.ts'
import type { CreateOptions, FarmRoomStateType, JoinOptions } from '../../src/farm/protocol/index.ts'
import { startFarmServer } from './server.ts'
import type { FarmServer, FarmServerOptions } from './server.ts'

export const HOST = '127.0.0.1'
export const TEST_TIMEOUT_MS = 20_000
const WAIT_MS = 10_000

export type FarmRoomClient = ClientRoom<unknown, FarmRoomStateType>

/** A valid 32-char lowercase hex player key for test player n. */
export function pkey(n: number): string {
  return n.toString(16).padStart(32, '0')
}

export function createOptions(n: number, name = `Player${n}`, save: FarmSave | null = null): CreateOptions {
  return { v: PROTOCOL_VERSION, playerId: pkey(n), name, save, settings: DEFAULT_SETTINGS, startingGold: STARTING_GOLD }
}

export function joinOptions(n: number, name = `Player${n}`): JoinOptions {
  return { v: PROTOCOL_VERSION, playerId: pkey(n), name }
}

export async function waitFor(what: string, pred: () => boolean, ms = WAIT_MS): Promise<void> {
  const start = Date.now()
  while (!pred()) {
    if (Date.now() - start > ms) throw new Error(`timeout waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 10))
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

/** Rejection of a matchmaking call as `{ code, message }`; throws if it resolved. */
export async function failure(p: Promise<unknown>): Promise<{ code: number; message: string }> {
  try {
    await p
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown }
    return { code: typeof err.code === 'number' ? err.code : -1, message: String(err.message) }
  }
  throw new Error('expected the call to be refused')
}

/** Boots the farm server on a free port and tracks every room so tests can leave them. */
export class Harness {
  server!: FarmServer
  client!: Client
  private rooms: FarmRoomClient[] = []

  async start(options: Partial<FarmServerOptions> = {}): Promise<void> {
    this.server = await startFarmServer({ port: 0, host: HOST, ...options })
    this.client = new Client(`http://${HOST}:${this.server.port}`)
  }

  track(room: FarmRoomClient): FarmRoomClient {
    room.reconnection.enabled = false
    // Without a handler the SDK warns about every server message type; tests that care register their own.
    for (const type of [MSG.events, MSG.snapshot, MSG.ended, MSG.cloud]) room.onMessage(type, () => undefined)
    this.rooms.push(room)
    return room
  }

  async create(n: number, options: CreateOptions = createOptions(n)): Promise<FarmRoomClient> {
    return this.track(await this.client.create(ROOM_NAME, options, FarmRoomState))
  }

  async join(code: string, n: number, options: JoinOptions = joinOptions(n)): Promise<FarmRoomClient> {
    return this.track(await this.client.joinById(code, options, FarmRoomState))
  }

  /** Leaves every tracked room and closes the server. */
  async stop(): Promise<void> {
    await this.leaveAll()
    await this.server.close()
  }

  async leaveAll(): Promise<void> {
    const rooms = this.rooms.splice(0)
    await Promise.all(rooms.map((r) => r.leave(true).catch(() => undefined)))
  }
}

/** True once the synced state holds player n. */
export function hasPlayer(room: FarmRoomClient, n: number): boolean {
  return room.state?.players?.has(pkey(n)) === true
}

export function waitForPlayer(room: FarmRoomClient, n: number): Promise<void> {
  return waitFor(`player ${n} in the synced state`, () => hasPlayer(room, n))
}

/** Collects `events` messages of a client room. */
export function collectEvents(room: FarmRoomClient): GameEvent[] {
  const seen: GameEvent[] = []
  room.onMessage(MSG.events, (m: { events: GameEvent[] }) => {
    seen.push(...m.events)
  })
  return seen
}

/** Sends the act message of the wire protocol. */
export function act(room: FarmRoomClient, seq: number, action: Record<string, unknown>): void {
  room.send(MSG.act, { seq, action })
}

/** Plot key of the soil tile (4, 6), which the tests till and plant. */
export const PLOT_KEY = String(tileIndex(4, 6))

/** A save with a joined host who owns some gold, a tilled plot and a marker item, built through the engine. */
export function makeSave(hostKey: string): FarmSave {
  const state: FarmState = createFarm(12345)
  advance(state, [{ type: 'join', t: 0, playerId: hostKey, name: 'Saved', record: null }], 10)
  state.gold = 777
  state.plots[PLOT_KEY] = { watered: false, crop: null }
  const host = state.players[hostKey]
  if (host === undefined) throw new Error('host did not join')
  host.inventory[10] = { item: 'sunpod', count: 3 }
  return toSave(state)
}

/** Kills the client's socket without a close frame, as a lost connection would (an unclean close). */
export function dropSocket(room: FarmRoomClient): void {
  const transport = room.connection.transport as unknown as { ws: { terminate?: () => void; close(code: number): void } }
  // Node's own WebSocket has no terminate(); any close code other than 4000 (consented) is a drop to the server.
  if (transport.ws.terminate !== undefined) transport.ws.terminate()
  else transport.ws.close(4002)
}

/** Collects `snapshot` messages of a client room. */
export function collectSnapshots(room: FarmRoomClient): { reason: string; save: FarmSave }[] {
  const seen: { reason: string; save: FarmSave }[] = []
  room.onMessage(MSG.snapshot, (m: { reason: string; save: FarmSave }) => {
    seen.push(m)
  })
  return seen
}

/** Resolves with the room's `ended` message and whether the socket then closed. */
export function watchEnd(room: FarmRoomClient): { reason: () => string | null; closed: () => boolean } {
  let reason: string | null = null
  let closed = false
  room.onMessage(MSG.ended, (m: { reason: string }) => {
    reason = m.reason
  })
  room.onLeave(() => {
    closed = true
  })
  return { reason: () => reason, closed: () => closed }
}
