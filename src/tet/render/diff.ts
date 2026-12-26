import type { Board } from '../engine/types.ts'
import { slotForCell } from './slices.ts'

// Board encoder with a change flag (specs/tet/ui.md rule 7.4). Pure and allocation-free after setup.

export const BOARD_CODES = 400

// An empty first board would equal the zeroed array, so priming is tracked per output array.
const primed = new WeakSet<Uint8Array>()

/**
 * Write `slot + 1` per cell (0 = empty) into `out`, index y * 10 + x. Returns true when anything
 * differs from the previous call on the same `out` (always true on the first call).
 */
export function encodeBoard(board: Board, out: Uint8Array, toppedOut = false): boolean {
  let changed = !primed.has(out)
  const cells = board.cells
  for (let i = 0; i < BOARD_CODES; i++) {
    const cell = cells[i]
    const code = cell === null ? 0 : slotForCell(cell, toppedOut) + 1
    if (out[i] !== code) {
      out[i] = code
      changed = true
    }
  }
  primed.add(out)
  return changed
}

/** Make the next `encodeBoard` on `out` report a change (new game). */
export function forgetEncoded(out: Uint8Array): void {
  primed.delete(out)
}
