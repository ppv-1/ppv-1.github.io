// Intent shape check and apply time (specs/farm/game.md rules 1.3 and 15.1). Owner: Group C, task FE6.
// Depends on: constants, common (hasOwn, isSeedId), save (isPlayerRecord).
import { hasOwn, isSeedId } from './common.ts'
import {
  HOTBAR_SLOTS,
  INVENTORY_SLOTS,
  MAP_H,
  MAP_W,
  MAX_NAME_LENGTH,
  MAX_PLAYER_ID_LENGTH,
  MAX_STACK,
  TICK_MS,
} from './constants.ts'
import { isPlayerRecord } from './save.ts'
import type { Intent } from './types.ts'

function isIntIn(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function isStringOfLength(value: unknown, min: number, max: number): boolean {
  return typeof value === 'string' && value.length >= min && value.length <= max
}

function isAxis(value: unknown): boolean {
  return value === -1 || value === 0 || value === 1
}

/**
 * Rule 15.1, the exact runtime shape check. A non-null, non-array object with a known `type` (the 11 IntentType
 * values), `t` a safe integer >= 0, `playerId` a string of 1..MAX_PLAYER_ID_LENGTH code units, and per type:
 * `join` name string 1..MAX_NAME_LENGTH and `record` (key present) null or `isPlayerRecord` with
 * `record.id === playerId`; `move` dx, dy each -1, 0 or 1; `selectSlot` slot integer 0..HOTBAR_SLOTS-1;
 * `moveItem` from, to integers 0..INVENTORY_SLOTS-1; `useItem` and `harvest` tx 0..MAP_W-1, ty 0..MAP_H-1
 * integers; `buy` item a SeedId, count integer 1..MAX_STACK; `ship` slot 0..INVENTORY_SLOTS-1, count 1..MAX_STACK
 * integers; `leave`, `sleep`, `wake` nothing more. Extra fields are ignored. Never throws.
 */
export function isIntent(value: unknown): value is Intent {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  if (typeof v.t !== 'number' || !Number.isSafeInteger(v.t) || v.t < 0) return false
  if (!isStringOfLength(v.playerId, 1, MAX_PLAYER_ID_LENGTH)) return false
  switch (v.type) {
    case 'leave':
    case 'sleep':
    case 'wake':
      return true
    case 'join': {
      if (!isStringOfLength(v.name, 1, MAX_NAME_LENGTH) || !hasOwn(v, 'record')) return false
      const record = v.record
      return record === null || (isPlayerRecord(record) && record.id === v.playerId)
    }
    case 'move':
      return isAxis(v.dx) && isAxis(v.dy)
    case 'selectSlot':
      return isIntIn(v.slot, 0, HOTBAR_SLOTS - 1)
    case 'moveItem':
      return isIntIn(v.from, 0, INVENTORY_SLOTS - 1) && isIntIn(v.to, 0, INVENTORY_SLOTS - 1)
    case 'useItem':
    case 'harvest':
      return isIntIn(v.tx, 0, MAP_W - 1) && isIntIn(v.ty, 0, MAP_H - 1)
    case 'buy':
      return isSeedId(v.item) && isIntIn(v.count, 1, MAX_STACK)
    case 'ship':
      return isIntIn(v.slot, 0, INVENTORY_SLOTS - 1) && isIntIn(v.count, 1, MAX_STACK)
    default:
      return false
  }
}

/** Definitions: `ceil(t / TICK_MS) * TICK_MS`, the tick boundary at which an intent stamped `t` runs. Pure. */
export function applyTime(t: number): number {
  return Math.ceil(t / TICK_MS) * TICK_MS
}
