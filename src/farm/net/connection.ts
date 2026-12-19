// Connection state machine, error classes and user texts (specs/farm/sync.md rule 14). Pure: no timers, no clock.
import { ERR } from '../protocol/index.ts'
import type { StatusReason } from '../protocol/index.ts'
import {
  CONNECT_TIMEOUT_MS,
  RECONNECT_GIVE_UP_MS,
  RETRY_DELAYS_MS,
  WAKING_AFTER_MS,
} from './constants.ts'

export type ConnPhase = 'idle' | 'connecting' | 'waking' | 'running' | 'reconnecting' | 'ended' | 'error'

export interface ConnState {
  phase: ConnPhase
  /** Real ms when the current connecting or reconnecting run began. */
  since: number
  attempt: number
  /** True while an attempt is outstanding and its result is awaited. */
  inFlight: boolean
  retryAt: number | null
  reason: StatusReason | null
}

export type ConnError =
  | { kind: 'unreachable' }
  | {
      kind:
        | 'full'
        | 'notFound'
        | 'version'
        | 'badSave'
        | 'duplicate'
        | 'auth'
        | 'notMember'
        | 'accountsOff'
        | 'worldLimit'
        | 'memberLimit'
        | 'newerSave'
        | 'cloudDown'
        | 'unknown'
    }

export type ConnInput =
  | { type: 'start'; now: number }
  | { type: 'tick'; now: number }
  | { type: 'succeeded'; now: number }
  | { type: 'failed'; now: number; error: ConnError }
  | { type: 'dropped'; now: number }
  | { type: 'ended'; now: number; reason: StatusReason | null }

export type ConnEffect = 'attempt' | 'reconnect' | null

export const REASON_TEXT: Readonly<Record<StatusReason, string>> = {
  waking: 'Waking the farm server. This can take a minute.',
  reconnecting: 'Connection lost. Reconnecting\u2026',
  full: 'That farm is full (4 of 4).',
  notFound: 'No farm has that code. Check it and try again.',
  version: 'This page is out of date. Reload it to play co-op.',
  badSave: 'Your save could not be opened for co-op.',
  duplicate: 'You are already on this farm in another tab.',
  timeout: 'The farm server did not answer. Try again in a minute.',
  lost: 'The connection to the farm was lost.',
  hostLeft: 'The host left, so the farm closed.',
  serverShutdown: 'The farm server restarted.',
  serverError: 'The farm closed after a server error.',
  auth: 'Your sign-in was not accepted. Sign out, sign in and try again.',
  notMember: 'You are not a member of that world.',
  accountsOff: 'The farm server has no cloud saves right now. Sign out to play co-op without one.',
  worldLimit: 'All 10 world places of your account are in use.',
  memberLimit: 'That world already has 12 members.',
  newerSave: 'This world was saved by a newer version of Tillwick. Reload the page. The save is untouched.',
  cloudDown: 'The cloud save could not be reached. Try again in a minute.',
  worldLost: 'Another farm server took over this world. Open it again to go on.',
  unknown: 'Something went wrong joining the farm.',
}

export function createConnState(): ConnState {
  return { phase: 'idle', since: 0, attempt: 0, inFlight: false, retryAt: null, reason: null }
}

function retryDelay(attempt: number): number {
  const last = RETRY_DELAYS_MS.length - 1
  return RETRY_DELAYS_MS[Math.min(Math.max(attempt - 1, 0), last)] ?? 0
}

type Result = { state: ConnState; effect: ConnEffect }

function done(state: ConnState, effect: ConnEffect = null): Result {
  return { state, effect }
}

/** One transition. Never mutates `s`. */
export function stepConn(s: ConnState, input: ConnInput): Result {
  if (s.phase === 'ended' || s.phase === 'error') return done(s)
  if (input.type === 'ended') return done({ ...s, phase: 'ended', inFlight: false, retryAt: null, reason: input.reason })

  switch (s.phase) {
    case 'idle':
      if (input.type === 'start') {
        return done({ phase: 'connecting', since: input.now, attempt: 1, inFlight: true, retryAt: null, reason: null }, 'attempt')
      }
      return done(s)
    case 'connecting':
    case 'waking':
      return stepConnecting(s, input)
    case 'running':
      if (input.type === 'dropped') {
        return done(
          { phase: 'reconnecting', since: input.now, attempt: 1, inFlight: true, retryAt: null, reason: 'reconnecting' },
          'reconnect',
        )
      }
      return done(s)
    case 'reconnecting':
      return stepReconnecting(s, input)
  }
}

