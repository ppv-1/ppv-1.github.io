// Settings model (ui.md rules 10 and 14). Pure: no React, no DOM; storage is injected.
import type { HandlingSettings, InputAction } from '../engine/index.ts'
import {
  ARR_MAX_MS,
  ARR_MIN_MS,
  DAS_MAX_MS,
  DAS_MIN_MS,
  DEFAULT_ARR_MS,
  DEFAULT_DAS_MS,
  DEFAULT_SDF,
  SDF_MAX,
  SDF_MIN,
} from '../engine/constants.ts'
import { safeGet, safeSet, SETTINGS_KEY, STORAGE_VERSION } from './storage.ts'
import type { KeyValueStore } from './storage.ts'

/** The 8 engine actions plus the UI action `restart`. */
export type BindableAction = InputAction | 'restart'
export type KeyBindings = Record<BindableAction, string>

export interface Settings {
  handling: HandlingSettings
  keys: KeyBindings
  reduceMotion: boolean
}

/** Engine order first, then restart. Release order of held keys follows this list. */
export const BINDABLE_ACTIONS: readonly BindableAction[] = [
  'moveLeft',
  'moveRight',
  'softDrop',
  'hardDrop',
  'rotateCW',
  'rotateCCW',
  'rotate180',
  'hold',
  'restart',
]

export const ACTION_LABELS: Readonly<Record<BindableAction, string>> = {
  moveLeft: 'Move left',
  moveRight: 'Move right',
  softDrop: 'Soft drop',
  hardDrop: 'Hard drop',
  rotateCW: 'Rotate clockwise',
  rotateCCW: 'Rotate counter-clockwise',
  rotate180: 'Rotate 180',
  hold: 'Hold',
  restart: 'Restart (Sprint)',
}

export const DEFAULT_KEYS: Readonly<KeyBindings> = {
  moveLeft: 'ArrowLeft',
  moveRight: 'ArrowRight',
  softDrop: 'ArrowDown',
  hardDrop: 'Space',
  rotateCW: 'ArrowUp',
  rotateCCW: 'KeyZ',
  rotate180: 'KeyA',
  hold: 'KeyC',
  restart: 'KeyR',
}

/** Codes that are never bindable: Escape means back; modifiers keep browser shortcuts working. */
const RESERVED_CODES: ReadonlySet<string> = new Set([
  'Escape',
  'Enter',
  'Tab',
  'ContextMenu',
  'CapsLock',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
])

const CODE_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,23}$/

export function isReservedCode(code: string): boolean {
  return RESERVED_CODES.has(code)
}

export function isValidCode(code: unknown): code is string {
  return typeof code === 'string' && CODE_PATTERN.test(code)
}

/** Same values as the engine `defaultHandling()`, built from the engine constants (spec table in ui.md rule 10.4). */
export function defaultHandlingSettings(): HandlingSettings {
  return { das: DEFAULT_DAS_MS, arr: DEFAULT_ARR_MS, sdf: DEFAULT_SDF }
}

export function defaultKeys(): KeyBindings {
  return { ...DEFAULT_KEYS }
}

export function defaultSettings(reduceMotion: boolean): Settings {
  return { handling: defaultHandlingSettings(), keys: defaultKeys(), reduceMotion }
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function clampHandling(handling: HandlingSettings): HandlingSettings {
  return {
    das: clampInt(handling.das, DAS_MIN_MS, DAS_MAX_MS),
    arr: clampInt(handling.arr, ARR_MIN_MS, ARR_MAX_MS),
    sdf: handling.sdf === 'instant' ? 'instant' : clampInt(handling.sdf, SDF_MIN, SDF_MAX),
  }
}

export type BindResult =
  | { kind: 'ok'; keys: KeyBindings }
  | { kind: 'same' }
  | { kind: 'reserved' }
  | { kind: 'conflict'; other: BindableAction }

function holderOf(keys: KeyBindings, code: string, except: BindableAction): BindableAction | null {
  for (const other of BINDABLE_ACTIONS) {
    if (other !== except && keys[other] === code) return other
  }
  return null
}

/** Try to give `action` the key `code`. Never changes `keys` itself. */
export function bindKey(keys: KeyBindings, action: BindableAction, code: string): BindResult {
  if (isReservedCode(code) || !isValidCode(code)) return { kind: 'reserved' }
  if (keys[action] === code) return { kind: 'same' }
  const other = holderOf(keys, code, action)
  if (other) return { kind: 'conflict', other }
  return { kind: 'ok', keys: { ...keys, [action]: code } }
}

/** Give `action` the code and, if another action held it, give that action the old code. */
export function swapKey(keys: KeyBindings, action: BindableAction, code: string): KeyBindings {
  if (isReservedCode(code) || !isValidCode(code) || keys[action] === code) return keys
  const other = holderOf(keys, code, action)
  const next = { ...keys, [action]: code }
  if (other) next[other] = keys[action]
  return next
}

export function resetKeys(settings: Settings): Settings {
  return { ...settings, keys: defaultKeys() }
}

export function resetHandling(settings: Settings): Settings {
  return { ...settings, handling: defaultHandlingSettings() }
}

function isIntIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function parseHandling(raw: unknown): HandlingSettings | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { das, arr, sdf } = raw as Record<string, unknown>
  if (!isIntIn(das, DAS_MIN_MS, DAS_MAX_MS) || !isIntIn(arr, ARR_MIN_MS, ARR_MAX_MS)) return null
  if (sdf !== 'instant' && !isIntIn(sdf, SDF_MIN, SDF_MAX)) return null
  return { das, arr, sdf }
}

