// The authoritative farm room (specs/farm/sync.md rules 4, 8 to 10, 13.1, 15). One Colyseus room per farm.
// Runs on Node type stripping: no decorators, no parameter properties.
import crypto from 'node:crypto'
import { Room, ServerError, matchMaker } from '@colyseus/core'
import type { Client } from '@colyseus/core'
import {
  MAX_PLAYERS,
  PING_COOLDOWN_MS,
  createFarm,
  fromSave,
  playerIds,
  sealTallies,
  toSave,
} from '../../src/farm/engine/index.ts'
import type { FarmSave, FarmState, GameEvent, Intent } from '../../src/farm/engine/index.ts'
import {
  ERR,
  FarmRoomState,
  MAX_CODE_TRIES,
  MAX_KNOWN_KEYS,
  MAX_SAVE_CHARS,
  MAX_SAVE_RECORDS,
  MAX_SEQ,
  MAX_TIME_SCALE,
  MAX_WORLD_GUEST_RECORDS,
  MAX_WORLD_MEMBERS,
  MSG,
  NO_LINE,
  RECONNECT_WINDOW_S,
  SIM_INTERVAL_MS,
  SNAPSHOT_INTERVAL_MS,
  WORLD_SAVE_INTERVAL_MS,
  WORLD_SAVE_RETRY_MS,
  accountPlayerId,
  applyToSchema,
  encodeFacing,
  makeRoomCode,
  parseActMessage,
  parseCreateOptions,
  parseJoinOptions,
  pruneSave,
  pruneWorldSave,
  readSaveText,
  toIntent,
} from '../../src/farm/protocol/index.ts'
import type {
  CloudMessage,
  CreateOptions,
  EndedReason,
  ErrCode,
  FarmRoomStateType,
  JoinOptions,
  MemberMeta,
  SnapshotReason,
  WorldDoc,
  WorldMember,
} from '../../src/farm/protocol/index.ts'
import { removeMemberFromDoc } from './accounts/members.ts'
import type { AccountsBackend, OpenResult } from './accounts/types.ts'
import { allow, createRateLimiter } from './rate-limit.ts'
import type { RateLimiter } from './rate-limit.ts'
import { createStepClock, runStep } from './step.ts'
import type { QueueEntry, StepBack, StepClock } from './step.ts'
import { WorldRegistry, WorldSession } from './world-session.ts'
import type { WorldEntry, WorldHandle } from './world-session.ts'

/** Real ms between two `requestSave` messages a member gets served: each one builds and queues the whole save. */
export const SAVE_REQUEST_COOLDOWN_MS = 1000
/** Real ms the last write of a closing world room may take (accounts.md rule 6.2). */
const CLOSE_WRITE_MS = 4000
/** Real ms between tries of that write. */
const CLOSE_RETRY_MS = 250

export interface RoomConfig {
  timeScale: number
  /** Real ms, monotonic. */
  now: () => number
  reconnectWindowS: number
  snapshotIntervalMs: number
  recordLog: boolean
  /** Null: accounts are off. */
  accounts: AccountsBackend | null
  /** Running worlds of this server process. */
  registry: WorldRegistry
  worldSaveIntervalMs: number
  worldSaveRetryMs: number
  closeWriteMs: number
  closeRetryMs: number
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  timeScale: 1,
  now: () => performance.now(),
  reconnectWindowS: RECONNECT_WINDOW_S,
  snapshotIntervalMs: SNAPSHOT_INTERVAL_MS,
  recordLog: false,
  accounts: null,
  registry: new WorldRegistry(),
  worldSaveIntervalMs: WORLD_SAVE_INTERVAL_MS,
  worldSaveRetryMs: WORLD_SAVE_RETRY_MS,
  closeWriteMs: CLOSE_WRITE_MS,
  closeRetryMs: CLOSE_RETRY_MS,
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
  [ERR.auth]: 'sign-in was refused',
  [ERR.notMember]: 'you are not a member of that world',
  [ERR.worldOpen]: 'the world is already running',
  [ERR.worldBusy]: 'the world is in use on another server',
  [ERR.accountsOff]: 'accounts are not set up on this server',
  [ERR.worldLimit]: 'you own the most worlds an account can',
  [ERR.memberLimit]: 'this world has the most members it can',
  [ERR.newerSave]: 'the world was saved by a newer version of the game',
  [ERR.cloudDown]: 'the account service did not answer',
}