function fail(s: ConnState, reason: StatusReason): ConnState {
  return { ...s, phase: 'error', inFlight: false, retryAt: null, reason }
}

function stepConnecting(s: ConnState, input: ConnInput): Result {
  switch (input.type) {
    case 'succeeded':
      if (!s.inFlight) return done(s)
      return done({ ...s, phase: 'running', inFlight: false, retryAt: null, reason: null })
    case 'failed': {
      if (!s.inFlight) return done(s)
      if (input.error.kind !== 'unreachable') return done(fail(s, input.error.kind))
      const delay = retryDelay(s.attempt)
      if (input.now + delay - s.since < CONNECT_TIMEOUT_MS) {
        return done({ ...s, inFlight: false, retryAt: input.now + delay })
      }
      return done(fail(s, 'timeout'))
    }
    case 'tick': {
      if (input.now - s.since >= CONNECT_TIMEOUT_MS) return done(fail(s, 'timeout'))
      let next = s
      if (next.phase === 'connecting' && input.now - next.since >= WAKING_AFTER_MS) {
        next = { ...next, phase: 'waking', reason: 'waking' }
      }
      if (next.retryAt !== null && next.retryAt <= input.now && !next.inFlight) {
        return done({ ...next, attempt: next.attempt + 1, inFlight: true, retryAt: null }, 'attempt')
      }
      return done(next)
    }
    default:
      return done(s)
  }
}

function stepReconnecting(s: ConnState, input: ConnInput): Result {
  switch (input.type) {
    case 'succeeded':
      if (!s.inFlight) return done(s)
      return done({ ...s, phase: 'running', inFlight: false, retryAt: null, reason: null })
    case 'failed': {
      if (!s.inFlight) return done(s)
      if (input.error.kind === 'unreachable') {
        const delay = retryDelay(s.attempt)
        if (input.now + delay - s.since < RECONNECT_GIVE_UP_MS) {
          return done({ ...s, inFlight: false, retryAt: input.now + delay })
        }
      }
      return done(fail(s, 'lost'))
    }
    case 'tick':
      if (input.now - s.since >= RECONNECT_GIVE_UP_MS) return done(fail(s, 'lost'))
      if (s.retryAt !== null && s.retryAt <= input.now && !s.inFlight) {
        return done({ ...s, attempt: s.attempt + 1, inFlight: true, retryAt: null }, 'reconnect')
      }
      return done(s)
    default:
      return done(s)
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/** Maps what the SDK throws (a MatchMakeError, a network error, ...) to a ConnError (rule 14.2). */
export function classifyError(e: unknown): ConnError {
  const code = isRecord(e) && typeof e.code === 'number' ? e.code : null
  if (code === null || code === 0) return { kind: 'unreachable' }
  const message = isRecord(e) && typeof e.message === 'string' ? e.message : ''
  if (code === 522) {
    if (message.includes('locked')) return { kind: 'full' }
    if (message.includes('not found')) return { kind: 'notFound' }
    return { kind: 'unknown' }
  }
  if (code === ERR.version) return { kind: 'version' }
  if (code === ERR.badSave) return { kind: 'badSave' }
  if (code === ERR.duplicate) return { kind: 'duplicate' }
  if (code === ERR.full) return { kind: 'full' }
  // Another server process holds the world for up to one lease; asking again later works (accounts.md rule 5.3).
  if (code === ERR.worldBusy) return { kind: 'unreachable' }
  if (code === ERR.auth) return { kind: 'auth' }
  if (code === ERR.notMember) return { kind: 'notMember' }
  if (code === ERR.accountsOff) return { kind: 'accountsOff' }
  if (code === ERR.worldLimit) return { kind: 'worldLimit' }
  if (code === ERR.memberLimit) return { kind: 'memberLimit' }
  if (code === ERR.newerSave) return { kind: 'newerSave' }
  if (code === ERR.cloudDown) return { kind: 'cloudDown' }
  if (code >= 4100 && code <= 4199) return { kind: 'unknown' }
  if (code >= 500 && code <= 599) return { kind: 'unreachable' }
  return { kind: 'unknown' }
}
