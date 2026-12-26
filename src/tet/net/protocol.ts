// Wire protocol shared by the browser client and the Node relay. Spec: specs/tet/protocol.md.
// Erasable syntax only and `.ts` imports: Node runs this file directly (type stripping).
import {
  ARR_MAX_MS, DAS_MAX_MS, GARBAGE_EVENT_MAX_ROWS, INPUT_ACTIONS, SDF_MAX as ENGINE_SDF_MAX,
  SDF_MIN as ENGINE_SDF_MIN, SEED_MAX,
} from '../engine/constants.ts'
import type { GarbageInputEvent, HandlingSettings, InputAction, InputEvent, KeyInputEvent } from '../engine/types.ts'

export const PROTOCOL_VERSION = 1

// Limits (rule 7).
export const MAX_FRAME_BYTES = 16384
export const RATE_LIMIT_FRAMES = 60
export const RATE_LIMIT_WINDOW_MS = 1000
export const MAX_EVENTS_PER_BATCH = 256
export const MAX_ROOMS = 500
export const COUNTDOWN_MS = 3000
export const INPUT_BATCH_MS = 50
export const STALL_MS = 10000
export const ROOM_IDLE_MS = 600000
export const NO_ROOM_IDLE_MS = 60000
export const HEARTBEAT_MS = 15000
/** Bytes queued but unsent to one socket before the relay drops it (a client that stops reading). */
export const MAX_BUFFERED_BYTES = 1 << 20
export const DEFAULT_PORT = 8787
export const MAX_INVALID_FRAMES = 5

// Close codes.
export const CLOSE_NORMAL = 1000
export const CLOSE_TOO_BIG = 1009
export const CLOSE_BAD_VERSION = 4001
export const CLOSE_TOO_MANY_INVALID = 4002
export const CLOSE_RATE_LIMIT = 4008
export const CLOSE_IDLE = 4010

// Room code (rule 2).
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 6
export const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/

// Field bounds (rule 6).
export const MAX_UP_TO = 2 ** 31 - 1
export const MAX_SEED = SEED_MAX
export const MIN_ATTACK_LINES = 1
export const MAX_ATTACK_LINES = 20
export const DAS_MAX = DAS_MAX_MS
export const ARR_MAX = ARR_MAX_MS
export const SDF_MIN = ENGINE_SDF_MIN
export const SDF_MAX = ENGINE_SDF_MAX

export type Slot = 0 | 1
export type RoomPhase = 'waiting' | 'lobby' | 'countdown' | 'playing' | 'result'
export type ResultReason = 'topOut' | 'leave' | 'disconnect' | 'stall' | 'invalid'
export type ErrorCode =
  | 'bad-message' | 'bad-version' | 'bad-phase' | 'no-room' | 'room-full'
  | 'server-full' | 'rate-limit' | 'already-in-room'

// Client -> server
export interface CreateMsg { type: 'create'; v: 1 }
export interface JoinMsg { type: 'join'; v: 1; code: string }
export interface ReadyMsg { type: 'ready'; ready: boolean; handling: HandlingSettings }
export interface InputsMsg { type: 'inputs'; seq: number; upTo: number; events: InputEvent[] }
export interface AttackMsg { type: 'attack'; t: number; lines: number }
export interface TopOutMsg { type: 'topOut'; t: number }
export interface LeaveMsg { type: 'leave' }
export type ClientMessage = CreateMsg | JoinMsg | ReadyMsg | InputsMsg | AttackMsg | TopOutMsg | LeaveMsg

// Server -> client
export interface WelcomeMsg { type: 'welcome'; v: 1 }
export interface PlayerInfo { ready: boolean }
export interface RoomMsg {
  type: 'room'; code: string; you: Slot; phase: RoomPhase
  players: [PlayerInfo | null, PlayerInfo | null] // index = slot, null = empty seat
}
export interface StartMsg {
  type: 'start'; seed: number; countdownMs: number
  handling: [HandlingSettings, HandlingSettings] // index = slot
}
export interface OpponentInputsMsg { type: 'opponentInputs'; seq: number; upTo: number; events: InputEvent[] }
export interface GarbageMsg { type: 'garbage'; lines: number }
export interface ResultMsg { type: 'result'; winner: Slot; reason: ResultReason }
export interface ErrorMsg { type: 'error'; code: ErrorCode; message: string }
export type ServerMessage =
  | WelcomeMsg | RoomMsg | StartMsg | OpponentInputsMsg | GarbageMsg | ResultMsg | ErrorMsg

const ROOM_PHASES: readonly string[] = ['waiting', 'lobby', 'countdown', 'playing', 'result']
const RESULT_REASONS: readonly string[] = ['topOut', 'leave', 'disconnect', 'stall', 'invalid']
const ERROR_CODES: readonly string[] = [
  'bad-message', 'bad-version', 'bad-phase', 'no-room', 'room-full',
  'server-full', 'rate-limit', 'already-in-room',
]

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function isSlot(value: unknown): value is Slot {
  return value === 0 || value === 1
}

/** Normalises a join code the way the server does before validation (rule 2.3). */
export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase()
}

export function parseHandling(value: unknown): HandlingSettings | null {
  if (!isObject(value)) return null
  const { das, arr, sdf } = value
  if (!isInt(das, 0, DAS_MAX) || !isInt(arr, 0, ARR_MAX)) return null
  if (sdf !== 'instant' && !isInt(sdf, SDF_MIN, SDF_MAX)) return null
  return { das, arr, sdf }
}

