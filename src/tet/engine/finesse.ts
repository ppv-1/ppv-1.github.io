// Finesse minimum (specs/tet/engine.md rule 16.4): breadth-first search on an empty board from the
// spawn state. The search does not depend on the placement, so one distance table per kind is
// built on first use and kept. It is a pure function of the constants: determinism holds.
import { collides, createBoard } from './board.ts'
import { SPAWN_X, SPAWN_Y } from './constants.ts'
import { getKicks } from './kicks.ts'
import { shapeOf } from './pieces.ts'
import type { Cell, PieceKind, Rotation } from './types.ts'

const EMPTY = createBoard()
const TURNS = [1, 3, 2] as const
const tables = new Map<PieceKind, Map<string, number>>()

/** The footprint of a set of cells: (x, y - minY), order-independent. */
export function footprintKey(cells: readonly Cell[]): string {
  let minY = Infinity
  for (const c of cells) minY = Math.min(minY, c.y)
  return cells
    .map((c) => c.x * 100 + (c.y - minY))
    .sort((a, b) => a - b)
    .join(',')
}

function footprintOf(kind: PieceKind, r: Rotation, x: number, y: number): string {
  return footprintKey(shapeOf(kind, r).map((c) => ({ x: x + c.x, y: y + c.y })))
}

function buildTable(kind: PieceKind): Map<string, number> {
  const best = new Map<string, number>()
  const seen = new Set<string>()
  const queue: [number, number, Rotation, number][] = [[SPAWN_X, SPAWN_Y, 0, 0]]
  seen.add(`${SPAWN_X},${SPAWN_Y},0`)
  const visit = (x: number, y: number, r: Rotation, d: number): void => {
    const key = `${x},${y},${r}`
    if (seen.has(key)) return
    seen.add(key)
    queue.push([x, y, r, d])
  }
  for (let head = 0; head < queue.length; head++) {
    const [x, y, r, d] = queue[head]
    const fp = footprintOf(kind, r, x, y)
    if (!best.has(fp)) best.set(fp, d)
    for (const dx of [-1, 1]) {
      if (!collides(EMPTY, kind, r, x + dx, y)) visit(x + dx, y, r, d + 1)
      let n = 0
      while (!collides(EMPTY, kind, r, x + dx * (n + 1), y)) n++
      if (n > 0) visit(x + dx * n, y, r, d + 1)
    }
    for (const turn of TURNS) {
      const to = ((r + turn) % 4) as Rotation
      for (const k of getKicks(kind, r, to)) {
        if (collides(EMPTY, kind, to, x + k.x, y + k.y)) continue
        visit(x + k.x, y + k.y, to, d + 1)
        break
      }
    }
  }
  return best
}

/** Minimum inputs to reach the footprint of `cells`, or -1 if no input sequence reaches it. */
export function finesseMinimum(kind: PieceKind, cells: readonly Cell[]): number {
  let table = tables.get(kind)
  if (table === undefined) {
    table = buildTable(kind)
    tables.set(kind, table)
  }
  return table.get(footprintKey(cells)) ?? -1
}
