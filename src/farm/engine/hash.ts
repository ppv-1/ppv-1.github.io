// Canonical JSON and FNV-1a state hash (specs/farm/game.md rule 18.4). Owner: Group A, task FE2.
// Depends on: constants.
import { FNV_OFFSET, FNV_PRIME } from './constants.ts'
import type { FarmState } from './types.ts'

/** Hex digits of a u32. */
const HEX_DIGITS = 8
const HEX_RADIX = 16

/**
 * FNV-1a 32-bit over the UTF-16 code units of `text`: start at FNV_OFFSET, per unit `h ^= code;
 * h = Math.imul(h, FNV_PRIME) >>> 0`. Returns 8 lowercase hex digits, zero-padded.
 * Vectors: '' gives '811c9dc5', 'abc' gives '1a47e90b', '{}' gives '5465b825'. Pure.
 */
export function fnv1a(text: string): string {
  let h = FNV_OFFSET
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, FNV_PRIME) >>> 0
  }
  return h.toString(HEX_RADIX).padStart(HEX_DIGITS, '0')
}

/**
 * Canonical JSON of plain JSON data: object keys sorted ascending by code unit at every level, arrays in order,
 * no whitespace, numbers and strings as JSON.stringify writes them. Pure; input is JSON-safe data (no undefined).
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v: unknown) => canonicalJson(v)).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    // Default sort compares UTF-16 code units, which is the order rule 18.4 asks for.
    const keys = Object.keys(record).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** Rule 18.4: `fnv1a(canonicalJson(state))`. Reads only; independent of key insertion order. */
export function hashState(state: FarmState): string {
  return fnv1a(canonicalJson(state))
}
