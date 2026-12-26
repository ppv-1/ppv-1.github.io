// Co-op implementation of FarmSession (specs/farm/sync.md rules 12 to 14). Pure apart from the injected
// connector: time comes from `now` and `wallNow`, timers from `RoomConnector.after`, so tests drive it with a
// fake connector and a fake clock.
import { claimedTile, createFarm, tileIndex } from '../engine/index.ts'
import type { FarmSave, FarmState, GameEvent, Player } from '../engine/index.ts'
import {
  buildFarmState,
  ACCOUNT_PROTOCOL_VERSION,
  normalizeRoomCode,
  parseCloudMessage,
  parseEndedMessage,
  parseEventsMessage,
  parseSnapshotMessage,
  ERR,
  PROTOCOL_VERSION,
  roomMembers,
} from '../protocol/index.ts'
import type {
  CloudMessage,
  CloudStatus,
  CreateOptions,
  FarmRoomStateType,
  FarmSession,
  JoinOptions,
  LocalAction,
  SessionPhase,
  SessionPlayer,
  SessionStatus,
  StatusReason,
  WorldChoice,
} from '../protocol/index.ts'
import { createClock, observe, serverNow } from './clock.ts'
import { ATTEMPT_TIMEOUT_MS, INTERP_DELAY_MS, SAVE_FLUSH_TIMEOUT_MS } from './constants.ts'
import { classifyError, createConnState, REASON_TEXT, stepConn } from './connection.ts'
import type { ConnEffect, ConnInput, ConnState } from './connection.ts'
import { connectColyseus } from './colyseus-client.ts'
import { createBuffer, pushSample, sampleAt } from './interpolate.ts'
import type { InterpBuffer } from './interpolate.ts'
import { correctionOffset, displayedPosition, predictLocal, prunePending, withinStep } from './predict.ts'
import type { Offset, PendingMove } from './predict.ts'

/** Close code the server uses when it shuts down (Colyseus). */
const CLOSE_SERVER_SHUTDOWN = 4001
/** Rule 5.1: opens that are followed by a join of a room which has closed by then. */
const MAX_WORLD_OPEN_TRIES = 3

/** One joined room, as the session sees it. The SDK wrapper and the test fake both implement it. */
export interface RoomHandle {
  /** The room code (the room id). */
  readonly code: string
  /** Token for `RoomConnector.reconnect`; read once after joining. */
  readonly reconnectionToken: string
  /** The synced state. Only meaningful once `hasState()` is true. */
  readonly state: FarmRoomStateType
  /** True once the first full state has been decoded. */
  hasState(): boolean
  send(type: 'act' | 'requestSave', payload: unknown): void
  /** Consented leave. Never throws. */
  leave(): void
  /** Called after every decoded state change, including the first. */
  onPatch(listener: () => void): void
  onMessage(type: 'events' | 'snapshot' | 'ended' | 'cloud', listener: (payload: unknown) => void): void
  /** Called once when the socket closes, with its close code, for any reason (also after `leave`). */
  onClose(listener: (code: number) => void): void
}

/** The network seam: `connect(url)` of CoopOptions returns one of these. */
export interface RoomConnector {
  /** Resolves when the room is created and joined; rejects with the SDK error. */
  create(options: CreateOptions): Promise<RoomHandle>
  /**
   * POST to the farm server's world route: resolves with the room code of the saved world (made, opened, or already
   * running); rejects with `{ code, message }` for a refusal, or any other error when the server cannot be reached.
   */
  openWorld(options: CreateOptions): Promise<string>
  join(code: string, options: JoinOptions): Promise<RoomHandle>
  reconnect(token: string): Promise<RoomHandle>
  /** Runs `fn` once after `ms` real ms. The one timer service, so the session itself stays timer-free. */
  after(ms: number, fn: () => void): void
}

export interface CoopOptions {
  url: string
  playerId: string
  name: string
  /** `world`: a signed-in player opens or creates a saved world; the server holds the save, so there is no host. */
  role: { kind: 'host'; save: FarmSave | null } | { kind: 'guest'; code: string } | { kind: 'world'; world: WorldChoice }
  /** Needed when the role makes a new farm (almanac.md rule 14.11); every attempt sends the same. */
  newFarm?: Required<Pick<CreateOptions, 'settings' | 'startingGold'>>
  /** A current id token. Needed for a `world` role, and sent by a signed-in guest; fetched fresh for each attempt. */
  token?(): Promise<string>
  /** Host only; the UI writes its one save. */
  storeSave(save: FarmSave): void
  /** Real ms, default performance.now. */
  now?(): number
  /** Default Date.now, for savedAt. */
  wallNow?(): number
  /** Test seam; default wraps @colyseus/sdk. */
  connect?(url: string): RoomConnector
}

