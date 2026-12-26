// Kick tables (specs/tet/engine.md rules 5 and 6). Offsets (dx, dy) with +y up, added to the origin.
import type { Cell, PieceKind, Rotation } from './types.ts'

type KickRow = readonly Cell[]

function row(...pairs: [number, number][]): KickRow {
  return Object.freeze(pairs.map(([x, y]) => Object.freeze({ x, y })))
}

const NONE: KickRow = row()

/** Index = from * 4 + to. Unused slots (same state) are empty. */
function table(entries: [Rotation, Rotation, KickRow][]): readonly KickRow[] {
  const t: KickRow[] = new Array<KickRow>(16).fill(NONE)
  for (const [from, to, kicks] of entries) t[from * 4 + to] = kicks
  return Object.freeze(t)
}

export const KICKS_JLSTZ = table([
  [0, 1, row([0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2])],
  [1, 0, row([0, 0], [1, 0], [1, -1], [0, 2], [1, 2])],
  [1, 2, row([0, 0], [1, 0], [1, -1], [0, 2], [1, 2])],
  [2, 1, row([0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2])],
  [2, 3, row([0, 0], [1, 0], [1, 1], [0, -2], [1, -2])],
  [3, 2, row([0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2])],
  [3, 0, row([0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2])],
  [0, 3, row([0, 0], [1, 0], [1, 1], [0, -2], [1, -2])],
])

export const KICKS_I = table([
  [0, 1, row([0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2])],
  [1, 0, row([0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2])],
  [1, 2, row([0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1])],
  [2, 1, row([0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1])],
  [2, 3, row([0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2])],
  [3, 2, row([0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2])],
  [3, 0, row([0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1])],
  [0, 3, row([0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1])],
])

export const KICKS_180 = table([
  [0, 2, row([0, 0], [0, 1], [1, 0], [-1, 0], [0, -1])],
  [2, 0, row([0, 0], [0, -1], [1, 0], [-1, 0], [0, 1])],
  [1, 3, row([0, 0], [1, 0], [0, 1], [0, -1], [-1, 0])],
  [3, 1, row([0, 0], [-1, 0], [0, 1], [0, -1], [1, 0])],
])

const O_KICKS: KickRow = row([0, 0])

/** The kick tests for a rotation of `kind` from `from` to `to` (quarter or half turn). */
export function getKicks(kind: PieceKind, from: Rotation, to: Rotation): KickRow {
  if (kind === 'O') return O_KICKS
  const idx = from * 4 + to
  if ((from + 2) % 4 === to) return KICKS_180[idx]
  return kind === 'I' ? KICKS_I[idx] : KICKS_JLSTZ[idx]
}
