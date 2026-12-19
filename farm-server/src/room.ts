// The authoritative farm room (specs/farm/sync.md rules 4, 8 to 10, 13.1, 15). One Colyseus room per farm.
// Runs on Node type stripping: no decorators, no parameter properties.
import crypto from 'node:crypto'
import { Room, ServerError, matchMaker } from '@colyseus/core'
import type { Client } from '@colyseus/core'
import {
  MAX_PLAYERS,
  createFarm,
  fromSave,
  playerIds,
  toSave,
} from '../../src/farm/engine/index.ts'
import type { FarmSave, FarmState, GameEvent, Intent } from '../../src/farm/engine/index.ts'
import {
  ERR,
  FarmRoomState,
  MAX_CODE_TRIES,
  MAX_KNOWN_KEYS,
  MAX_SAVE_RECORDS,
  MAX_SEQ,
  MAX_TIME_SCALE,
  MSG,
  PATCH_RATE_MS,
  RECONNECT_WINDOW_S,
  SIM_INTERVAL_MS,
  SNAPSHOT_INTERVAL_MS,
  applyToSchema,
  makeRoomCode,
  parseActMessage,
  parseCreateOptions,
  parseJoinOptions,
  pruneSave,
  toIntent,
} from '../../src/farm/protocol/index.ts'
import type {
  EndedReason,
  ErrCode,
  FarmRoomStateType,
  MemberMeta,
  SnapshotReason,
} from '../../src/farm/protocol/index.ts'
import { allow, createRateLimiter } from './rate-limit.ts'
import type { RateLimiter } from './rate-limit.ts'
import { createStepClock, runStep } from './step.ts'
import type { QueueEntry, StepClock } from './step.ts'

export interface RoomConfig {
  timeScale: number
  /** Real ms, monotonic. */
  now: () => number
  reconnectWindowS: number
  snapshotIntervalMs: number
  recordLog: boolean
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  timeScale: 1,
  now: () => performance.now(),
  reconnectWindowS: RECONNECT_WINDOW_S,
  snapshotIntervalMs: SNAPSHOT_INTERVAL_MS,
  recordLog: false,
}

/** Time scale from the option, else FARM_TIME_SCALE, else 1 (rule 13.1). */
export function resolveTimeScale(option: number | undefined, env: string | undefined): number {
  if (option !== undefined) {
    if (!Number.isInteger(option) || option < 1 || option > MAX_TIME_SCALE) {
      throw new RangeError(`timeScale must be an integer 1..${MAX_TIME_SCALE}, got ${String(option)}`)
    }
    return option
  }
  if (env !== undefined && /^\d+$/.test(env)) {
    const n = Number(env)
    if (n >= 1 && n <= MAX_TIME_SCALE) return n
  }
  return 1
}

const ERR_TEXT: Record<ErrCode, string> = {
  [ERR.version]: 'protocol version mismatch',
  [ERR.badOptions]: 'bad options',
  [ERR.badSave]: 'the save is not valid',
  [ERR.duplicate]: 'that player is already on this farm',
  [ERR.noCode]: 'could not make a room code',
  [ERR.closing]: 'the farm is closing',
  [ERR.full]: 'this farm is full',
}

function reject(code: ErrCode): ServerError {
  return new ServerError(code, ERR_TEXT[code])
}

interface MoveVector {
  dx: -1 | 0 | 1
  dy: -1 | 0 | 1
}

interface Member {
  key: string
  sessionId: string
  connected: boolean
  /** Ack: highest seq processed by a step. */
  lastSeq: number
  /** Highest seq received on this connection (rule 9.2c). */
  lastReceived: number
  limiter: RateLimiter
  /** Newest move the limiter refused; the step applies it so a refused stop cannot leave the player walking (rule 9.6). */
  deferredMove: MoveVector | null
  /** A leave is queued; the member is removed after the step that applies it. */
  leaving: boolean
}

