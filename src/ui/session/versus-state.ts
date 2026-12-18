// Versus session phases and texts (specs/versus.md rules 1 to 3, 7 and 8) as a pure reducer.
// No socket, no timer, no React: the controller (versus.ts) feeds it server frames and local facts.
import type { PlayerInfo, ErrorCode, ResultReason, ServerMessage, Slot } from '../../net/protocol.ts'
import {
  CLOSE_BAD_VERSION,
  CLOSE_IDLE,
  CLOSE_RATE_LIMIT,
  CLOSE_TOO_MANY_INVALID,
} from '../../net/protocol.ts'
import { canJoinCode, normalizeJoinCode } from '../join-code.ts'

export type VersusPhase = 'connecting' | 'entry' | 'waiting' | 'lobby' | 'countdown' | 'playing' | 'result' | 'error'

export interface VersusError {
  message: string
  /** Retry makes sense only when the server could not be reached. */
  canRetry: boolean
}

export interface VersusState {
  phase: VersusPhase
  you: Slot | null
  code: string | null
  players: readonly [PlayerInfo | null, PlayerInfo | null]
  /** True from `result` until `start` or leave (rule 1.2); the result block is shown in every room phase. */
  showResult: boolean
  result: { winner: Slot; reason: ResultReason } | null
  /** Text of a no-room, room-full or server-full error, shown over the entry form. */
  entryError: string | null
  error: VersusError | null
  /** The local game topped out; waiting for the server's `result`. */
  waitingForResult: boolean
  leaveOpen: boolean
}

export type VersusAction =
  | { type: 'connect' }
  | { type: 'server'; msg: ServerMessage }
  | { type: 'closed'; code: number; url: string }
  | { type: 'attempt' }
  | { type: 'playingBegan' }
  | { type: 'localTopOut' }
  | { type: 'leaveDialog'; open: boolean }

export const INITIAL_VERSUS_STATE: VersusState = {
  phase: 'connecting',
  you: null,
  code: null,
  players: [null, null],
  showResult: false,
  result: null,
  entryError: null,
  error: null,
  waitingForResult: false,
  leaveOpen: false,
}

const ENTRY_ERRORS: Readonly<Partial<Record<ErrorCode, string>>> = {
  'no-room': 'No room with that code',
  'room-full': 'That room is full',
  'server-full': 'The server is full, try again later',
}
const FATAL_ERRORS: Readonly<Partial<Record<ErrorCode, string>>> = {
  'bad-version': 'Version mismatch, reload the page',
  'rate-limit': 'Too many messages, slow down',
}
const CLOSE_TEXTS: Readonly<Record<number, string>> = {
  [CLOSE_BAD_VERSION]: 'Version mismatch, reload the page',
  [CLOSE_RATE_LIMIT]: 'Too many messages, slow down',
  [CLOSE_TOO_MANY_INVALID]: 'Connection closed after invalid messages',
  [CLOSE_IDLE]: 'Room closed after being idle',
}

/** Player text of a server `error` code; null for the codes that are ignored (rule 8). */
export function errorText(code: ErrorCode): string | null {
  return ENTRY_ERRORS[code] ?? FATAL_ERRORS[code] ?? null
}

/** Player text of a socket close code; null for codes without their own text. */
export function closeText(code: number): string | null {
  return CLOSE_TEXTS[code] ?? null
}

export interface ResultTexts {
  banner: string
  /** The part after the banner, sentence case; empty when the banner says it all. */
  reasonText: string
  /** The full line of the spec table, for example "You win: opponent topped out". */
  text: string
}

const WIN_TEXTS: Readonly<Record<ResultReason, string>> = {
  topOut: 'opponent topped out',
  leave: 'opponent left',
  disconnect: 'opponent disconnected',
  stall: 'opponent stopped responding',
  invalid: 'opponent out of sync',
}
const LOSE_TEXTS: Readonly<Record<ResultReason, string>> = {
  topOut: 'you topped out',
  leave: 'you left',
  disconnect: '',
  stall: 'no input received. Keep this tab visible',
  invalid: 'out of sync with the server',
}

/** Rule 7.3. */
export function resultText(reason: ResultReason, won: boolean): ResultTexts {
  if (won) {
    const detail = WIN_TEXTS[reason]
    return { banner: 'You win', reasonText: capitalize(detail), text: `You win: ${detail}` }
  }
  if (reason === 'disconnect') return { banner: 'Connection lost', reasonText: '', text: 'Connection lost' }
  const detail = LOSE_TEXTS[reason]
  return { banner: 'You lose', reasonText: capitalize(detail), text: `You lose: ${detail}` }
}

