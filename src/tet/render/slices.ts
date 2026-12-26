import type { CellKind } from '../engine/types.ts'

// Mino strip geometry (specs/tet/ui.md rule 3). Pure: no Pixi, so it is unit-testable.

export const STRIP_WIDTH = 372
export const STRIP_HEIGHT = 30
export const SLOT_SIZE = 30
export const SLOT_COUNT = 12
/** Slots 0..10 are spaced 31 px apart. */
const SLOT_STRIDE = 31
/** The cross is not on the stride: it starts at 342, not 31 * 11. */
const CROSS_X = 342

export const SLOT_FLASH = 7
export const SLOT_GARBAGE = 8
export const SLOT_TOPPED_OUT = 10
export const SLOT_CROSS = 11

export interface SlotRect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export function slotRect(slot: number): SlotRect {
  if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT) {
    throw new RangeError(`slot out of range: ${slot}`)
  }
  const x = slot === SLOT_CROSS ? CROSS_X : SLOT_STRIDE * slot
  return { x, y: 0, w: SLOT_SIZE, h: SLOT_SIZE }
}

const KIND_SLOT: Readonly<Record<CellKind, number>> = {
  Z: 0,
  L: 1,
  O: 2,
  S: 3,
  I: 4,
  J: 5,
  T: 6,
  G: SLOT_GARBAGE,
}

/** Slot for a filled cell; every filled cell is dark grey on a topped-out board. */
export function slotForCell(cell: CellKind, toppedOut: boolean): number {
  return toppedOut ? SLOT_TOPPED_OUT : KIND_SLOT[cell]
}