function parseKeys(raw: unknown): KeyBindings | null {
  if (typeof raw !== 'object' || raw === null) return null
  const record = raw as Record<string, unknown>
  const keys = defaultKeys()
  const seen = new Set<string>()
  for (const action of BINDABLE_ACTIONS) {
    const code = record[action]
    if (!isValidCode(code) || isReservedCode(code) || seen.has(code)) return null
    seen.add(code)
    keys[action] = code
  }
  return keys
}

/** Load settings; missing, corrupt or foreign-version data gives defaults. Never throws, never writes. */
export function loadSettings(store: KeyValueStore, reduceMotionDefault: boolean): Settings {
  const fallback = defaultSettings(reduceMotionDefault)
  const text = safeGet(store, SETTINGS_KEY)
  if (text === null) return fallback
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return fallback
  }
  if (typeof data !== 'object' || data === null) return fallback
  const record = data as Record<string, unknown>
  if (record.v !== STORAGE_VERSION) return fallback
  return {
    handling: parseHandling(record.handling) ?? fallback.handling,
    keys: parseKeys(record.keys) ?? fallback.keys,
    reduceMotion: typeof record.reduceMotion === 'boolean' ? record.reduceMotion : fallback.reduceMotion,
  }
}

/** Persist settings. Returns false when storage refused the write. */
export function saveSettings(store: KeyValueStore, settings: Settings): boolean {
  const payload = {
    v: STORAGE_VERSION,
    handling: settings.handling,
    keys: settings.keys,
    reduceMotion: settings.reduceMotion,
  }
  return safeSet(store, SETTINGS_KEY, JSON.stringify(payload))
}

const KEY_LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  Space: 'Space',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  Backspace: 'Backspace',
}

/** Human label for a `KeyboardEvent.code`. */
export function keyLabel(code: string): string {
  const override = KEY_LABEL_OVERRIDES[code]
  if (override) return override
  const letter = /^Key([A-Z])$/.exec(code)
  if (letter) return letter[1] ?? code
  const digit = /^Digit([0-9])$/.exec(code)
  if (digit) return digit[1] ?? code
  const numpad = /^Numpad(.+)$/.exec(code)
  if (numpad) return `Numpad ${numpad[1]}`
  return code
}

const HINT_ARROWS: Readonly<Record<string, string>> = { ArrowLeft: '\u2190', ArrowRight: '\u2192', ArrowUp: '\u2191', ArrowDown: '\u2193' }

function hintKey(code: string): string {
  return HINT_ARROWS[code] ?? keyLabel(code)
}

/** One-line summary of the current bindings for the menu (ui.md rule 15.11). */
export function controlsHint(keys: KeyBindings): string {
  const k = (action: BindableAction): string => hintKey(keys[action])
  return [
    `Move ${k('moveLeft')} ${k('moveRight')}`,
    `Soft drop ${k('softDrop')}`,
    `Hard drop ${k('hardDrop')}`,
    `Rotate ${k('rotateCW')} ${k('rotateCCW')} ${k('rotate180')}`,
    `Hold ${k('hold')}`,
    `Restart ${k('restart')}`,
  ].join('  \u00b7  ')
}
