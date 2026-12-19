// Identity, name and the solo save in localStorage (specs/farm/ui.md rule 2). Pure with an injected store:
// the shell passes `window.localStorage`, or null when touching it throws. Nothing here throws.
import { fromSave, MAX_NAME_LENGTH, MAX_PLAYER_ID_LENGTH, SAVE_VERSION } from '../engine/index.ts'
import type { FarmSave, FarmState, Season } from '../engine/index.ts'

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const STORAGE_KEYS = {
  playerKey: 'farm.playerKey',
  name: 'farm.name',
  save: 'farm.save',
  backup: 'farm.save.backup',
} as const

export const DEFAULT_NAME = 'Farmer'

export type LoadResult =
  | { kind: 'none' }
  | { kind: 'unavailable' }
  | { kind: 'ok'; state: FarmState; save: FarmSave; label: string }
  | { kind: 'corrupt'; raw: string }
  | { kind: 'newer'; raw: string; version: number }

export interface SaveStore {
  load(): LoadResult
  write(save: FarmSave): boolean
  replace(save: FarmSave): boolean
}

const PLAYER_KEY_PATTERN = new RegExp(`^[0-9a-f]{${MAX_PLAYER_ID_LENGTH}}$`)
// C0 controls, DEL and C1 controls.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/

const SEASON_LABELS: Record<Season, string> = {
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
}

type Read = { ok: true; value: string | null } | { ok: false }

function read(kv: KeyValueStore | null, key: string): Read {
  if (kv === null) return { ok: false }
  try {
    return { ok: true, value: kv.getItem(key) }
  } catch {
    return { ok: false }
  }
}

function write(kv: KeyValueStore | null, key: string, value: string): boolean {
  if (kv === null) return false
  try {
    kv.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function dateLabel(season: Season, day: number, year: number): string {
  return `${SEASON_LABELS[season]} ${day}, year ${year}`
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createSaveStore(kv: KeyValueStore | null): SaveStore {
  return {
    load(): LoadResult {
      const got = read(kv, STORAGE_KEYS.save)
      if (!got.ok) return { kind: 'unavailable' }
      const raw = got.value
      if (raw === null) return { kind: 'none' }
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        return { kind: 'corrupt', raw }
      }
      if (isPlainObject(parsed)) {
        const version = parsed['version']
        if (typeof version === 'number' && Number.isInteger(version) && version > SAVE_VERSION) {
          return { kind: 'newer', raw, version }
        }
      }
      const state = fromSave(parsed)
      if (state === null) return { kind: 'corrupt', raw }
      // fromSave validated the shape, so the parsed value is a current-version save.
      const save = parsed as FarmSave
      return { kind: 'ok', state, save, label: dateLabel(state.season, state.day, state.year) }
    },
    write(save: FarmSave): boolean {
      return write(kv, STORAGE_KEYS.save, JSON.stringify(save))
    },
    replace(save: FarmSave): boolean {
      const got = read(kv, STORAGE_KEYS.save)
      if (!got.ok) return false
      if (got.value !== null && !write(kv, STORAGE_KEYS.backup, got.value)) return false
      return write(kv, STORAGE_KEYS.save, JSON.stringify(save))
    },
  }
}

export function loadPlayerKey(kv: KeyValueStore | null, randomHex32: () => string): string {
  const got = read(kv, STORAGE_KEYS.playerKey)
  if (got.ok && got.value !== null && PLAYER_KEY_PATTERN.test(got.value)) return got.value
  const key = randomHex32()
  write(kv, STORAGE_KEYS.playerKey, key)
  return key
}

export function normalizeName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name.length < 1 || name.length > MAX_NAME_LENGTH) return null
  if (CONTROL_CHARS.test(name)) return null
  return name
}

export function loadName(kv: KeyValueStore | null): string {
  const got = read(kv, STORAGE_KEYS.name)
  if (!got.ok || got.value === null) return DEFAULT_NAME
  return normalizeName(got.value) ?? DEFAULT_NAME
}

export function saveName(kv: KeyValueStore | null, name: string): boolean {
  const normal = normalizeName(name)
  if (normal === null) return false
  return write(kv, STORAGE_KEYS.name, normal)
}
