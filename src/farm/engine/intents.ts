// Intent shape check and apply time (specs/farm/game.md rules 1.3 and 15.1). Owner: Group C, task FE6.
// Depends on: constants, common (isIntIn, isItemId, isShopItemId, UPGRADE_LINES), save (isPlayerRecord).
import { isIntIn, isItemId, isShopItemId, UPGRADE_LINES } from './common.ts'
import {
  CHEST_SLOTS,
  COAT_COLOURS,
  HIT_LUCK,
  HOTBAR_SLOTS,
  HOUSE_COLOURS,
  INVENTORY_SLOTS,
  MAP_H,
  MAP_W,
  MAX_NAME_LENGTH,
  MAX_PLAYER_ID_LENGTH,
  MAX_STACK,
  ORDERS_PER_SEASON,
  PACK_PRICES,
  TICK_MS,
} from './constants.ts'
import { isPlayerRecord } from './save.ts'
import type { Intent } from './types.ts'

function isStringOfLength(value: unknown, min: number, max: number): boolean {
  return typeof value === 'string' && value.length >= min && value.length <= max
}

function isAxis(value: unknown): boolean {
  return value === -1 || value === 0 || value === 1
}

/**
 * Rule 15.1, the exact runtime shape check. A non-null, non-array object with a known `type` (the 22 IntentType
 * values), `t` a safe integer >= 0, `playerId` a string of 1..MAX_PLAYER_ID_LENGTH code units, and per type:
 * `join` name string 1..MAX_NAME_LENGTH and `record` (key present) null or `isPlayerRecord` with
 * `record.id === playerId`; `move` dx, dy each -1, 0 or 1, run a boolean; `selectSlot` slot integer 0..HOTBAR_SLOTS-1;
 * `moveItem` from, to integers 0..INVENTORY_SLOTS-1; `useItem`, `harvest`, `tend` and `cast` tx 0..MAP_W-1, ty 0..MAP_H-1
 * integers; `reel` hits integer 0..3; `buy` item a ShopItemId, count integer 1..MAX_STACK; `ship` slot 0..INVENTORY_SLOTS-1,
 * count 1..MAX_STACK integers; `deliver` order 0..ORDERS_PER_SEASON-1, slot and count as `ship`; `upgrade` line an UpgradeLine;
 * `buyPack` size a PackSize number; `ping` kind 'look' or 'cheer', tx, ty in the map; `store` to 'chest' or 'bag',
 * tx, ty in the map, slot of the side the items leave, item an ItemId, count 1..MAX_STACK; `paintHouse` and `wearCoat` a listed colour; `leave`, `sleep`, `wake`, `sortBag` nothing more. Extra fields are ignored. Never throws.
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
    case 'sortBag':
      return true
    case 'join': {
      if (!isStringOfLength(v.name, 1, MAX_NAME_LENGTH) || !Object.hasOwn(v, 'record')) return false
      const record = v.record
      return record === null || (isPlayerRecord(record) && record.id === v.playerId)
    }
    case 'move':
      return isAxis(v.dx) && isAxis(v.dy) && typeof v.run === 'boolean'
    case 'selectSlot':
      return isIntIn(v.slot, 0, HOTBAR_SLOTS - 1)
    case 'moveItem':
      return isIntIn(v.from, 0, INVENTORY_SLOTS - 1) && isIntIn(v.to, 0, INVENTORY_SLOTS - 1)
    case 'useItem':
    case 'harvest':
    case 'tend':
    case 'cast':
      return isIntIn(v.tx, 0, MAP_W - 1) && isIntIn(v.ty, 0, MAP_H - 1)
    case 'reel':
      return isIntIn(v.hits, 0, HIT_LUCK.length - 1)
    case 'buy':
      return isShopItemId(v.item) && isIntIn(v.count, 1, MAX_STACK)
    case 'ship':
      return isIntIn(v.slot, 0, INVENTORY_SLOTS - 1) && isIntIn(v.count, 1, MAX_STACK)
    case 'deliver':
      return isIntIn(v.order, 0, ORDERS_PER_SEASON - 1) && isIntIn(v.slot, 0, INVENTORY_SLOTS - 1) && isIntIn(v.count, 1, MAX_STACK)
    case 'upgrade':
      return (UPGRADE_LINES as readonly unknown[]).includes(v.line) && isIntIn(v.level, 2, 3)
    case 'buyPack':
      return typeof v.size === 'number' && Object.hasOwn(PACK_PRICES, v.size)
    case 'ping':
      return (v.kind === 'look' || v.kind === 'cheer') && isIntIn(v.tx, 0, MAP_W - 1) && isIntIn(v.ty, 0, MAP_H - 1)
    case 'store':
      return (
        (v.to === 'chest' || v.to === 'bag') &&
        isIntIn(v.tx, 0, MAP_W - 1) &&
        isIntIn(v.ty, 0, MAP_H - 1) &&
        isIntIn(v.slot, 0, (v.to === 'chest' ? INVENTORY_SLOTS : CHEST_SLOTS) - 1) &&
        isItemId(v.item) &&
        isIntIn(v.count, 1, MAX_STACK)
      )
    case 'paintHouse':
      return (HOUSE_COLOURS as readonly unknown[]).includes(v.colour)
    case 'wearCoat':
      return (COAT_COLOURS as readonly unknown[]).includes(v.colour)
    default:
      return false
  }
}

/** Definitions: `ceil(t / TICK_MS) * TICK_MS`, the tick boundary at which an intent stamped `t` runs. Pure. */
export function applyTime(t: number): number {
  return Math.ceil(t / TICK_MS) * TICK_MS
}
