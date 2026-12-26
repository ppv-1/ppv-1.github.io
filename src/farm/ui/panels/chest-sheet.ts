// The storage chest sheet: two stacked trays and the move bar (specs/farm/clearing.md rules 6.6 and 10.4). Pure.
import { CHEST_SLOTS, chestAt, HOTBAR_SLOTS, INVENTORY_SLOTS, isToolId, rarityOf, tileIndex } from '../../engine/index.ts'
import type { FarmState, InventorySlot, ItemId, Rarity, RejectReason, TileXY } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { slotViews, stepFocus } from './inventory-pick.ts'
import type { FocusDirection, InventorySlotView } from './inventory-pick.ts'
import { stackName } from './rarity-text.ts'
import { clampQuantity } from './rows.ts'
import { itemFrame } from './upgrades.ts'

export type TraySide = 'chest' | 'bag'
export interface TrayPos {
  side: TraySide
  /** 0..23 on either side. */ slot: number
}
/** The picked stack as the player saw it. */
export interface ChestPick extends TrayPos {
  item: ItemId
  rarity: Rarity
  count: number
}
export interface ChestUi {
  pick: ChestPick | null
  quantity: number
  /** The last refusal or remark, or null. */ note: string | null
  /** A `store` is on its way: the button waits, and a changed stack is not somebody else's doing. The time of the press in real ms, or null. */ sentAt: number | null
}
export type ChestAction =
  | { type: 'pick'; side: TraySide; slot: number }
  | { type: 'quantity'; value: number }
  | { type: 'press'; nowMs: number }
  | { type: 'escape' }
  /** The local player's `stored` event. */
  | { type: 'stored' }
  /** The local player's `rejected` event of a `store`. */
  | { type: 'refused'; reason: RejectReason }
  /** The farm may have changed. `running` is false while the session drops actions. */
  | { type: 'sync'; nowMs: number; running: boolean }
export interface ChestStep {
  /** The same object when nothing changed. */ ui: ChestUi
  /** Where focus goes; null leaves it. */ focus: 'button' | TrayPos | null
  send: Extract<LocalAction, { type: 'store' }> | null
  close: boolean
}

export const CHEST_START: ChestUi = Object.freeze({ pick: null, quantity: 1, note: null, sentAt: null })
export const BAG_NOTE = REJECT_MESSAGES.cannotStore
const PICK_PROMPT = 'Pick a stack to move it.'
const CHANGED_NOTE = 'That stack has changed.'
const LOST_NOTE = 'That did not go through. Try again.'
/** How long a move waits for its answer, real ms: a co-op action or its answer can be lost. */
export const ANSWER_MS = 3000

function traySlots(state: FarmState, me: string, tile: TileXY, side: TraySide): readonly InventorySlot[] {
  return (side === 'chest' ? chestAt(state, tileIndex(tile.x, tile.y)) : state.players[me]?.inventory) ?? []
}

/** Rules 10.4e, f, i and k. */
export function chestReduce(ui: ChestUi, action: ChestAction, state: FarmState, me: string, tile: TileXY): ChestStep {
  const step = (next: ChestUi, focus: ChestStep['focus'] = null, send: ChestStep['send'] = null): ChestStep => ({ ui: next, focus, send, close: false })
  const { pick } = ui
  const home: TrayPos | null = pick === null ? null : { side: pick.side, slot: pick.slot }
  switch (action.type) {
    case 'pick': {
      const { side, slot } = action
      const stack = traySlots(state, me, tile, side)[slot] ?? null
      if (stack === null || ui.sentAt !== null) return step(ui)
      if (isToolId(stack.item)) return step({ ...ui, note: BAG_NOTE })
      return step({ ...CHEST_START, pick: { side, slot, item: stack.item, rarity: rarityOf(stack), count: stack.count }, quantity: stack.count }, 'button')
    }
    case 'quantity':
      return step(pick === null ? ui : { ...ui, quantity: clampQuantity(action.value, pick.count) })
    case 'press': {
      if (pick === null || ui.sentAt !== null) return step(ui)
      const to = pick.side === 'chest' ? 'bag' : 'chest'
      return step({ ...ui, note: null, sentAt: action.nowMs }, null, { type: 'store', to, tx: tile.x, ty: tile.y, slot: pick.slot, item: pick.item, count: ui.quantity })
    }
    case 'escape':
      return pick === null ? { ...step(ui), close: true } : step(CHEST_START, home)
    case 'stored':
      return ui.sentAt !== null ? step(CHEST_START, home) : step(ui)
    case 'refused':
      return ui.sentAt !== null ? step({ ...ui, note: REJECT_MESSAGES[action.reason], sentAt: null }) : step(ui)
    case 'sync': {
      if (chestAt(state, tileIndex(tile.x, tile.y)) === null) return { ...step(ui), close: true }
      const lost = ui.sentAt !== null && (!action.running || action.nowMs - ui.sentAt >= ANSWER_MS)
      if (pick === null || (ui.sentAt !== null && !lost)) return step(ui)
      const stack = traySlots(state, me, tile, pick.side)[pick.slot] ?? null
      const same = stack !== null && stack.item === pick.item && stack.count === pick.count && rarityOf(stack) === pick.rarity
      if (!same) return step({ ...CHEST_START, note: CHANGED_NOTE }, home)
      return step(lost ? { ...ui, note: LOST_NOTE, sentAt: null } : ui)
    }
  }
}

