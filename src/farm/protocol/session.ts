// The one interface the UI and renderer drive, solo or co-op (specs/farm/sync.md rule 12). Types only.
import type { FarmState, GameEvent, Intent, JoinIntent, LeaveIntent } from '../engine/index.ts'

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** Every intent except join and leave, without t and playerId. */
export type LocalAction = DistributiveOmit<Exclude<Intent, JoinIntent | LeaveIntent>, 't' | 'playerId'>

export type SessionPhase = 'connecting' | 'waking' | 'running' | 'reconnecting' | 'ended' | 'error'

export type StatusReason =
  | 'waking'
  | 'reconnecting'
  | 'full'
  | 'notFound'
  | 'version'
  | 'badSave'
  | 'duplicate'
  | 'timeout'
  | 'lost'
  | 'hostLeft'
  | 'serverShutdown'
  | 'serverError'
  | 'auth'
  | 'notMember'
  | 'accountsOff'
  | 'worldLimit'
  | 'memberLimit'
  | 'newerSave'
  | 'cloudDown'
  | 'worldLost'
  | 'unknown'

/** How the cloud copy of a saved world stands (specs/farm/accounts.md rule 7.5). */
export interface CloudStatus {
  state: 'saved' | 'saving' | 'offline' | 'failed' | 'conflict'
  /** Wall-clock ms of the last good cloud write, or null. */ at: number | null
}

export interface SessionPlayer {
  id: string
  name: string
  connected: boolean
  isHost: boolean
  isLocal: boolean
}

export interface SessionStatus {
  phase: SessionPhase
  /** Room code in co-op once known; null in solo. */ roomCode: string | null
  /** Present players, ascending id. */ players: readonly SessionPlayer[]
  /** Machine reason, or null. */ reasonCode: StatusReason | null
  /** User-facing text of reasonCode (rule 14), or null. */ reason: string | null
  /** Date.now() ms when this browser last wrote its save, or null. */ savedAt: number | null
  isHost: boolean
  /** Only for a saved world: the state of its cloud copy. */ cloud?: CloudStatus
  /** True in phase 'error': the UI may offer Retry (call the factory again). */ canRetry: boolean
}

export interface FarmSession {
  readonly mode: 'solo' | 'coop'
  /** The local player's id (the stable player key). */
  readonly playerId: string
  /** Current state to draw; callers never mutate it. In co-op the local player is predicted. */
  state(): FarmState
  /** Queue an action of the local player; the session adds `t` and `playerId`. */
  send(action: LocalAction): void
  /** Advance to real time `nowMs`; returns the engine events since the last call. */
  frame(nowMs: number): readonly GameEvent[]
  /** Lifecycle and connection status for the HUD. */
  status(): SessionStatus
  /** Stop loops, close sockets, flush the save. Idempotent. */
  dispose(): void
}
