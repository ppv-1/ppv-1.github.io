// Co-op implementation of FarmSession (specs/farm/sync.md rules 12 to 14). Pure apart from the injected
// connector: time comes from `now` and `wallNow`, timers from `RoomConnector.after`, so tests drive it with a
// fake connector and a fake clock.
import { createFarm } from '../engine/index.ts'
import type { FarmSave, FarmState, GameEvent, Player } from '../engine/index.ts'
import {
  buildFarmState,
  normalizeRoomCode,
  parseEndedMessage,
  parseEventsMessage,
  parseSnapshotMessage,
  ERR,
  PROTOCOL_VERSION,
  roomMembers,
} from '../protocol/index.ts'
import type {
  CreateOptions,
  FarmRoomStateType,
  FarmSession,
  JoinOptions,
  LocalAction,
  SessionPhase,
  SessionPlayer,
  SessionStatus,
  StatusReason,
} from '../protocol/index.ts'
import { createClock, observe, serverNow } from './clock.ts'
import { ATTEMPT_TIMEOUT_MS, INTERP_DELAY_MS, SAVE_FLUSH_TIMEOUT_MS } from './constants.ts'
import { classifyError, createConnState, REASON_TEXT, stepConn } from './connection.ts'
import type { ConnEffect, ConnInput, ConnState } from './connection.ts'
import { connectColyseus } from './colyseus-client.ts'
import { createBuffer, pushSample, sampleAt } from './interpolate.ts'
import type { InterpBuffer } from './interpolate.ts'
import { correctionOffset, displayedPosition, predictLocal, prunePending } from './predict.ts'
import type { Offset, PendingMove } from './predict.ts'

/** Close code the server uses when it shuts down (Colyseus). */
const CLOSE_SERVER_SHUTDOWN = 4001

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
  onMessage(type: 'events' | 'snapshot' | 'ended', listener: (payload: unknown) => void): void
  /** Called once when the socket closes, with its close code, for any reason (also after `leave`). */
  onClose(listener: (code: number) => void): void
}

/** The network seam: `connect(url)` of CoopOptions returns one of these. */
export interface RoomConnector {
  /** Resolves when the room is created and joined; rejects with the SDK error. */
  create(options: CreateOptions): Promise<RoomHandle>
  join(code: string, options: JoinOptions): Promise<RoomHandle>
  reconnect(token: string): Promise<RoomHandle>
  /** Runs `fn` once after `ms` real ms. The one timer service, so the session itself stays timer-free. */
  after(ms: number, fn: () => void): void
}

export interface CoopOptions {
  url: string
  playerId: string
  name: string
  role: { kind: 'host'; save: FarmSave | null } | { kind: 'guest'; code: string }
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
  private displayed: Offset | null = null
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
    let move: { dx: -1 | 0 | 1; dy: -1 | 0 | 1 } | null = null
    if (action.type === 'move') {
      if (this.lastMove !== null && this.lastMove.dx === action.dx && this.lastMove.dy === action.dy) return
      this.lastMove = { dx: action.dx, dy: action.dy }
      move = { dx: action.dx, dy: action.dy }
    }
    this.seq += 1
    handle.send('act', { seq: this.seq, action })
    if (move !== null) {
      this.pending.push({ seq: this.seq, dx: move.dx, dy: move.dy, ct: serverNow(this.clock, this.now()) })
    }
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
      canRetry: phase === 'error',
    }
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
    const base = { v: PROTOCOL_VERSION, playerId: this.opts.playerId, name: this.opts.name }
    let promise: Promise<RoomHandle>
    try {
      if (effect === 'reconnect') {
        if (this.token === null) throw new Error('no reconnection token')
        promise = this.connector.reconnect(this.token)
      } else if (role.kind === 'host') {
        promise = this.connector.create({ ...base, save: role.save })
      } else {
        const code = normalizeRoomCode(role.code) ?? role.code
        promise = this.connector.join(code, base)
      }
    } catch (e) {
      promise = Promise.reject(e)
    }
    promise.then(
      (handle) => this.onConnected(id, handle),
      (error: unknown) => this.onConnectFailed(id, error),
    )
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
      this.pending = []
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
      this.displayed = null
      this.offset = { x: 0, y: 0 }
      this.baseMeta = null
    } else {
      const now = serverNow(this.clock, nowReal)
      this.pending = prunePending(this.pending, localSchema.lastSeq, now, this.timeScale)
      this.baseMeta = { lastSeq: localSchema.lastSeq }
      if (this.displayed !== null) {
        const predicted = predictLocal(local, this.pending, base.time, now)
        this.offset = correctionOffset(this.displayed, predicted)
      } else {
        this.offset = { x: 0, y: 0 }
      }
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

    const local = base.players[this.playerId]
    if (local !== undefined && this.baseMeta !== null) {
      const predicted = predictLocal(local, this.pending, base.time, serverNow(this.clock, nowMs))
      const shown = displayedPosition(predicted, this.offset, nowMs - this.patchAt)
      this.displayed = shown
      players[this.playerId] = { ...predicted, x: shown.x, y: shown.y }
    }
    this.current = { ...base, players }
  }
}

export function createCoopSession(options: CoopOptions): FarmSession {
  return new CoopSession(options)
}