class CoopSession implements FarmSession {
  readonly mode = 'coop'
  readonly playerId: string

  private readonly opts: CoopOptions
  private readonly connector: RoomConnector
  private readonly now: () => number
  private readonly wallNow: () => number
  private readonly isHostRole: boolean

  private conn: ConnState = createConnState()
  private handle: RoomHandle | null = null
  private token: string | null = null
  private readonly abandoned = new WeakSet<RoomHandle>()
  private attemptId = 0
  private attemptStartedAt = 0
  private disposed = false
  private everRunning = false
  private endedReason: StatusReason | null = null
  private roomCode: string | null = null
  private savedAt: number | null = null
  private cloudMsg: CloudMessage | null = null

  private seq = 0
  private lastMove: { dx: number; dy: number } | null = null
  private pending: PendingMove[] = []
  private readonly clock = createClock()
  private timeScale = 1

  private base: FarmState | null = null
  private baseMeta: { lastSeq: number } | null = null
  private members: SessionPlayer[] = []
  private localPresent = false
  private readonly buffers = new Map<string, InterpBuffer>()
  private offset: Offset = { x: 0, y: 0 }
  private patchAt = 0
  /** After a reconnect, the last seq of the old connection: the next patch forgets the moves up to it. */
  private staleSeq = 0
  private current: FarmState
  private readonly events: GameEvent[] = []

  private flushing = false
  private flushDone = false

  constructor(options: CoopOptions) {
    this.opts = options
    this.playerId = options.playerId
    this.now = options.now ?? (() => performance.now())
    this.wallNow = options.wallNow ?? (() => Date.now())
    this.connector = (options.connect ?? connectColyseus)(options.url)
    this.isHostRole = options.role.kind === 'host'
    this.current = createFarm(0)
    this.start()
  }

  // ---- FarmSession ----

  state(): FarmState {
    return this.current
  }

  send(action: LocalAction): void {
    const handle = this.handle
    if (handle === null || this.publicPhase() !== 'running') return
    let move: { dx: -1 | 0 | 1; dy: -1 | 0 | 1; run: boolean } | null = null
    if (action.type === 'move') {
      // Only a repeated stop is noise: a repeated direction starts the walk after a turn (game.md rule 6.6).
      const stop = action.dx === 0 && action.dy === 0
      if (stop && this.lastMove !== null && this.lastMove.dx === 0 && this.lastMove.dy === 0) return
      this.lastMove = { dx: action.dx, dy: action.dy }
      move = { dx: action.dx, dy: action.dy, run: action.run }
    }
    this.seq += 1
    const drawn = move === null ? null : this.drawLocal(this.now())
    if (move === null || drawn === null) {
      handle.send('act', { seq: this.seq, action })
      return
    }
    // Where the player sees the farmer stop or turn; the server may already be one step further (rule 9.7).
    const at = claimedTile(drawn.predicted)
    const tile = tileIndex(at.x, at.y)
    handle.send('act', { seq: this.seq, action, tile })
    this.pending.push({ seq: this.seq, ...move, ct: serverNow(this.clock, this.now()), tile })
  }

  frame(nowMs: number): readonly GameEvent[] {
    if (!this.disposed) {
      this.checkAttemptTimeout(nowMs)
      this.feed({ type: 'tick', now: nowMs })
    }
    this.rebuild(nowMs)
    if (this.events.length === 0) return []
    return this.events.splice(0, this.events.length)
  }

  status(): SessionStatus {
    const phase = this.publicPhase()
    let reasonCode = this.conn.reason
    if (this.conn.phase === 'running' && phase === 'reconnecting') reasonCode = 'reconnecting'
    return {
      phase,
      roomCode: this.roomCode,
      players: this.members,
      reasonCode,
      reason: reasonCode === null ? null : REASON_TEXT[reasonCode],
      savedAt: this.savedAt,
      isHost: this.isHostRole,
      ...this.cloudField(phase),
      canRetry: phase === 'error',
    }
  }