function capitalize(text: string): string {
  return text === '' ? text : text.charAt(0).toUpperCase() + text.slice(1)
}

/** The join field: uppercase, trim, valid symbols only, at most 6 (rule 2.1). */
export function normalizeJoinInput(raw: string): string {
  return normalizeJoinCode(raw)
}

/** "Join" is enabled only for a complete valid code. */
export function canJoin(value: string): boolean {
  return canJoinCode(value)
}

function fail(state: VersusState, message: string, canRetry: boolean): VersusState {
  return {
    ...state,
    phase: 'error',
    error: { message, canRetry },
    waitingForResult: false,
    leaveOpen: false,
  }
}

function inMatch(phase: VersusPhase): boolean {
  return phase === 'countdown' || phase === 'playing'
}

function reduceServer(state: VersusState, msg: ServerMessage): VersusState {
  if (state.phase === 'error') return state
  switch (msg.type) {
    case 'welcome':
      return state.phase === 'connecting' ? { ...state, phase: 'entry' } : state
    case 'room': {
      const base = { ...state, you: msg.you, code: msg.code, players: msg.players, entryError: null }
      if (msg.phase === 'waiting' || msg.phase === 'lobby') {
        // A match in progress is ended by `result`, never by a room frame.
        if (inMatch(state.phase)) return base
        return { ...base, phase: msg.phase }
      }
      return base
    }
    case 'start':
      return {
        ...state,
        phase: 'countdown',
        showResult: false,
        result: null,
        waitingForResult: false,
        leaveOpen: false,
        players: [
          state.players[0] === null ? null : { ready: false },
          state.players[1] === null ? null : { ready: false },
        ],
      }
    case 'result':
      return { ...state, phase: 'result', showResult: true, result: { winner: msg.winner, reason: msg.reason }, waitingForResult: false, leaveOpen: false }
    case 'error': {
      const entry = ENTRY_ERRORS[msg.code]
      if (entry !== undefined) return { ...state, entryError: entry }
      const fatal = FATAL_ERRORS[msg.code]
      if (fatal !== undefined) return fail(state, fatal, false)
      return state
    }
    case 'opponentInputs':
    case 'garbage':
      return state
  }
}

function reduceClosed(state: VersusState, code: number, url: string): VersusState {
  if (state.phase === 'error') return state
  const text = closeText(code)
  if (text !== null) return fail(state, text, false)
  if (state.phase === 'connecting') return fail(state, `Cannot reach the server at ${url}`, true)
  if (inMatch(state.phase)) return fail(state, 'Connection lost, you forfeit', false)
  return fail(state, 'Connection lost', false)
}

export function reduceVersus(state: VersusState, action: VersusAction): VersusState {
  switch (action.type) {
    case 'connect':
      return INITIAL_VERSUS_STATE
    case 'server':
      return reduceServer(state, action.msg)
    case 'closed':
      return reduceClosed(state, action.code, action.url)
    case 'attempt':
      return state.entryError === null ? state : { ...state, entryError: null }
    case 'playingBegan':
      return state.phase === 'countdown' ? { ...state, phase: 'playing' } : state
    case 'localTopOut':
      return inMatch(state.phase) ? { ...state, waitingForResult: true } : state
    case 'leaveDialog':
      return inMatch(state.phase) ? { ...state, leaveOpen: action.open } : state
  }
}

export type SeatState = 'ready' | 'notReady' | 'empty'

function seat(info: PlayerInfo | null | undefined): SeatState {
  if (info === null || info === undefined) return 'empty'
  return info.ready ? 'ready' : 'notReady'
}

/** Both seats from the player's point of view. */
export function seatsOf(state: VersusState): { you: SeatState; opponent: SeatState } {
  if (state.you === null) return { you: 'notReady', opponent: 'empty' }
  return { you: seat(state.players[state.you]), opponent: seat(state.players[state.you === 0 ? 1 : 0]) }
}

/** "Ready" works only while the opponent seat is filled and the room is in a ready-able phase. */
export function canReady(state: VersusState): boolean {
  return (state.phase === 'lobby' || state.phase === 'result') && seatsOf(state).opponent !== 'empty'
}
