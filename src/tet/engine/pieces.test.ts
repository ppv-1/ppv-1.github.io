import { describe, expect, it } from 'vitest'
import { getShapeCells } from './index.ts'
import type { PieceKind, Rotation } from './types.ts'

// Typed by hand from specs/tet/engine.md rule 4.
const EXPECTED: Record<PieceKind, [number, number][][]> = {
  T: [
    [[-1, 0], [0, 0], [1, 0], [0, 1]],
    [[0, 1], [0, 0], [0, -1], [1, 0]],
    [[1, 0], [0, 0], [-1, 0], [0, -1]],
    [[0, -1], [0, 0], [0, 1], [-1, 0]],
  ],
  J: [
    [[-1, 1], [-1, 0], [0, 0], [1, 0]],
    [[1, 1], [0, 1], [0, 0], [0, -1]],
    [[1, -1], [1, 0], [0, 0], [-1, 0]],
    [[-1, -1], [0, -1], [0, 0], [0, 1]],
  ],
  L: [
    [[1, 1], [-1, 0], [0, 0], [1, 0]],
    [[1, -1], [0, 1], [0, 0], [0, -1]],
    [[-1, -1], [1, 0], [0, 0], [-1, 0]],
    [[-1, 1], [0, 1], [0, 0], [0, -1]],
  ],
  S: [
    [[-1, 0], [0, 0], [0, 1], [1, 1]],
    [[0, 1], [0, 0], [1, 0], [1, -1]],
    [[1, 0], [0, 0], [0, -1], [-1, -1]],
    [[0, -1], [0, 0], [-1, 0], [-1, 1]],
  ],
  Z: [
    [[-1, 1], [0, 1], [0, 0], [1, 0]],
    [[1, 1], [1, 0], [0, 0], [0, -1]],
    [[-1, 0], [0, 0], [0, -1], [1, -1]],
    [[0, 1], [0, 0], [-1, 0], [-1, -1]],
  ],
  I: [
    [[-1, 0], [0, 0], [1, 0], [2, 0]],
    [[1, 1], [1, 0], [1, -1], [1, -2]],
    [[2, -1], [1, -1], [0, -1], [-1, -1]],
    [[0, -2], [0, -1], [0, 0], [0, 1]],
  ],
  O: [
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
  ],
}

const KINDS: PieceKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T']
const ROTS: Rotation[] = [0, 1, 2, 3]

function key(x: number, y: number): string {
  return `${x},${y}`
}

describe('shapes', () => {
  it('E-AC-1: getShapeCells returns the rule-4 table (28 cases)', () => {
    for (const k of KINDS) {
      for (const r of ROTS) {
        const got = getShapeCells(k, r).map((c) => [c.x, c.y])
        expect(got, `${k} ${r}`).toEqual(EXPECTED[k][r])
      }
    }
  })

  it('E-AC-2: the clockwise map takes state r to state r+1', () => {
    for (const k of ['J', 'L', 'S', 'T', 'Z', 'I'] as const) {
      for (const r of ROTS) {
        const next = ((r + 1) % 4) as Rotation
        const mapped = getShapeCells(k, r).map((c) =>
          k === 'I' ? key(c.y + 1, -c.x) : key(c.y, -c.x),
        )
        const want = getShapeCells(k, next).map((c) => key(c.x, c.y))
        expect(new Set(mapped), `${k} ${r}`).toEqual(new Set(want))
      }
    }
  })
})