  /** Rule 7.5: the cloud state of a saved world; offline while the connection itself is down. */
  private cloudField(phase: SessionPhase): { cloud: CloudStatus } | Record<string, never> {
    const known = this.cloudMsg
    if (phase === 'reconnecting' && (known !== null || this.opts.role.kind === 'world')) {
      return { cloud: { state: 'offline', at: known?.at ?? null } }
    }
    return known === null ? {} : { cloud: { state: known.state, at: known.at } }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.attemptId += 1
    this.conn = stepConn(this.conn, { type: 'ended', now: this.now(), reason: null }).state
    const handle = this.handle
    if (handle === null) return
    if (this.isHostRole && this.everRunning && this.localPresent) {
      this.flushing = true
      handle.send('requestSave', {})
      this.connector.after(SAVE_FLUSH_TIMEOUT_MS, () => this.finishFlush())
      return
    }
    this.abandon(handle)
  }

  // ---- connection ----

  private start(): void {
    const role = this.opts.role
    if (role.kind === 'guest' && normalizeRoomCode(role.code) === null) {
      // Cannot be a room code: fail like an unknown code, without asking the server.
      this.conn = stepConn(this.conn, { type: 'start', now: this.now() }).state
      this.feed({ type: 'failed', now: this.now(), error: { kind: 'notFound' } })
      return
    }
    this.feed({ type: 'start', now: this.now() })
  }

  /** Steps the machine and runs the effect. */
  private feed(input: ConnInput): void {
    const result = stepConn(this.conn, input)
    this.conn = result.state
    this.runEffect(result.effect, input.now)
  }

  private runEffect(effect: ConnEffect, now: number): void {
    if (effect === null) return
    this.attemptId += 1
    const id = this.attemptId
    this.attemptStartedAt = now
    const role = this.opts.role
    let promise: Promise<RoomHandle>
    try {
      if (effect === 'reconnect') {
        if (this.token === null) throw new Error('no reconnection token')
        promise = this.connector.reconnect(this.token)
      } else if (role.kind === 'world') {
        promise = this.openWorld(id, role.world)
      } else if (role.kind === 'guest' && this.opts.token !== undefined) {
        promise = this.joinSigned(id, normalizeRoomCode(role.code) ?? role.code)
      } else {
        const base = { v: PROTOCOL_VERSION, playerId: this.opts.playerId, name: this.opts.name }
        if (role.kind === 'host') {
          promise = this.connector.create({ ...base, ...this.opts.newFarm, save: role.save })
        } else {
          promise = this.connector.join(normalizeRoomCode(role.code) ?? role.code, base)
        }
      }
    } catch (e) {
      promise = Promise.reject(e)
    }
    promise.then(
      (handle) => this.onConnected(id, handle),
      (error: unknown) => this.onConnectFailed(id, error),
    )
  }

  /** A fresh token for one attempt; a failed fetch counts as unreachable (classifyError sees no close code). */
  private async freshToken(): Promise<string> {
    const get = this.opts.token
    if (get === undefined) throw new Error('no token source')
    return get()
  }

  /** Throws when the attempt was disposed or replaced while a token was being fetched. */
  private async freshTokenFor(id: number): Promise<string> {
    const token = await this.freshToken()
    if (this.disposed || id !== this.attemptId) throw new Error('attempt abandoned')
    return token
  }

  private async joinSigned(id: number, code: string): Promise<RoomHandle> {
    const token = await this.freshTokenFor(id)
    return this.connector.join(code, { v: ACCOUNT_PROTOCOL_VERSION, playerId: this.opts.playerId, name: this.opts.name, token })
  }