function newMember(key: string, sessionId: string): Member {
  return { key, sessionId, connected: true, lastSeq: 0, lastReceived: 0, limiter: createRateLimiter(), deferredMove: null, leaving: false }
}

function readableSeq(message: unknown, above: number): number | null {
  if (typeof message !== 'object' || message === null) return null
  const seq = (message as { seq?: unknown }).seq
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq <= above || seq > MAX_SEQ) return null
  return seq
}

// maxClients stays unlimited: Colyseus counts a dropped connection's reserved seat, which a takeover never frees,
// so onJoin enforces MAX_PLAYERS on members instead (rule 8.2, 8.3).
export class FarmRoom extends Room<{ state: FarmRoomStateType }> {
  /** Replaced by the subclass that startFarmServer defines. */
  config: RoomConfig = DEFAULT_ROOM_CONFIG

  private farm: FarmState = createFarm(0)
  private stepClock: StepClock = createStepClock(0, 0, 1)
  private queue: QueueEntry[] = []
  private members = new Map<string, Member>()
  private hostId = ''
  private log: Intent[] = []
  /** Real ms each absent player was last on the farm, for snapshot pruning. */
  private lastSeen = new Map<string, number>()
  private lastSnapshot = 0
  private dirty = false
  private closing = false

  async onCreate(options: unknown): Promise<void> {
    const parsed = parseCreateOptions(options)
    if (typeof parsed === 'number') throw reject(parsed)

    let code: string | null = null
    for (let tries = 0; tries < MAX_CODE_TRIES && code === null; tries++) {
      const candidate = makeRoomCode((n) => crypto.randomInt(n))
      if (!(await matchMaker.getRoomById(candidate))) code = candidate
    }
    if (code === null) throw reject(ERR.noCode)
    this.roomId = code
    await this.setPrivate(true)

    let farm: FarmState | null
    if (parsed.save === null) farm = createFarm(crypto.randomInt(0, 2 ** 32))
    else farm = fromSave(parsed.save)
    if (farm === null) throw reject(ERR.badSave)
    this.farm = farm
    this.hostId = parsed.playerId

    const now = this.config.now()
    this.stepClock = createStepClock(now, farm.time, this.config.timeScale)
    this.lastSnapshot = now
    this.state = new FarmRoomState()
    applyToSchema(farm, this.roomMeta(), this.state)

    this.setPatchRate(PATCH_RATE_MS)
    this.setSimulationInterval(() => this.step(), SIM_INTERVAL_MS)
    this.onMessage('*', (client, type, message) => this.onAnyMessage(client, type, message))
  }

  onJoin(client: Client, options: unknown): void {
    const parsed = parseJoinOptions(options)
    if (typeof parsed === 'number') throw reject(parsed)
    const key = parsed.playerId
    const existing = this.members.get(key)
    if (existing !== undefined && !existing.leaving) {
      if (existing.connected) throw reject(ERR.duplicate)
      // Takeover of a dropped seat (rule 8.3): same engine player, fresh connection counters.
      existing.sessionId = client.sessionId
      existing.connected = true
      existing.lastSeq = 0
      existing.lastReceived = 0
      existing.limiter = createRateLimiter()
      existing.deferredMove = null
      this.queue = this.queue.filter((e) => e.playerId !== key || e.seq === 0)
      this.dirty = true
      return
    }
    let present = 0
    for (const m of this.members.values()) if (!m.leaving) present++
    if (present >= MAX_PLAYERS) throw reject(ERR.full)
    // Rule 8.5: bound what the room remembers. Members include joins queued but not yet applied.
    if (existing === undefined && !Object.hasOwn(this.farm.absent, key) && this.knownKeys() >= MAX_KNOWN_KEYS) {
      throw reject(ERR.full)
    }
    this.lastSeen.delete(key)
    this.members.set(key, newMember(key, client.sessionId))
    this.queue.push({ playerId: key, seq: 0, intent: { type: 'join', t: 0, playerId: key, name: parsed.name, record: null } })
    this.dirty = true
  }