function reject(code: ErrCode): ServerError {
  return new ServerError(code, ERR_TEXT[code])
}

interface MoveVector {
  dx: -1 | 0 | 1
  dy: -1 | 0 | 1
  run: boolean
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
  /** Real ms of the last ping this member got through (rule 7.2). */
  lastPingAt: number
  /** Real ms of the last `requestSave` served. */
  lastSaveRequestAt: number
  /** A leave is queued; the member is removed after the step that applies it. */
  leaving: boolean
  /** The signed-in account, or null for a guest. */
  uid: string | null
  /** The account was deleted: the connection is closed and no seat is held for it. */
  evicted: boolean
}

function newMember(key: string, sessionId: string, uid: string | null): Member {
  return { key, sessionId, connected: true, lastSeq: 0, lastReceived: 0, limiter: createRateLimiter(), deferredMove: null, lastPingAt: -Infinity, lastSaveRequestAt: -Infinity, leaving: false, uid, evicted: false }
}

/** The state of a room that runs a saved world (accounts.md rules 5 to 7). */
interface WorldRuntime {
  id: string
  name: string
  ownerUid: string
  memberUids: string[]
  members: Record<string, WorldMember>
  /** Engine player ids of accounts that were deleted: their records are not written again. */
  removed: Set<string>
  session: WorldSession
  entry: WorldEntry
  claim: ReturnType<WorldRegistry['claim']>
  /** The world is being deleted: no last write. */
  abandoned: boolean
  /** Set once the final write and release have started. */
  finishing: Promise<void> | null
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
  private backs: StepBack[] = []
  /** Real ms each absent player was last on the farm, for snapshot pruning. */
  private lastSeen = new Map<string, number>()
  private lastSnapshot = 0
  private dirty = false
  private closing = false
  /** Set for a room that runs a saved world. */
  private world: WorldRuntime | null = null
  /** Sessions that still get their `cloud` message (sent at the next step, after the join completed). */
  private cloudPending = new Set<string>()

  async onCreate(options: unknown): Promise<void> {
    const parsed = parseCreateOptions(options)
    if (typeof parsed === 'number') throw reject(parsed)

    let farm: FarmState | null
    if (parsed.world !== undefined) {
      // Colyseus arms a one-shot dispose timer when the room is made; a slow open must not trip it (the room would be
      // disposed while still opening, with nothing to write, and never again).
      this.autoDispose = false
      farm = await this.openWorldRoom(parsed, parsed.world)
    } else {
      this.roomId = await this.drawCode()
      await this.setPrivate(true)
      if (parsed.save === null) farm = createFarm(crypto.randomInt(0, 2 ** 32), parsed.settings, parsed.startingGold)
      else farm = fromSave(parsed.save)
      if (farm === null) throw reject(ERR.badSave)
      this.hostId = parsed.playerId
    }
    this.farm = farm

    const now = this.config.now()
    this.stepClock = createStepClock(now, farm.time, this.config.timeScale)
    this.lastSnapshot = now
    this.state = new FarmRoomState()
    applyToSchema(farm, this.roomMeta(), this.state)

    this.setSimulationInterval(() => {
      this.step()
      // Sent by the step itself: a patch timer of its own holds each result back for up to a whole interval.
      if (!this.closing) this.broadcastPatch()
    }, SIM_INTERVAL_MS)
    this.patchRate = null
    this.onMessage('*', (client, type, message) => this.onAnyMessage(client, type, message))
    // After Colyseus has listed the room, so a waiting opener that is told the code can join it at once.
    const world = this.world
    if (world !== null) {
      this.autoDispose = true
      setImmediate(() => world.claim.finishOpen(this.handle()))
    }
  }