  /**
   * Rule 5.1: ask the server for the world's room code (a lost race is an ordinary answer, not an HTTP error), then
   * join that room. A room that closed in between is asked for again, a few times.
   */
  private async openWorld(id: number, world: WorldChoice): Promise<RoomHandle> {
    for (let tries = 1; ; tries += 1) {
      if (this.disposed || id !== this.attemptId) throw new Error('attempt abandoned')
      const token = await this.freshTokenFor(id)
      const common = { v: ACCOUNT_PROTOCOL_VERSION, playerId: this.opts.playerId, name: this.opts.name, token }
      const answer = await this.connector.openWorld({ ...common, ...this.opts.newFarm, save: null, world })
      if (this.disposed || id !== this.attemptId) throw new Error('attempt abandoned')
      const code = normalizeRoomCode(answer)
      if (code === null) throw new Error('the server answered with a bad room code')
      try {
        return await this.connector.join(code, { ...common, token: await this.freshTokenFor(id) })
      } catch (joinError) {
        // The room closed between the two calls: open again, a few times.
        if (classifyError(joinError).kind !== 'notFound' || tries >= MAX_WORLD_OPEN_TRIES) throw joinError
      }
    }
  }

  private checkAttemptTimeout(nowMs: number): void {
    const c = this.conn
    const waiting = c.phase === 'connecting' || c.phase === 'waking' || c.phase === 'reconnecting'
    if (waiting && c.inFlight && nowMs - this.attemptStartedAt >= ATTEMPT_TIMEOUT_MS) {
      this.attemptId += 1
      this.feed({ type: 'failed', now: nowMs, error: { kind: 'unreachable' } })
    }
  }

  private isWaiting(): boolean {
    const c = this.conn
    return (c.phase === 'connecting' || c.phase === 'waking' || c.phase === 'reconnecting') && c.inFlight
  }

  private onConnected(id: number, handle: RoomHandle): void {
    if (this.disposed || id !== this.attemptId || !this.isWaiting()) {
      this.abandon(handle)
      return
    }
    const reconnected = this.conn.phase === 'reconnecting'
    this.handle = handle
    this.token = handle.reconnectionToken
    this.roomCode = handle.code
    if (reconnected) {
      this.staleSeq = this.seq
      this.lastMove = { dx: 0, dy: 0 }
    }
    handle.onPatch(() => {
      if (this.handle === handle) this.onPatch(handle)
    })
    handle.onMessage('events', (raw) => {
      if (this.handle === handle) this.onEvents(raw)
    })
    handle.onMessage('snapshot', (raw) => {
      if (this.handle === handle) this.onSnapshot(raw)
    })
    handle.onMessage('cloud', (raw) => {
      if (this.handle !== handle) return
      const msg = parseCloudMessage(raw)
      if (msg !== null) this.cloudMsg = msg
    })
    handle.onMessage('ended', (raw) => {
      if (this.handle !== handle) return
      const msg = parseEndedMessage(raw)
      if (msg !== null) this.endedReason = msg.reason
    })
    handle.onClose((code) => {
      if (this.handle === handle && !this.abandoned.has(handle)) this.onClosed(code)
    })
    this.feed({ type: 'succeeded', now: this.now() })
    if (handle.hasState()) this.onPatch(handle)
  }

  private onConnectFailed(id: number, error: unknown): void {
    if (this.disposed || id !== this.attemptId || !this.isWaiting()) return
    this.feed({ type: 'failed', now: this.now(), error: classifyError(error) })
  }

  private onClosed(code: number): void {
    if (this.disposed) return
    if (this.endedReason !== null) {
      this.feed({ type: 'ended', now: this.now(), reason: this.endedReason })
    } else if (code === CLOSE_SERVER_SHUTDOWN) {
      this.feed({ type: 'ended', now: this.now(), reason: 'serverShutdown' })
    } else if (code === ERR.duplicate) {
      // Another tab took over this seat; reconnecting would only fail until the give-up window ends.
      this.feed({ type: 'ended', now: this.now(), reason: 'duplicate' })
    } else {
      this.feed({ type: 'dropped', now: this.now() })
    }
  }

  /** Stops listening to a handle and leaves its room. */
  private abandon(handle: RoomHandle): void {
    this.abandoned.add(handle)
    handle.leave()
  }

  private finishFlush(): void {
    if (this.flushDone) return
    this.flushDone = true
    if (this.handle !== null) this.abandon(this.handle)
  }

  // ---- incoming ----

  private onEvents(raw: unknown): void {
    const msg = parseEventsMessage(raw)
    if (msg === null) return
    for (const event of msg.events) {
      if (event.type === 'rejected' && event.playerId !== this.playerId) continue
      this.events.push(event)
    }
  }

  private onSnapshot(raw: unknown): void {
    if (!this.isHostRole) return
    const msg = parseSnapshotMessage(raw)
    if (msg === null) return
    this.opts.storeSave(msg.save)
    this.savedAt = this.wallNow()
    if (this.flushing && msg.reason === 'request') this.finishFlush()
  }

