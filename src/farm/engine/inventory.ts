// Inventory slots: stack limits, adding all-or-nothing, removing, moving, the selected item and the starter kit
// (specs/farm/game.md rule 12). Owner: Group A, task FE5.
// Stacks hold one item at one rarity (almanac.md rule 15.7).
// Depends on: constants, common (isToolId, getPlayer), rarity.
// Functions taking `inventory` work on an array of exactly INVENTORY_SLOTS slots and never replace the array.
import { copyStack, getPlayer, isToolId, zeroTally } from './common.ts'
import {
  INVENTORY_SLOTS,
  ITEM_NAMES,
  MAX_STACK,
  RARITIES,
  STARTER_SEED,
  STARTER_SEED_COUNT,
  TOOL_STACK,
} from './constants.ts'
import { rarityOf, withRarity } from './rarity.ts'
import type { FarmState, InventorySlot, ItemId, ItemStack, PlayerRecord, Rarity } from './types.ts'

/** Rule 12.2 starter slots. */
const HOE_SLOT = 0
const CAN_SLOT = 1
const SEED_SLOT = 2
const STARTER_SELECTED_SLOT = 0

/** Rule 12.1: TOOL_STACK for tools, MAX_STACK otherwise. Pure. */
export function maxStackOf(item: ItemId): number {
  return isToolId(item) ? TOOL_STACK : MAX_STACK
}

/** A new array of INVENTORY_SLOTS nulls. Pure. */
export function emptyInventory(): InventorySlot[] {
  return Array.from({ length: INVENTORY_SLOTS }, (): InventorySlot => null)
}

/**
 * Rule 12.2: a new record `{ id, name, inventory, selectedSlot: 0, energy, two zero tallies }` whose inventory has
 * slot 0 `hoe` x1, slot 1 `wateringCan` x1, slot 2 STARTER_SEED x STARTER_SEED_COUNT, the rest null. Pure.
 */
export function starterRecord(playerId: string, name: string, energy: number): PlayerRecord {
  const inventory = emptyInventory()
  inventory[HOE_SLOT] = { item: 'hoe', count: TOOL_STACK }
  inventory[CAN_SLOT] = { item: 'wateringCan', count: TOOL_STACK }
  inventory[SEED_SLOT] = { item: STARTER_SEED, count: STARTER_SEED_COUNT }
  return {
    id: playerId,
    name,
    inventory,
    selectedSlot: STARTER_SELECTED_SLOT,
    energy,
    today: zeroTally(),
    thisSeason: zeroTally(),
    casts: 0,
    thisYear: zeroTally(),
    coat: 'own',
  }
}

/**
 * Rule 12.3: true if `count` (>= 1) of `item` fit: room left in stacks of that item and rarity (up to maxStackOf) plus
 * maxStackOf for each empty slot is at least `count`. Reads only.
 */
export function canAdd(inventory: readonly InventorySlot[], item: ItemId, count: number, rarity: Rarity = 'common'): boolean {
  const max = maxStackOf(item)
  let room = 0
  for (const slot of inventory) {
    if (slot === null) room += max
    else if (slot.item === item && rarityOf(slot) === rarity) room += Math.max(0, max - slot.count)
    if (room >= count) return true
  }
  return room >= count
}

/**
 * Rule 12.3: adds `count` of `item`: first tops up existing stacks of that item and rarity in slot order up to maxStackOf,
 * then fills empty slots in slot order (new stacks of at most maxStackOf). All-or-nothing: if `canAdd` is false,
 * changes nothing and returns false; otherwise MUTATES `inventory` slots and returns true.
 */
export function addItems(inventory: InventorySlot[], item: ItemId, count: number, rarity: Rarity = 'common'): boolean {
  if (!canAdd(inventory, item, count, rarity)) return false
  const max = maxStackOf(item)
  let left = count
  for (const slot of inventory) {
    if (left === 0) break
    if (slot !== null && slot.item === item && rarityOf(slot) === rarity && slot.count < max) {
      const put = Math.min(left, max - slot.count)
      slot.count += put
      left -= put
    }
  }
  for (let i = 0; i < inventory.length && left > 0; i++) {
    if (inventory[i] === null) {
      const put = Math.min(left, max)
      inventory[i] = withRarity({ item, count: put }, rarity)
      left -= put
    }
  }
  return true
}

/**
 * Removes `count` items from `slot`; the slot becomes null at 0. Assumes the slot holds at least `count`
 * (callers check first). MUTATES `inventory`.
 */
export function removeFromSlot(inventory: InventorySlot[], slot: number, count: number): void {
  const stack = inventory[slot]
  if (stack === null || stack === undefined) return
  stack.count -= count
  if (stack.count <= 0) inventory[slot] = null
}

/**
 * Rule 12.4 effect, after the `sameSlot` and `emptySlot` checks passed (from != to, from not empty):
 * `to` empty: the stack moves. Same item and rarity and maxStackOf > 1: merge up to maxStackOf, the rest stays in `from`
 * (null if none). Otherwise (different items or rarities, or two tools): swap. MUTATES `inventory`.
 */
export function moveStack(inventory: InventorySlot[], from: number, to: number): void {
  const src = inventory[from] ?? null
  const dst = inventory[to] ?? null
  if (src === null) return
  if (dst === null) {
    inventory[to] = src
    inventory[from] = null
    return
  }
  const max = maxStackOf(src.item)
  if (src.item === dst.item && rarityOf(src) === rarityOf(dst) && max > 1) {
    const put = Math.min(src.count, Math.max(0, max - dst.count))
    dst.count += put
    src.count -= put
    if (src.count === 0) inventory[from] = null
    return
  }
  inventory[from] = dst
  inventory[to] = src
}

/** Every item id in the order of a sorted bag. */
const ITEM_ORDER = Object.keys(ITEM_NAMES) as ItemId[]

/**
 * clearing.md rule 7.1: merges equal stacks of the slots `first` and up, then orders them by ITEM_NAMES and rarity, highest
 * first, empty slots last. The slots before `first` stay as they are. MUTATES `inventory`.
 */
export function sortSlots(inventory: InventorySlot[], first: number): void {
  const stacks = inventory.slice(first).filter((slot) => slot !== null)
  stacks.sort((a, b) => ITEM_ORDER.indexOf(a.item) - ITEM_ORDER.indexOf(b.item) || RARITIES.indexOf(rarityOf(b)) - RARITIES.indexOf(rarityOf(a)))
  const sorted = inventory.slice(first).fill(null)
  for (const { item, count, rarity } of stacks) addItems(sorted, item, count, rarity)
  inventory.splice(first, sorted.length, ...sorted)
}

/**
 * The stack in the present player's selected hotbar slot as a fresh copy (`copyStack`), or null when the
 * slot is empty or the player is not present. Reads only (callers cannot mutate state through the result).
 */
export function selectedItem(state: FarmState, playerId: string): ItemStack | null {
  const player = getPlayer(state, playerId)
  if (player === null) return null
  const stack = player.inventory[player.selectedSlot] ?? null
  return stack === null ? null : copyStack(stack)
}