  private async drawCode(): Promise<string> {
    for (let tries = 0; tries < MAX_CODE_TRIES; tries++) {
      const candidate = makeRoomCode((n) => crypto.randomInt(n))
      if (!(await matchMaker.getRoomById(candidate))) return candidate
    }
    throw reject(ERR.noCode)
  }

  /** The account behind a token (rule 4.3), or null for a player without one. Throws a ServerError. */
  private async authenticate(parsed: JoinOptions): Promise<string | null> {
    if (parsed.token === undefined) return null
    const backend = this.config.accounts
    if (backend === null) throw reject(ERR.accountsOff)
    let who: { uid: string } | null
    try {
      who = await backend.verify(parsed.token)
    } catch {
      throw reject(ERR.cloudDown)
    }
    if (who === null) throw reject(ERR.auth)
    if ((await accountPlayerId(who.uid)) !== parsed.playerId) throw reject(ERR.auth)
    // Being deleted, or already gone (rule 8).
    if (this.config.registry.refused(who.uid)) throw reject(ERR.auth)
    return who.uid
  }

  /** Verifies a joining player (rule 4.4). The result carries the account for onJoin. */
  async onAuth(_client: Client, options: unknown): Promise<{ uid: string | null }> {
    const parsed = parseJoinOptions(options)
    if (typeof parsed === 'number') throw reject(parsed)
    const uid = await this.authenticate(parsed)
    // A join that was still being verified when the room started to close must not get a seat (accounts.md rule 6.2).
    if (this.world !== null && this.closing) throw reject(ERR.closing)
    return { uid }
  }