  private onPatch(handle: RoomHandle): void {
    if (this.disposed || !handle.hasState()) return
    const st = handle.state
    const nowReal = this.now()
    // Where a frame drawn right now, before this patch, would show the player.
    const displayed = this.drawLocal(nowReal)?.shown ?? null
    // They may never have reached the server. Forgotten only now, so `displayed` still holds them and the jump eases.
    this.pending = this.pending.filter((p) => p.seq > this.staleSeq)
    const base = buildFarmState(st)
    this.timeScale = st.timeScale > 0 ? st.timeScale : 1
    observe(this.clock, base.time, nowReal, this.timeScale)
    this.base = base
    this.members = roomMembers(st).map((m) => ({ ...m, isLocal: m.id === this.playerId }))

    const localSchema = st.players.get(this.playerId)
    const local = base.players[this.playerId]
    this.localPresent = localSchema !== undefined && local !== undefined
    if (this.localPresent) this.everRunning = true

    // Remote samples; a player who left loses the buffer.
    for (const id of [...this.buffers.keys()]) if (base.players[id] === undefined) this.buffers.delete(id)
    for (const id of Object.keys(base.players)) {
      if (id === this.playerId) continue
      const p = base.players[id] as Player
      let buffer = this.buffers.get(id)
      if (buffer === undefined) {
        buffer = createBuffer()
        this.buffers.set(id, buffer)
      }
      pushSample(buffer, { time: base.time, x: p.x, y: p.y, facing: p.facing })
    }

    if (local === undefined || localSchema === undefined) {
      this.offset = { x: 0, y: 0 }
      this.baseMeta = null
    } else {
      const now = serverNow(this.clock, nowReal)
      this.pending = prunePending(this.pending, localSchema.lastSeq, now, this.timeScale)
      this.baseMeta = { lastSeq: localSchema.lastSeq }
      if (displayed !== null) {
        const predicted = predictLocal(local, this.pending, base.time, now, this.othersIn(base), base)
        this.offset = correctionOffset(displayed, predicted)
      } else {
        this.offset = { x: 0, y: 0 }
      }
      // Both positions are of this moment. Against the last frame's position, the walk since that frame would count as
      // an error, and at a low frame rate the player would be shown a large part of a tile behind.
      this.patchAt = nowReal
    }
  }

  // ---- state for drawing ----

  private publicPhase(): SessionPhase {
    switch (this.conn.phase) {
      case 'idle':
        return 'connecting'
      case 'running':
        if (this.localPresent) return 'running'
        return this.everRunning ? 'reconnecting' : 'connecting'
      default:
        return this.conn.phase
    }
  }

  private othersIn(base: FarmState): Player[] {
    return Object.values(base.players).filter((p) => p.id !== this.playerId)
  }

  /** The local player at `nowMs` from the last patch: predicted, and shown with what is left of the correction. */
  private drawLocal(nowMs: number): { predicted: Player; shown: Offset } | null {
    const base = this.base
    const local = base?.players[this.playerId]
    if (base === null || local === undefined || this.baseMeta === null) return null
    const predicted = predictLocal(local, this.pending, base.time, serverNow(this.clock, nowMs), this.othersIn(base), base)
    return { predicted, shown: withinStep(predicted, displayedPosition(predicted, this.offset, nowMs - this.patchAt)) }
  }

  private rebuild(nowMs: number): void {
    const base = this.base
    if (base === null) return
    const players: Record<string, Player> = { ...base.players }
    const render = serverNow(this.clock, nowMs) - INTERP_DELAY_MS * this.timeScale

    for (const id of Object.keys(players)) {
      if (id === this.playerId) continue
      const buffer = this.buffers.get(id)
      const at = buffer === undefined ? null : sampleAt(buffer, render)
      if (at !== null) players[id] = { ...(players[id] as Player), x: at.x, y: at.y, facing: at.facing }
    }

    const local = this.drawLocal(nowMs)
    if (local !== null) players[this.playerId] = { ...local.predicted, x: local.shown.x, y: local.shown.y }
    this.current = { ...base, players }
  }
}

export function createCoopSession(options: CoopOptions): FarmSession {
  return new CoopSession(options)
}
