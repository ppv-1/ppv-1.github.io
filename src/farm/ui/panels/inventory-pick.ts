// Inventory panel logic (specs/farm/ui.md rule 8, inventory row): slot views, the pick-then-place reducer and
// arrow-key focus movement. Pure.
import { CROPS, HOTBAR_SLOTS, INVENTORY_SLOTS, rarityOf, STORAGE_ON, validateIntent } from '../../engine/index.ts'
import type { FarmState, InventorySlot, ItemId, Rarity } from '../../engine/index.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { packCropText } from './packs.ts'
import { pantryFacts } from './pantry-text.ts'
import { stackName } from './rarity-text.ts'
import { cropFacts } from './rows.ts'
import { itemFrame } from './upgrades.ts'

/** `picked` is the slot chosen first, or null. */
export interface PickState {
  picked: number | null
}
export type PickAction = { type: 'pick'; slot: number } | { type: 'cancel' }
/** `move` is the `moveItem` the shell sends (`session.send({ type: 'moveItem', ...move })`), or null. */
export interface PickResult {
  state: PickState
  move: { from: number; to: number } | null
}

export const PICK_START: PickState = Object.freeze({ picked: null })

/**
 * A first pick remembers the slot; a pick of another slot gives one move and clears the pick; a pick of the same
 * slot or `cancel` (Escape) clears it with no move. The engine decides move, merge or swap, and rejects an empty
 * source itself, so an empty first slot may still be picked.
 */
export function pickReduce(state: PickState, action: PickAction): PickResult {
  if (action.type === 'cancel' || state.picked === action.slot) return { state: PICK_START, move: null }
  if (state.picked === null) return { state: { picked: action.slot }, move: null }
  return { state: PICK_START, move: { from: state.picked, to: action.slot } }
}

/** One of the 24 inventory slots, ready to draw. Empty slots have `item` null, `name` "" and `count` 0. */
export interface InventorySlotView {
  /** 0..23. */ slot: number
  item: ItemId | null
  /** Common for tools, seeds and an empty slot. */ rarity: Rarity
  /** `itemFrame`, or "" for an empty slot. */ frame: string
  /** "Epic Dewbulb"; "" for an empty slot. */ name: string
  count: number
  /** The count as text when above 1, else "". */ countText: string
  /** The hotbar's selected slot. */ selected: boolean
  /** `factsOf` for seeds and produce; null for tools and empty slots (rule 17.2). */ facts: string | null
}

/** `cropFacts`, and for a seed or crop with an effect what it does (almanac.md rule 17.6); for the rest what machines, rod and fish are about (pantry.md rule 7.6). */
function factsOf(state: FarmState, item: ItemId, rarity: Rarity): string | null {
  const facts = [cropFacts(item, rarity), pantryFacts(state, item, rarity)].filter(Boolean).join(' ') || null
  const crop = Object.values(CROPS).find((c) => c.effect !== null && (item === c.id || item === `${c.id}Seed`))
  return crop === undefined ? facts : `${facts} ${packCropText(crop.id, state.settings)?.short}`
}

/** One view for each slot of a bag or a chest. */
export function slotViews(state: FarmState, stacks: readonly InventorySlot[], selectedSlot: number | null): InventorySlotView[] {
  return stacks.map((stack, slot) => {
    const count = stack?.count ?? 0
    const rarity = stack === null ? 'common' : rarityOf(stack)
    return {
      slot,
      item: stack?.item ?? null,
      rarity,
      frame: stack === null ? '' : itemFrame(stack.item, state.upgrades),
      name: stack === null ? '' : stackName(stack.item, rarity),
      count,
      countText: count > 1 ? String(count) : '',
      selected: selectedSlot === slot,
      facts: stack === null ? null : factsOf(state, stack.item, rarity),
    }
  })
}

/** All INVENTORY_SLOTS slots of the player in slot order; empty views when the player is absent. */
export function inventorySlots(state: FarmState, playerId: string): InventorySlotView[] {
  const player = state.players[playerId]
  return slotViews(state, player?.inventory ?? Array.from({ length: INVENTORY_SLOTS }, () => null), player?.selectedSlot ?? null)
}

/** The bag's Sort button (clearing.md rule 7.1); null until storage is released. */
export function sortBag(state: FarmState, playerId: string): { disabledText: string | null } | null {
  if (!STORAGE_ON) return null
  const reason = validateIntent(state, { type: 'sortBag', t: state.time, playerId })
  return { disabledText: reason === null ? null : REJECT_MESSAGES[reason] }
}

export type FocusDirection = 'up' | 'down' | 'left' | 'right'

/** Arrow-key focus across the grid of rows of HOTBAR_SLOTS; stops at the edges (no wrap). */
export function stepFocus(slot: number, direction: FocusDirection): number {
  const col = slot % HOTBAR_SLOTS
  switch (direction) {
    case 'left':
      return col === 0 ? slot : slot - 1
    case 'right':
      return col === HOTBAR_SLOTS - 1 || slot + 1 >= INVENTORY_SLOTS ? slot : slot + 1
    case 'up':
      return slot - HOTBAR_SLOTS < 0 ? slot : slot - HOTBAR_SLOTS
    case 'down':
      return slot + HOTBAR_SLOTS >= INVENTORY_SLOTS ? slot : slot + HOTBAR_SLOTS
  }
}