function parseInputEvent(value: unknown): InputEvent | null {
  if (!isObject(value) || !isInt(value.t, 0, MAX_UP_TO)) return null
  const t = value.t
  if (value.type === 'garbage') {
    if (!isInt(value.rows, 1, GARBAGE_EVENT_MAX_ROWS)) return null
    const event: GarbageInputEvent = { type: 'garbage', t, rows: value.rows }
    return event
  }
  if (value.type !== 'press' && value.type !== 'release') return null
  if (typeof value.action !== 'string' || !(INPUT_ACTIONS as readonly string[]).includes(value.action)) return null
  const event: KeyInputEvent = { type: value.type, t, action: value.action as InputAction }
  return event
}

/** Shared by `inputs` and `opponentInputs`: seq, upTo and an ordered event list below upTo. */
function parseBatch(value: Json): { seq: number; upTo: number; events: InputEvent[] } | null {
  const { seq, upTo, events } = value
  if (!isInt(seq, 0, Number.MAX_SAFE_INTEGER) || !isInt(upTo, 0, MAX_UP_TO)) return null
  if (!Array.isArray(events) || events.length > MAX_EVENTS_PER_BATCH) return null
  const parsed: InputEvent[] = []
  let last = 0
  for (const raw of events as unknown[]) {
    const event = parseInputEvent(raw)
    if (event === null || event.t < last || event.t >= upTo) return null
    last = event.t
    parsed.push(event)
  }
  return { seq, upTo, events: parsed }
}

function parseJson(text: string): Json | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  return isObject(value) && typeof value.type === 'string' ? value : null
}

export function parseClientMessage(text: string): ClientMessage | null {
  const m = parseJson(text)
  if (m === null) return null
  switch (m.type) {
    case 'create':
      return m.v === PROTOCOL_VERSION ? { type: 'create', v: 1 } : null
    case 'join': {
      if (m.v !== PROTOCOL_VERSION || typeof m.code !== 'string') return null
      const code = normalizeRoomCode(m.code)
      return ROOM_CODE_PATTERN.test(code) ? { type: 'join', v: 1, code } : null
    }
    case 'ready': {
      const handling = parseHandling(m.handling)
      if (typeof m.ready !== 'boolean' || handling === null) return null
      return { type: 'ready', ready: m.ready, handling }
    }
    case 'inputs': {
      const batch = parseBatch(m)
      return batch === null ? null : { type: 'inputs', ...batch }
    }
    case 'attack':
      if (!isInt(m.t, 0, Number.MAX_SAFE_INTEGER)) return null
      if (!isInt(m.lines, MIN_ATTACK_LINES, MAX_ATTACK_LINES)) return null
      return { type: 'attack', t: m.t, lines: m.lines }
    case 'topOut':
      return isInt(m.t, 0, Number.MAX_SAFE_INTEGER) ? { type: 'topOut', t: m.t } : null
    case 'leave':
      return { type: 'leave' }
    default:
      return null
  }
}

function parsePlayers(value: unknown): [PlayerInfo | null, PlayerInfo | null] | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const out: (PlayerInfo | null)[] = []
  for (const p of value as unknown[]) {
    if (p === null) out.push(null)
    else if (isObject(p) && typeof p.ready === 'boolean') out.push({ ready: p.ready })
    else return null
  }
  return [out[0] ?? null, out[1] ?? null]
}

export function parseServerMessage(text: string): ServerMessage | null {
  const m = parseJson(text)
  if (m === null) return null
  switch (m.type) {
    case 'welcome':
      return m.v === PROTOCOL_VERSION ? { type: 'welcome', v: 1 } : null
    case 'room': {
      const players = parsePlayers(m.players)
      if (typeof m.code !== 'string' || !ROOM_CODE_PATTERN.test(m.code)) return null
      if (!isSlot(m.you) || typeof m.phase !== 'string' || !ROOM_PHASES.includes(m.phase)) return null
      if (players === null) return null
      return { type: 'room', code: m.code, you: m.you, phase: m.phase as RoomPhase, players }
    }
    case 'start': {
      if (!isInt(m.seed, 0, MAX_SEED) || !isInt(m.countdownMs, 0, Number.MAX_SAFE_INTEGER)) return null
      if (!Array.isArray(m.handling) || m.handling.length !== 2) return null
      const h0 = parseHandling(m.handling[0])
      const h1 = parseHandling(m.handling[1])
      if (h0 === null || h1 === null) return null
      return { type: 'start', seed: m.seed, countdownMs: m.countdownMs, handling: [h0, h1] }
    }
    case 'opponentInputs': {
      const batch = parseBatch(m)
      return batch === null ? null : { type: 'opponentInputs', ...batch }
    }
    case 'garbage':
      return isInt(m.lines, MIN_ATTACK_LINES, MAX_ATTACK_LINES) ? { type: 'garbage', lines: m.lines } : null
    case 'result':
      if (!isSlot(m.winner) || typeof m.reason !== 'string' || !RESULT_REASONS.includes(m.reason)) return null
      return { type: 'result', winner: m.winner, reason: m.reason as ResultReason }
    case 'error':
      if (typeof m.code !== 'string' || !ERROR_CODES.includes(m.code) || typeof m.message !== 'string') return null
      return { type: 'error', code: m.code as ErrorCode, message: m.message }
    default:
      return null
  }
}
