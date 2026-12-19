// Player keys, display names and room codes (specs/farm/sync.md rules 3 and 4).
// Random sources are parameters: no crypto import, so this runs in the browser and in Node.
import { MAX_NAME_LENGTH } from '../engine/index.ts'
import { PLAYER_KEY_LENGTH, PLAYER_KEY_STORAGE_KEY, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './constants.ts'

/** The slice of Web Storage that loadOrCreatePlayerKey uses. */
export interface KeyStorage {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
}

/** Two hex characters per byte. */
const PLAYER_KEY_BYTES = PLAYER_KEY_LENGTH / 2
const PLAYER_KEY_PATTERN = /^[0-9a-f]{32}$/
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/
/** Format and bidi marks a name must not carry (rule 3.3), removed outright. */
const INVISIBLE_MARKS = /[\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/g
/** NEL, the one C1 control that is a line break. */
const NEL = 0x85

/** True for a whitespace control: tab, line feed, vertical tab, form feed, carriage return, NEL. */
function isWhitespaceControl(code: number): boolean {
  return (code >= 0x09 && code <= 0x0d) || code === NEL
}

/** True for any C0/C1 control or DEL. */
function isControl(code: number): boolean {
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f)
}

/**
 * Turns whitespace controls into a space and removes every other control, so 'Ada\nLovelace' keeps its word break.
 * NEL is mapped here because JavaScript's `\s` does not match it, so whitespace collapsing alone would keep it.
 */
function stripControls(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i)
    if (isWhitespaceControl(code)) out += ' '
    else if (!isControl(code)) out += s.charAt(i)
  }
  return out
}

const WHITESPACE_RUN = /\s+/g

/** Rule 3.1. 16 bytes -> 32 lowercase hex chars; throws RangeError for another length. */
export function makePlayerKey(bytes: Uint8Array): string {
  if (bytes.length !== PLAYER_KEY_BYTES) {
    throw new RangeError(`player key needs ${PLAYER_KEY_BYTES} bytes, got ${bytes.length}`)
  }
  let key = ''
  for (const byte of bytes) key += byte.toString(16).padStart(2, '0')
  return key
}

/** Rule 3.1. True for a string matching ^[0-9a-f]{32}$. */
export function isPlayerKey(v: unknown): v is string {
  return typeof v === 'string' && PLAYER_KEY_PATTERN.test(v)
}

/**
 * Rule 3.2. Returns the stored PLAYER_KEY_STORAGE_KEY value if isPlayerKey, else makes one from
 * randomBytes(16), stores and returns it. A throwing storage falls back to a new unsaved key.
 */
export function loadOrCreatePlayerKey(storage: KeyStorage, randomBytes: (n: number) => Uint8Array): string {
  let stored: string | null
  try {
    stored = storage.getItem(PLAYER_KEY_STORAGE_KEY)
  } catch {
    // Storage blocked (private mode, sandboxed frame): play with a key that lasts this page only.
    return makePlayerKey(randomBytes(PLAYER_KEY_BYTES))
  }
  if (isPlayerKey(stored)) return stored
  const key = makePlayerKey(randomBytes(PLAYER_KEY_BYTES))
  try {
    storage.setItem(PLAYER_KEY_STORAGE_KEY, key)
  } catch {
    // Quota or a blocked write: the key still works for this page.
  }
  return key
}

/**
 * Rule 3.3. Not a string -> null. Whitespace controls (NEL included) become a space; strips other controls and
 * bidi/zero-width marks, collapses whitespace, trims, cuts to MAX_NAME_LENGTH code units (no trailing lone high surrogate), trims; empty -> null.
 */
export function cleanName(v: unknown): string | null {
  return cleanText(v, MAX_NAME_LENGTH)
}

/** The rule-3.3 cleaning with another length cap. */
export function cleanText(v: unknown, maxLength: number): string | null {
  if (typeof v !== 'string') return null
  let name = stripControls(v.replace(INVISIBLE_MARKS, '')).replace(WHITESPACE_RUN, ' ').trim()
  if (name.length > maxLength) {
    name = name.slice(0, maxLength)
    const last = name.charCodeAt(name.length - 1)
    if (last >= 0xd800 && last <= 0xdbff) name = name.slice(0, -1)
    name = name.trim()
  }
  return name === '' ? null : name
}

/** Rule 4.1. ROOM_CODE_LENGTH calls of randomInt(32), each indexing ROOM_CODE_ALPHABET. */
export function makeRoomCode(randomInt: (n: number) => number): string {
  let code = ''
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET.charAt(randomInt(ROOM_CODE_ALPHABET.length))
  return code
}

/**
 * Rule 4.2. String; trim; uppercase; remove spaces and '-'; must match ^[A-HJ-NP-Z2-9]{6}$, else null.
 * ' ab-c d23 ' -> 'ABCD23'.
 */
export function normalizeRoomCode(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const code = v.trim().toUpperCase().replace(/[\s-]/g, '')
  return ROOM_CODE_PATTERN.test(code) ? code : null
}