  /**
   * Verifies the opener, takes the world (registry, then lease), reads its save and sets up the write loop. Everything
   * it takes is given back when it throws.
   */
  private async openWorldRoom(parsed: CreateOptions, choice: NonNullable<CreateOptions['world']>): Promise<FarmState> {
    const backend = this.config.accounts
    const uid = await this.authenticate(parsed)
    if (uid === null || backend === null || parsed.token === undefined) throw reject(ERR.auth)
    const registry = this.config.registry
    // Checked and marked without an await in between: a deletion either refuses this open or waits for it.
    if (registry.refused(uid)) throw reject(ERR.auth)
    const opened = registry.beginOpen(uid)
    const holder = crypto.randomUUID()
    let claim: ReturnType<WorldRegistry['claim']> | null = null
    let leased: string | null = null
    let settleCreate: ((worldId: string | null) => void) | null = null
    let openId: string | null = 'open' in choice ? choice.open : null
    let tried = false
    try {
      if ('create' in choice) {
        // The same create tried again (a lost answer) opens the world the first try made (rule 5.1). Remembered
        // before any await, so two retries at once share one create.
        const mapKey = `${uid}:${choice.key}`
        for (;;) {
          const prior = registry.priorCreate(mapKey)
          if (prior === undefined) break
          openId = await prior
          if (openId !== null) break
        }
        if (openId === null) settleCreate = registry.rememberCreate(mapKey)
      }
      let doc: WorldDoc
      let farm: FarmState
      if (openId !== null) {
        // One room per world (rule 5.3). No await between the last look at the registry and the claim.
        for (;;) {
          const existing = registry.get(openId)
          if (existing === undefined) break
          if (existing.closing !== null) await existing.closing.promise
          else if (existing.room === null) await existing.opening
          else if (!existing.room.isMember(uid)) throw reject(ERR.notMember)
          else throw new ServerError(ERR.worldOpen, existing.room.code)
        }
        claim = registry.claim(openId)
        let state: FarmState | null = null
        let failure: ErrCode | null = null
        let result: OpenResult
        try {
          tried = true
          result = await backend.openWorld({
            worldId: openId,
            uid,
            holder,
            check: (d) => {
              const read = readSaveText(d.save)
              if (read.kind === 'corrupt') failure = ERR.badSave
              else if (read.kind === 'newer') failure = ERR.newerSave
              else state = read.state
              return failure
            },
          })
        } catch {
          throw reject(ERR.cloudDown)
        }
        if (result.kind === 'refused') throw reject(result.code)
        leased = result.doc.id
        doc = result.doc
        if (state === null) throw reject(ERR.badSave)
        farm = state
      } else if ('create' in choice) {
        farm = createFarm(crypto.randomInt(0, 2 ** 32), parsed.settings, parsed.startingGold)
        let made: OpenResult
        try {
          made = await backend.createWorld({
            uid,
            playerId: parsed.playerId,
            memberName: parsed.name,
            name: choice.create,
            save: JSON.stringify(toSave(farm)),
            holder,
            createId: `create-${choice.key}`,
          })
        } catch {
          throw reject(ERR.cloudDown)
        }
        if (made.kind === 'refused') throw reject(made.code)
        leased = made.doc.id
        doc = made.doc
        settleCreate?.(doc.id)
        settleCreate = null
        claim = registry.claim(doc.id)
      } else {
        throw reject(ERR.badOptions)
      }
      this.roomId = await this.drawCode()
      await this.setPrivate(true)
      this.hostId = ''
      const taken = claim
      const entry = taken.entry
      const session = new WorldSession({
        backend,
        worldId: doc.id,
        holder,
        rev: doc.rev,
        savedAt: doc.updatedAt,
        now: this.config.now(),
        timing: { intervalMs: this.config.worldSaveIntervalMs, retryMs: this.config.worldSaveRetryMs, closeWriteMs: this.config.closeWriteMs, closeRetryMs: this.config.closeRetryMs },
        host: {
          build: () => ({ ownerUid: w.ownerUid, memberUids: [...w.memberUids], members: structuredClone(w.members), save: this.worldSaveText() }),
          onState: () => this.broadcastCloud(),
          onLost: () => this.endRoom('worldLost'),
        },
      })
      const w: WorldRuntime = {
        id: doc.id,
        name: doc.name,
        ownerUid: doc.ownerUid,
        memberUids: [...doc.memberUids],
        members: structuredClone(doc.members),
        removed: new Set(),
        session,
        entry,
        abandoned: false,
        finishing: null,
        claim: {
          ...taken,
          finishOpen: (room) => {
            taken.finishOpen(room)
            opened()
          },
        },
      }
      this.world = w
      return farm
    } catch (err) {
      this.world = null
      settleCreate?.(null)
      if (claim !== null) claim.abort()
      // An answer that never came may still have taken the lease; giving it back does nothing when it is not ours.
      const give = leased ?? (tried ? openId : null)
      if (give !== null) await backend.releaseWorld(give, holder).catch(() => undefined)
      opened()
      throw err
    }
  }

  private handle(): WorldHandle {
    return {
      code: this.roomId,
      isMember: (uid) => this.world?.memberUids.includes(uid) === true,
      evictAccount: (uid) => this.evictAccount(uid),
    }
  }

  onJoin(client: Client, options: unknown): void {
    if (this.world !== null && this.closing) throw reject(ERR.closing)
    this.joinMember(client, options)
    if (this.world !== null) this.cloudPending.add(client.sessionId)
  }

