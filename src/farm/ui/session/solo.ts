// The solo FarmSession (specs/farm/ui.md rule 3): a fixed-step accumulator over the farm engine,
// with pause reasons, a time scale for tests, and the autosave policy. It never reads a clock:
// the shell passes real time into `frame`, and `wallNow` is read only to stamp `savedAt`.
import { advance, createFarm, fromSave, TICK_MS, toSave } from '../../engine/index.ts'
import type { FarmSave, FarmState, GameEvent, Intent } from '../../engine/index.ts'
import type { CloudStatus, FarmSession, LocalAction, SessionStatus } from '../../protocol/session.ts'
import type { SaveStore } from '../storage.ts'

export const MAX_FRAME_MS = 250
export const MAX_CHUNK_MS = 1000
export const MIN_TIME_SCALE = 1
export const MAX_TIME_SCALE = 1000
export const AUTOSAVE_INTERVAL_MS = 60000

export type PauseReason = 'menu' | 'summary' | 'hidden'

export interface SoloOptions {
  playerId: string
  name: string
  start: { kind: 'new'; seed: number } | { kind: 'save'; save: FarmSave }
  /** Only `write` is used: a saved world passes its own sink. */
  store: Pick<SaveStore, 'write'>
  /** Only for a saved world (accounts.md rule 7.5): put into status().cloud. */
  cloud?(): CloudStatus
  nowMs: number
  /** Default Date.now; only for status().savedAt. */
  wallNow?(): number
}

export interface SoloSession extends FarmSession {
  readonly mode: 'solo'
  setPaused(reason: PauseReason, paused: boolean): void
  isPaused(): boolean
  /** RangeError unless an integer MIN_TIME_SCALE..MAX_TIME_SCALE. */
  setTimeScale(n: number): void
  timeScale(): number
  /** True when written. */
  saveNow(): boolean
  /** True after a failed write until the next good one. */
  saveFailed(): boolean
  /** Every intent passed to advance, for replay tests. */
  log(): readonly Intent[]
}

const NO_EVENTS: readonly GameEvent[] = Object.freeze([])

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

export function createSoloSession(options: SoloOptions): SoloSession {
  const { playerId, name, store } = options
  const wallNow = options.wallNow ?? Date.now
  let state: FarmState
  if (options.start.kind === 'new') {
    state = createFarm(options.start.seed)
  } else {
    const loaded = fromSave(options.start.save)
    if (loaded === null) throw new RangeError('createSoloSession needs a valid save')
    state = loaded
  }

  // The record is null so a saved record is restored from `absent` (game.md 13.2).
  let pending: Intent[] = [{ type: 'join', t: state.time, playerId, name, record: null }]
  const log: Intent[] = []
  const reasons = new Set<PauseReason>()
  let lastNow = options.nowMs
  let acc = 0
  let scale = MIN_TIME_SCALE
  let failed = false
  let savedAt: number | null = null
  let sinceSaveMs = 0
  let disposed = false

  function writeSave(): boolean {
    sinceSaveMs = 0
    let ok: boolean
    try {
      ok = store.write(toSave(state))
    } catch {
      ok = false
    }
    failed = !ok
    if (ok) savedAt = wallNow()
    return ok
  }

  function frame(nowMs: number): readonly GameEvent[] {
    if (disposed) return NO_EVENTS
    const gap = nowMs - lastNow
    let delta = Number.isFinite(gap) ? clamp(gap, 0, MAX_FRAME_MS) : 0
    if (Number.isFinite(nowMs)) lastNow = nowMs
    if (reasons.size > 0) delta = 0
    acc += delta * scale

    let events: GameEvent[] | null = null
    let dayEnded = false
    while (acc >= TICK_MS) {
      const chunk = Math.min(Math.floor(acc / TICK_MS) * TICK_MS, MAX_CHUNK_MS)
      const intents = pending
      pending = []
      const out = advance(state, intents, state.time + chunk)
      for (const intent of intents) log.push(intent)
      acc -= chunk
      if (out.length > 0) {
        if (events === null) events = []
        for (const event of out) events.push(event)
      }
      if (out.some((event) => event.type === 'dayEnded')) {
        dayEnded = true
        break
      }
    }

    if (dayEnded) {
      // A high time scale must never run past the summary (ui.md assumption 4).
      reasons.add('summary')
      acc = 0
      writeSave()
    } else if (delta > 0) {
      sinceSaveMs += delta
      if (sinceSaveMs >= AUTOSAVE_INTERVAL_MS) writeSave()
    }
    return events ?? NO_EVENTS
  }

  function status(): SessionStatus {
    const player = state.players[playerId]
    return {
      phase: disposed ? 'ended' : 'running',
      roomCode: null,
      players: [{ id: playerId, name: player?.name ?? name, connected: true, isHost: true, isLocal: true }],
      reasonCode: null,
      reason: null,
      savedAt,
      isHost: true,
      ...(options.cloud === undefined ? {} : { cloud: options.cloud() }),
      canRetry: false,
    }
  }

  return {
    mode: 'solo',
    playerId,
    state: () => state,
    send(action: LocalAction): void {
      if (disposed) return
      // state.time is a tick multiple, so the intent applies at the next tick and t never decreases.
      pending.push({ ...action, t: state.time, playerId } as Intent)
    },
    frame,
    status,
    dispose(): void {
      if (disposed) return
      writeSave()
      disposed = true
    },
    setPaused(reason: PauseReason, paused: boolean): void {
      if (disposed) return
      if (!paused) {
        reasons.delete(reason)
        return
      }
      const wasSet = reasons.has(reason)
      reasons.add(reason)
      if (reason === 'menu' && !wasSet) writeSave()
    },
    isPaused: () => reasons.size > 0,
    setTimeScale(n: number): void {
      if (!Number.isInteger(n) || n < MIN_TIME_SCALE || n > MAX_TIME_SCALE) {
        throw new RangeError(`time scale must be an integer ${MIN_TIME_SCALE}..${MAX_TIME_SCALE}`)
      }
      if (disposed) return
      scale = n
    },
    timeScale: () => scale,
    saveNow(): boolean {
      if (disposed) return false
      return writeSave()
    },
    saveFailed: () => failed,
    log: () => log,
  }
}