  /** Unclean close: hold the seat for the reconnect window (rule 15.1). */
  async onDrop(client: Client): Promise<void> {
    const member = this.memberOf(client.sessionId)
    if (member === undefined || member.leaving) return
    member.connected = false
    member.deferredMove = null
    this.dirty = true
    if (this.farm.players[member.key]?.asleep === false) {
      this.queue.push({ playerId: member.key, seq: 0, intent: { type: 'move', t: 0, playerId: member.key, dx: 0, dy: 0 } })
    }
    try {
      await this.allowReconnection(client, this.config.reconnectWindowS)
    } catch {
      this.depart(client.sessionId)
      return
    }
    if (this.closing) return
    if (member.sessionId !== client.sessionId) {
      // The seat was taken over while this window was open: end the stale connection so it holds no seat (N-AC-31).
      client.leave(ERR.duplicate, ERR_TEXT[ERR.duplicate])
      return
    }
    if (member.leaving) return
    member.connected = true
    this.dirty = true
    if (member.key === this.hostId) this.sendSnapshot('reconnect')
  }

  onLeave(client: Client): void {
    this.depart(client.sessionId)
  }

  onBeforeShutdown(): void {
    this.closing = true
    super.onBeforeShutdown()
  }

  /** Test and tooling view: a copy of the farm, the recorded intents and the host. */
  inspect(): { state: FarmState; log: readonly Intent[]; hostId: string; lastSeenCount: number } {
    return { state: structuredClone(this.farm), log: this.log.slice(), hostId: this.hostId, lastSeenCount: this.lastSeen.size }
  }

  /** Keys the room keeps a record of: members (queued joins and leaves included) plus absent records. */
  private knownKeys(): number {
    const keys = new Set(this.members.keys())
    for (const id of Object.keys(this.farm.absent)) keys.add(id)
    return keys.size
  }

  private memberOf(sessionId: string): Member | undefined {
    for (const m of this.members.values()) if (m.sessionId === sessionId) return m
    return undefined
  }

  private sendTo(member: Member, type: string, payload: unknown): void {
    this.clients.getById(member.sessionId)?.send(type, payload)
  }

  private roomMeta(): { hostId: string; timeScale: number; members: Record<string, MemberMeta> } {
    const members: Record<string, MemberMeta> = {}
    for (const m of this.members.values()) members[m.key] = { connected: m.connected, lastSeq: m.lastSeq }
    return { hostId: this.hostId, timeScale: this.config.timeScale, members }
  }

  /** Rule 9.2, in order: rate limit, type, parse, stale seq, queue. */
  private onAnyMessage(client: Client, type: string | number, message: unknown): void {
    const member = this.memberOf(client.sessionId)
    if (member === undefined || member.leaving) return
    const allowed = allow(member.limiter, this.config.now())
    const drop = (): void => {
      const seq = readableSeq(message, member.lastReceived)
      if (seq === null) return
      member.lastReceived = seq
      this.queue.push({ playerId: member.key, seq, intent: null })
    }
    if (!allowed) {
      // A move is state: keep the newest refused vector so the step can still apply it (rule 9.6).
      if (type === MSG.act) {
        const refused = parseActMessage(message)
        if (refused !== null && refused.action.type === 'move' && refused.seq > member.lastReceived) {
          member.deferredMove = { dx: refused.action.dx, dy: refused.action.dy }
        }
      }
      return drop()
    }
    if (type === MSG.requestSave) {
      if (member.key === this.hostId) this.sendSnapshot('request')
      return
    }
    if (type !== MSG.act) return drop()
    const act = parseActMessage(message)
    if (act === null) return drop()
    if (act.seq <= member.lastReceived) return
    member.lastReceived = act.seq
    if (act.action.type === 'move') member.deferredMove = null
    this.queue.push({ playerId: member.key, seq: act.seq, intent: toIntent(act.action, member.key, 0) })
  }