  private joinMember(client: Client, options: unknown): void {
    const parsed = parseJoinOptions(options)
    if (typeof parsed === 'number') throw reject(parsed)
    const key = parsed.playerId
    const uid = (client.auth as { uid?: string | null } | undefined)?.uid ?? null
    if (uid !== null && this.config.registry.refused(uid)) throw reject(ERR.auth)
    // An account deleted from this world stays out, also of a seat it dropped, until the account itself is gone (rule 8).
    if (this.world !== null && this.world.removed.has(key)) throw reject(ERR.notMember)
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
    const world = this.world
    const newUid = world !== null && uid !== null && !world.memberUids.includes(uid) ? uid : null
    if (world !== null && newUid !== null && world.memberUids.length >= MAX_WORLD_MEMBERS) throw reject(ERR.memberLimit)
    let present = 0
    for (const m of this.members.values()) if (!m.leaving) present++
    if (present >= MAX_PLAYERS) throw reject(ERR.full)
    // Rule 8.5: bound what the room remembers. Members include joins queued but not yet applied.
    const knownLimit = world === null ? MAX_KNOWN_KEYS : MAX_WORLD_MEMBERS + MAX_KNOWN_KEYS
    if (existing === undefined && !Object.hasOwn(this.farm.absent, key) && this.knownKeys() >= knownLimit) {
      throw reject(ERR.full)
    }
    if (world !== null && newUid !== null) {
      // Rule 5.5: a new member is written at once.
      world.memberUids.push(newUid)
      world.members[newUid] = { playerId: key, name: parsed.name }
      world.session.requestWrite()
    }
    this.lastSeen.delete(key)
    this.members.set(key, newMember(key, client.sessionId, uid))
    this.queue.push({ playerId: key, seq: 0, intent: { type: 'join', t: 0, playerId: key, name: parsed.name, record: null } })
    this.dirty = true
  }

  /** Unclean close: hold the seat for the reconnect window (rule 15.1). */
  async onDrop(client: Client): Promise<void> {
    const member = this.memberOf(client.sessionId)
    if (member === undefined || member.leaving) return
    if (member.evicted) {
      this.depart(client.sessionId)
      return
    }
    member.connected = false
    member.deferredMove = null
    this.dirty = true
    if (this.farm.players[member.key]?.asleep === false) {
      this.queue.push({ playerId: member.key, seq: 0, intent: { type: 'move', t: 0, playerId: member.key, dx: 0, dy: 0, run: false } })
    }
    try {
      await this.allowReconnection(client, this.config.reconnectWindowS)
    } catch {
      this.depart(client.sessionId)
      return
    }
    if (this.closing) return
    if (member.evicted) {
      // The account was deleted while this seat was held: it does not come back (rule 8).
      this.depart(client.sessionId)
      client.leave(ERR.notMember, ERR_TEXT[ERR.notMember])
      return
    }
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
    void this.finishWorld()
    super.onBeforeShutdown()
  }

  /** Colyseus awaits this on dispose and on shutdown; the write itself may have started long before (finishWorld). */
  async onDispose(): Promise<void> {
    this.closing = true
    await this.finishWorld()
  }

  /**
   * The final write and the release of the lease (rule 6.2), started as soon as the room closes, not when Colyseus gets
   * round to disposing it: a join still in progress or a seat nobody took holds the dispose back. Idempotent.
   */
  private finishWorld(): Promise<void> {
    const world = this.world
    if (world === null) return Promise.resolve()
    world.finishing ??= (async () => {
      this.markClosing()
      try {
        await world.session.finish(!world.abandoned)
      } finally {
        this.config.registry.finishClose(world.entry)
      }
    })()
    return world.finishing
  }

  /** From here a new opener waits for this room's close instead of being sent to it. */
  private markClosing(): void {
    if (this.world !== null) this.config.registry.beginClose(this.world.entry)
  }

  /** Rule 8, for a world that runs: the account's client leaves, the member and the record go, the others play on. */
  private async evictAccount(uid: string): Promise<'removed' | 'ended' | 'failed'> {
    const world = this.world
    if (world === null) return 'removed'
    // Also when it is no longer a member here: the removal may still be unsaved (a repeated request).
    if (!world.memberUids.includes(uid)) return (await world.session.writeNow(this.config.now())) ? 'removed' : 'failed'
    const leaving = world.members[uid]
    const next = removeMemberFromDoc(this.worldDoc(), uid)
    if (leaving !== undefined) world.removed.add(leaving.playerId)
    if (next === null) {
      world.abandoned = true
      this.endRoom('worldLost')
      return 'ended'
    }
    world.memberUids = next.memberUids
    world.members = next.members
    world.ownerUid = next.ownerUid
    for (const m of this.members.values()) {
      if (m.uid !== uid) continue
      m.evicted = true
      this.clients.getById(m.sessionId)?.leave(ERR.notMember, ERR_TEXT[ERR.notMember])
    }
    return (await world.session.writeNow(this.config.now())) ? 'removed' : 'failed'
  }

