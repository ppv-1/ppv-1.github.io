import { BOARD_WIDTH, NEXT_COUNT, VISIBLE_ROWS } from '../engine/constants.ts'
import type { Cell } from '../engine/types.ts'

// Pure layout maths (specs/tet/ui.md rules 2 and 4). All results are integers in backing pixels.

export const LAYOUT = { cols: 22, colsVersus: 28, rows: 22 } as const

export const GHOST_ALPHA = 0.3 as const
export const HOLD_USED_ALPHA = 0.35 as const

export const CELL_PX_MIN = 12
export const CELL_PX_MAX = 64
/** Board rows drawn: 20 visible plus 2 buffer. */
export const DRAWN_ROWS = 22
// Re-exported so the rest of src/tet/render/ shares one source with the engine.
export { VISIBLE_ROWS, NEXT_COUNT }
export const BOARD_COLS = BOARD_WIDTH
export const METER_MAX_ROWS = 20

/** Fixed parts of the canvas, in cells: x from the left, r from the top (rule 2.3). */
export interface PartBox {
  readonly x: number
  readonly r: number
  readonly w: number
  readonly h: number
}

export const PARTS = {
  hold: { x: 0, r: 2, w: 5, h: 4 },
  meter: { x: 5, r: 2, w: 1, h: 20 },
  board: { x: 6, r: 2, w: 10, h: 20 },
  buffer: { x: 6, r: 0, w: 10, h: 2 },
  /** One next slot; slot i is at r = nextSlotRow(i). */
  next: { x: 17, r: 2, w: 5, h: 3 },
  mini: { x: 23, r: 2, w: 5, h: 20 },
} as const satisfies Record<string, PartBox>

/** Top-out marker cells, board coordinates: the columns every spawn shape covers. */
export const TOP_OUT_MARKER_CELLS: readonly Cell[] = [
  { x: 4, y: 19 },
  { x: 5, y: 19 },
]

export const HOLD_SLOT_ROWS = 4
export const NEXT_SLOT_ROWS = 3
const NEXT_SLOT_SPAN = 3

export function nextSlotRow(i: number): number {
  return PARTS.next.r + NEXT_SLOT_SPAN * i
}

/** Cell size that fits the available CSS box, an integer in 12..64. */
export function fitCell(availW: number, availH: number, dpr: number, versus: boolean): number {
  const cols = versus ? LAYOUT.colsVersus : LAYOUT.cols
  const raw = Math.floor(Math.min((availW * dpr) / cols, (availH * dpr) / LAYOUT.rows))
  if (!Number.isFinite(raw)) return CELL_PX_MIN
  return Math.min(CELL_PX_MAX, Math.max(CELL_PX_MIN, raw))
}

export function miniPx(cellPx: number): number {
  return Math.floor(cellPx / 2)
}

export function canvasSize(cellPx: number, versus: boolean): { w: number; h: number } {
  const cols = versus ? LAYOUT.colsVersus : LAYOUT.cols
  return { w: cols * cellPx, h: LAYOUT.rows * cellPx }
}

/** Canvas row index from the top for board row y (rows 0..21 are drawn). */
export function rowFromY(y: number): number {
  return DRAWN_ROWS - 1 - y
}

/** Top-left pixel of board cell (x, y). */
export function boardCellPx(x: number, y: number, cellPx: number): { x: number; y: number } {
  return { x: (PARTS.board.x + x) * cellPx, y: rowFromY(y) * cellPx }
}

/** Top-left pixel of mini-board cell (x, y), y 0..19, in `miniPx` steps. */
export function miniCellPx(x: number, y: number, cellPx: number): { x: number; y: number } {
  const m = miniPx(cellPx)
  return {
    x: PARTS.mini.x * cellPx + x * m,
    y: PARTS.mini.r * cellPx + (VISIBLE_ROWS - 1 - y) * m,
  }
}

export interface PreviewOffset {
  /** Column of the bounding box inside the slot, cells. */ col: number
  /** Row of the bounding box inside the slot, cells from the top. */ row: number
  minX: number
  maxY: number
  w: number
  h: number
}

/** Where a shape's bounding box sits inside a preview slot (rule 4.4). `cells` are shape offsets. */
export function previewOffset(cells: readonly Cell[], slotRows: number): PreviewOffset {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const c of cells) {
    if (c.x < minX) minX = c.x
    if (c.x > maxX) maxX = c.x
    if (c.y < minY) minY = c.y
    if (c.y > maxY) maxY = c.y
  }
  const w = maxX - minX + 1
  const h = maxY - minY + 1
  return {
    col: Math.floor((PARTS.hold.w - w) / 2),
    row: Math.floor((slotRows - h) / 2),
    minX,
    maxY,
    w,
    h,
  }
}

/** Grey rows shown in the meter: total pending rows, at most 20. */
export function meterRows(pending: readonly { readonly rows: number }[]): number {
  let sum = 0
  for (const b of pending) sum += b.rows
  return Math.min(METER_MAX_ROWS, sum)
}
