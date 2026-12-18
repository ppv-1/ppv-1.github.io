// Board operations (specs/engine.md rules 1, 10, 11, 17.4, 17.5, 19). All in place, no per-call
// allocation on the hot paths (collision and ghost run every tick).
import { BOARD_HEIGHT, BOARD_WIDTH, FNV_OFFSET, FNV_PRIME } from './constants.ts'
import { shapeOf } from './pieces.ts'
import type { Board, BoardCell, Cell, CellKind, Piece, PieceKind, Rotation } from './types.ts'

const BOARD_CELLS = BOARD_WIDTH * BOARD_HEIGHT

export function createBoard(): Board {
  return { width: BOARD_WIDTH, height: BOARD_HEIGHT, cells: new Array<BoardCell>(BOARD_CELLS).fill(null) }
}

/** True if (x, y) is outside the board or filled (rule "collision"). */
export function isBlocked(board: Board, x: number, y: number): boolean {
  if (x < 0 || x >= BOARD_WIDTH || y < 0 || y >= BOARD_HEIGHT) return true
  return board.cells[y * BOARD_WIDTH + x] !== null
}

export function collides(board: Board, kind: PieceKind, rotation: Rotation, x: number, y: number): boolean {
  const shape = shapeOf(kind, rotation)
  for (let i = 0; i < shape.length; i++) {
    if (isBlocked(board, x + shape[i].x, y + shape[i].y)) return true
  }
  return false
}

/** Rows the piece can move down before colliding (0 when grounded). */
export function dropDistance(board: Board, piece: Piece): number {
  let d = 0
  while (!collides(board, piece.kind, piece.rotation, piece.x, piece.y - d - 1)) d++
  return d
}

export function isGrounded(board: Board, piece: Piece): boolean {
  return collides(board, piece.kind, piece.rotation, piece.x, piece.y - 1)
}

export function pieceCells(piece: Piece): Cell[] {
  return shapeOf(piece.kind, piece.rotation).map((c) => ({ x: piece.x + c.x, y: piece.y + c.y }))
}

export function writePiece(board: Board, piece: Piece): void {
  const shape = shapeOf(piece.kind, piece.rotation)
  for (let i = 0; i < shape.length; i++) {
    board.cells[(piece.y + shape[i].y) * BOARD_WIDTH + piece.x + shape[i].x] = piece.kind
  }
}

function rowFull(board: Board, y: number): boolean {
  const base = y * BOARD_WIDTH
  for (let x = 0; x < BOARD_WIDTH; x++) if (board.cells[base + x] === null) return false
  return true
}

/**
 * Removes full rows and moves the rows above down. Pushes the removed y values (ascending) to
 * `rows` and a copy of each removed row to `kinds`. Returns the number of rows removed.
 */
export function clearFullRows(board: Board, rows: number[], kinds: CellKind[][]): number {
  const cells = board.cells
  let w = 0
  for (let y = 0; y < BOARD_HEIGHT; y++) {
    const base = y * BOARD_WIDTH
    if (rowFull(board, y)) {
      rows.push(y)
      kinds.push(cells.slice(base, base + BOARD_WIDTH) as CellKind[])
      continue
    }
    if (w !== y) {
      const dst = w * BOARD_WIDTH
      for (let x = 0; x < BOARD_WIDTH; x++) cells[dst + x] = cells[base + x]
    }
    w++
  }
  for (let i = w * BOARD_WIDTH; i < BOARD_CELLS; i++) cells[i] = null
  return rows.length
}

/** Filled cells in rows 40 - n .. 39, sorted by y then x: what n rising rows would push out. */
export function overflowCells(board: Board, n: number): Cell[] {
  const out: Cell[] = []
  for (let y = BOARD_HEIGHT - n; y < BOARD_HEIGHT; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) {
      if (board.cells[y * BOARD_WIDTH + x] !== null) out.push({ x, y })
    }
  }
  return out
}

/** One garbage row (rule 17.5): 'G' everywhere except null at `hole`. */
export function garbageRow(hole: number): BoardCell[] {
  const row = new Array<BoardCell>(BOARD_WIDTH).fill('G')
  row[hole] = null
  return row
}

/** Moves every row up by n and fills rows 0..n-1 with garbage. The caller checks overflow first. */
export function insertGarbageRows(board: Board, n: number, hole: number): void {
  const cells = board.cells
  for (let i = BOARD_CELLS - 1; i >= n * BOARD_WIDTH; i--) cells[i] = cells[i - n * BOARD_WIDTH]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) cells[y * BOARD_WIDTH + x] = x === hole ? null : 'G'
  }
}

const CELL_CODE: Readonly<Record<CellKind, number>> = { Z: 1, L: 2, O: 3, S: 4, I: 5, J: 6, T: 7, G: 8 }

/** FNV-1a 32-bit over the cell codes (rule 19). */
export function hashBoard(board: Board): string {
  let h = FNV_OFFSET
  for (let i = 0; i < BOARD_CELLS; i++) {
    const c = board.cells[i]
    h ^= c === null ? 0 : CELL_CODE[c]
    h = Math.imul(h, FNV_PRIME) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