  private worldDoc(): WorldDoc {
    const w = this.world
    if (w === null) throw new Error('not a world room')
    return {
      id: w.id,
      kind: 'coop',
      name: w.name,
      ownerUid: w.ownerUid,
      memberUids: [...w.memberUids],
      members: structuredClone(w.members),
      rev: 0,
      writer: '',
      updatedAt: 0,
      save: this.worldSaveText(),
    }
  }

  /** Rule 6.6: every member's record, plus the most recently seen players without an account. */
  private worldSaveText(): string {
    const w = this.world
    const memberKeys = new Set<string>()
    if (w !== null) for (const m of Object.values(w.members)) memberKeys.add(m.playerId)
    const guests: string[] = []
    const seen = new Set<string>()
    const add = (id: string): void => {
      if (seen.has(id) || memberKeys.has(id) || w?.removed.has(id) === true) return
      seen.add(id)
      guests.push(id)
    }
    for (const id of playerIds(this.farm)) add(id)
    const absent = Object.keys(this.farm.absent).sort()
    const known = absent.filter((id) => this.lastSeen.has(id))
    known.sort((a, b) => (this.lastSeen.get(b) ?? 0) - (this.lastSeen.get(a) ?? 0) || (a < b ? -1 : 1))
    for (const id of known) add(id)
    for (const id of absent) add(id)
    return JSON.stringify(pruneWorldSave(toSave(this.farm), memberKeys, guests, MAX_WORLD_GUEST_RECORDS))
  }

  /** True when the farm passes through its own save format and back. */
  private farmRoundTrips(): boolean {
    try {
      return fromSave(toSave(this.farm)) !== null
    } catch {
      return false
    }
  }

  private cloudMessage(): CloudMessage {
    const session = this.world?.session
    return { state: session?.state ?? 'saved', at: session?.at ?? null }
  }

  private broadcastCloud(): void {
    const message = this.cloudMessage()
    for (const m of this.members.values()) if (m.connected) this.sendTo(m, MSG.cloud, message)
  }