  /** A member is gone for good: consented leave or expired window (rule 15.2, 15.3). Idempotent. */
  private depart(sessionId: string): void {
    if (this.closing) return
    const member = this.memberOf(sessionId)
    if (member === undefined || member.leaving) return
    member.leaving = true
    member.connected = false
    member.deferredMove = null
    this.lastSeen.set(member.key, this.config.now())
    if (member.key === this.hostId) {
      this.endRoom('hostLeft')
      return
    }
    this.queue.push({ playerId: member.key, seq: 0, intent: { type: 'leave', t: 0, playerId: member.key } })
    this.dirty = true
  }

  private endRoom(reason: EndedReason): void {
    this.closing = true
    this.broadcast(MSG.ended, { reason })
    this.disconnect().catch(() => undefined)
  }

  private step(): void {
    if (this.closing) return
    const now = this.config.now()
    for (const m of this.members.values()) {
      if (m.deferredMove === null) continue
      this.queue.push({ playerId: m.key, seq: 0, intent: { type: 'move', t: 0, playerId: m.key, ...m.deferredMove } })
      m.deferredMove = null
    }
    let result: ReturnType<typeof runStep>
    try {
      result = runStep(this.farm, this.stepClock, this.queue, now)
    } catch (err) {
      console.error('farm step failed', err)
      this.endRoom('serverError')
      return
    }
    if (result.advanced) {
      for (const [key, seq] of result.acks) {
        const m = this.members.get(key)
        if (m !== undefined && seq > m.lastSeq) m.lastSeq = seq
      }
      if (this.config.recordLog) this.log.push(...result.intents)
      for (const m of [...this.members.values()]) if (m.leaving) this.members.delete(m.key)
    }
    if (result.advanced || this.dirty) {
      applyToSchema(this.farm, this.roomMeta(), this.state)
      this.dirty = false
    }
    if (result.events.length > 0) {
      this.sendEvents(result.events)
      if (result.events.some((e) => e.type === 'dayEnded') && this.sendSnapshot('dayEnd')) this.lastSnapshot = now
    }
    if (now - this.lastSnapshot >= this.config.snapshotIntervalMs && this.sendSnapshot('interval')) this.lastSnapshot = now
  }

  /** Rule 10.1: each connected member gets the step's events, `rejected` only for its own player. */
  private sendEvents(events: GameEvent[]): void {
    const t = this.farm.time
    for (const m of this.members.values()) {
      if (!m.connected) continue
      const mine = events.filter((e) => e.type !== 'rejected' || e.playerId === m.key)
      if (mine.length > 0) this.sendTo(m, MSG.events, { t, events: mine })
    }
  }

  /** Rule 15.4: present players first, then the host, then absent ones by last seen (latest first), then the rest. */
  private snapshot(): FarmSave {
    const keep: string[] = playerIds(this.farm)
    const seen = new Set(keep)
    const add = (id: string): void => {
      if (!seen.has(id)) {
        seen.add(id)
        keep.push(id)
      }
    }
    add(this.hostId)
    const absent = Object.keys(this.farm.absent).sort()
    const known = absent.filter((id) => this.lastSeen.has(id))
    known.sort((a, b) => (this.lastSeen.get(b) ?? 0) - (this.lastSeen.get(a) ?? 0) || (a < b ? -1 : 1))
    for (const id of known) add(id)
    for (const id of absent) add(id)
    return pruneSave(toSave(this.farm), keep, MAX_SAVE_RECORDS)
  }

  /** True if the host was connected and got it. */
  private sendSnapshot(reason: SnapshotReason): boolean {
    const host = this.members.get(this.hostId)
    if (host === undefined || !host.connected) return false
    this.sendTo(host, MSG.snapshot, { reason, save: this.snapshot() })
    return true
  }
}

/** A FarmRoom subclass carrying its configuration; Colyseus builds rooms from a class, not an instance. */
export function configuredRoom(config: RoomConfig): typeof FarmRoom {
  class ConfiguredFarmRoom extends FarmRoom {
    config = config
  }
  return ConfiguredFarmRoom
}
