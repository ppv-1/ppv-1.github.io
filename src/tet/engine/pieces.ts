// Piece shapes (specs/tet/engine.md rule 4). Offsets (cx, cy), +y up, in the listed order.
import type { Cell, PieceKind, Rotation } from './types.ts'

type ShapeRow = readonly [readonly Cell[], readonly Cell[], readonly Cell[], readonly Cell[]]

function cells(...pairs: [number, number][]): readonly Cell[] {
  return Object.freeze(pairs.map(([x, y]) => Object.freeze({ x, y })))
}

const O_CELLS = cells([0, 0], [1, 0], [0, 1], [1, 1])

export const SHAPES: Readonly<Record<PieceKind, ShapeRow>> = {
  T: [
    cells([-1, 0], [0, 0], [1, 0], [0, 1]),
    cells([0, 1], [0, 0], [0, -1], [1, 0]),
    cells([1, 0], [0, 0], [-1, 0], [0, -1]),
    cells([0, -1], [0, 0], [0, 1], [-1, 0]),
  ],
  J: [
    cells([-1, 1], [-1, 0], [0, 0], [1, 0]),
    cells([1, 1], [0, 1], [0, 0], [0, -1]),
    cells([1, -1], [1, 0], [0, 0], [-1, 0]),
    cells([-1, -1], [0, -1], [0, 0], [0, 1]),
  ],
  L: [
    cells([1, 1], [-1, 0], [0, 0], [1, 0]),
    cells([1, -1], [0, 1], [0, 0], [0, -1]),
    cells([-1, -1], [1, 0], [0, 0], [-1, 0]),
    cells([-1, 1], [0, 1], [0, 0], [0, -1]),
  ],
  S: [
    cells([-1, 0], [0, 0], [0, 1], [1, 1]),
    cells([0, 1], [0, 0], [1, 0], [1, -1]),
    cells([1, 0], [0, 0], [0, -1], [-1, -1]),
    cells([0, -1], [0, 0], [-1, 0], [-1, 1]),
  ],
  Z: [
    cells([-1, 1], [0, 1], [0, 0], [1, 0]),
    cells([1, 1], [1, 0], [0, 0], [0, -1]),
    cells([-1, 0], [0, 0], [0, -1], [1, -1]),
    cells([0, 1], [0, 0], [-1, 0], [-1, -1]),
  ],
  I: [
    cells([-1, 0], [0, 0], [1, 0], [2, 0]),
    cells([1, 1], [1, 0], [1, -1], [1, -2]),
    cells([2, -1], [1, -1], [0, -1], [-1, -1]),
    cells([0, -2], [0, -1], [0, 0], [0, 1]),
  ],
  O: [O_CELLS, O_CELLS, O_CELLS, O_CELLS],
}

export function shapeOf(kind: PieceKind, rotation: Rotation): readonly Cell[] {
  return SHAPES[kind][rotation]
}