  /** Test and tooling view: a copy of the farm, the recorded intents and steps taken back, and the host. */
  inspect(): { state: FarmState; log: readonly Intent[]; backs: readonly StepBack[]; hostId: string; lastSeenCount: number } {
    return { state: structuredClone(this.farm), log: this.log.slice(), backs: this.backs.slice(), hostId: this.hostId, lastSeenCount: this.lastSeen.size }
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
          member.deferredMove = { dx: refused.action.dx, dy: refused.action.dy, run: refused.action.run }
        }
      }
      return drop()
    }
    if (type === MSG.requestSave) {
      const now = this.config.now()
      if (member.key === this.hostId && now - member.lastSaveRequestAt >= SAVE_REQUEST_COOLDOWN_MS) {
        member.lastSaveRequestAt = now
        this.sendSnapshot('request')
      }
      return
    }
    if (type !== MSG.act) return drop()
    const act = parseActMessage(message)
    if (act === null) return drop()
    if (act.seq <= member.lastReceived) return
    if (act.action.type === 'ping') {
      // The client waits the whole cooldown; half of it leaves room for network jitter.
      const now = this.config.now()
      if (now - member.lastPingAt < PING_COOLDOWN_MS / 2) return drop()
      member.lastPingAt = now
    }
    member.lastReceived = act.seq
    if (act.action.type === 'move') member.deferredMove = null
    this.queue.push({ playerId: member.key, seq: act.seq, at: this.config.now(), tile: act.tile, intent: toIntent(act.action, member.key, 0) })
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
    void this.finishWorld()
    this.broadcast(MSG.ended, { reason })
    this.disconnect().catch(() => undefined)
  }

  private step(): void {
    if (this.closing) return
    const now = this.config.now()
    const world = this.world
    if (world !== null) {
      for (const id of this.cloudPending) {
        const m = this.memberOf(id)
        if (m !== undefined) this.sendTo(m, MSG.cloud, this.cloudMessage())
      }
      this.cloudPending.clear()
      let anyone = false
      for (const m of this.members.values()) if (m.connected && !m.leaving) anyone = true
      if (!anyone) {
        // Rule 7.2: the farm stands still. Re-basing means no time passes for the return; queued intents wait.
        this.stepClock.baseReal = now
        this.stepClock.baseGame = this.farm.time
        world.session.tick(now)
        return
      }
    }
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
      // A state the engine threw on may be half changed: the last write must not replace a good save with it.
      if (world !== null && !this.farmRoundTrips()) world.abandoned = true
      this.endRoom('serverError')
      return
    }
    if (result.advanced) {
      for (const [key, seq] of result.acks) {
        const m = this.members.get(key)
        if (m !== undefined && seq > m.lastSeq) m.lastSeq = seq
      }
      if (this.config.recordLog) {
        this.log.push(...result.intents)
        this.backs.push(...result.backs)
      }
      for (const m of [...this.members.values()]) if (m.leaving) this.members.delete(m.key)
    }
    // A full sync walks every plot, chest and log entry (several ms on a big farm), so only when more than
    // walking can have happened.
    if (this.dirty || result.events.length > 0 || result.intents.some((i) => i.type !== 'move')) {
      applyToSchema(this.farm, this.roomMeta(), this.state)
      this.dirty = false
    } else if (result.advanced) this.applyMotion()
    if (result.events.length > 0) {
      this.sendEvents(result.events)
      if (result.events.some((e) => e.type === 'dayEnded')) {
        if (world !== null) world.session.requestWrite()
        else if (this.sendSnapshot('dayEnd')) this.lastSnapshot = now
      }
    }
    if (world !== null) world.session.tick(now)
    else if (now - this.lastSnapshot >= this.config.snapshotIntervalMs && this.sendSnapshot('interval')) this.lastSnapshot = now
  }

  /**
   * All a step with no event and no intent but moves can have changed (engine `runTick`): the clocks, where each player
   * is and heads, the line a move takes out of the water, and the acks. The rest changes only with an event.
   */
  private applyMotion(): void {
    // Assigns only what differs, so an unchanged field records no change in the patch.
    const put = <T, K extends keyof T>(target: T, key: K, value: T[K]): void => {
      if (target[key] !== value) target[key] = value
    }
    put(this.state, 'time', this.farm.time)
    put(this.state, 'clockMs', this.farm.clockMs)
    for (const player of Object.values(this.farm.players)) {
      const target = this.state.players.get(player.id)
      if (target === undefined) continue
      put(target, 'x', player.x)
      put(target, 'y', player.y)
      put(target, 'facing', encodeFacing(player.facing))
      put(target, 'moveX', player.moveX)
      put(target, 'moveY', player.moveY)
      put(target, 'run', player.run)
      put(target, 'lineX', player.line?.tx ?? NO_LINE)
      put(target, 'lineY', player.line?.ty ?? 0)
      put(target, 'biteAt', player.line?.biteAt ?? 0)
      put(target, 'lastSeq', this.members.get(player.id)?.lastSeq ?? 0)
    }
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
    return pruneSave(sealTallies(toSave(this.farm)), keep, MAX_SAVE_RECORDS)
  }

  /** True if the host was connected and got it. */
  private sendSnapshot(reason: SnapshotReason): boolean {
    const host = this.members.get(this.hostId)
    if (host === undefined || !host.connected) return false
    // A host that stops reading must not fill the process's memory: with a whole save still unsent, send no more.
    const socket = this.clients.getById(host.sessionId)?.ref as { bufferedAmount?: number } | undefined
    if ((socket?.bufferedAmount ?? 0) > MAX_SAVE_CHARS) return false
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