export interface TraySlot extends InventorySlotView {
  side: TraySide
  /** A tool: `aria-disabled`, but it keeps focus. */ locked: boolean
  picked: boolean
}
export interface MoveBar {
  /** The bar's sentence with nothing picked, or the remark above the button. */ text: string | null
  picked: {
    frame: string
    name: string
    rarity: Rarity
    /** "40 in your bag", "40 in the chest". */ where: string
    max: number
    quantity: number
    /** "Store 40", "Take 40". */ button: string
  } | null
}
export interface ChestView {
  chest: TraySlot[]
  bag: TraySlot[]
  /** "9 of 24 slots used". */ usedText: string
  bar: MoveBar
}

function moveBar(state: FarmState, { pick, quantity, note }: ChestUi): MoveBar {
  if (pick === null) return { text: note ?? PICK_PROMPT, picked: null }
  const inBag = pick.side === 'bag'
  return {
    text: note,
    picked: {
      frame: itemFrame(pick.item, state.upgrades),
      name: stackName(pick.item, pick.rarity),
      rarity: pick.rarity,
      where: `${pick.count} in ${inBag ? 'your bag' : 'the chest'}`,
      max: pick.count,
      quantity,
      button: `${inBag ? 'Store' : 'Take'} ${quantity}`,
    },
  }
}

/** Null when the chest is gone. */
export function chestView(state: FarmState, me: string, tile: TileXY, ui: ChestUi): ChestView | null {
  const slots = chestAt(state, tileIndex(tile.x, tile.y))
  if (slots === null) return null
  const tray = (side: TraySide): TraySlot[] =>
    slotViews(state, traySlots(state, me, tile, side), side === 'bag' ? (state.players[me]?.selectedSlot ?? null) : null).map((view) => ({
      ...view,
      side,
      locked: isToolId(view.item),
      picked: ui.pick?.side === side && ui.pick.slot === view.slot,
    }))
  return {
    chest: tray('chest'),
    bag: tray('bag'),
    usedText: `${slots.filter((stack) => stack !== null).length} of ${CHEST_SLOTS} slots used`,
    bar: moveBar(state, ui),
  }
}

/** Rule 10.4j: the chest's first stack, else the bag's first stack that can be stored, else the first chest slot. */
export function openingFocus(state: FarmState, me: string, tile: TileXY): TrayPos {
  for (const side of ['chest', 'bag'] as const) {
    const slot = traySlots(state, me, tile, side).findIndex((stack) => stack !== null && !isToolId(stack.item))
    if (slot >= 0) return { side, slot }
  }
  return { side: 'chest', slot: 0 }
}

/** Rule 10.4g: as in the bag, and between the trays in the same column. */
export function stepTray({ side, slot }: TrayPos, direction: FocusDirection): TrayPos {
  const next = stepFocus(slot, direction)
  if (next === slot && side === 'chest' && direction === 'down') return { side: 'bag', slot: slot % HOTBAR_SLOTS }
  if (next === slot && side === 'bag' && direction === 'up') return { side: 'chest', slot: INVENTORY_SLOTS - HOTBAR_SLOTS + slot }
  return { side, slot: next }
}
