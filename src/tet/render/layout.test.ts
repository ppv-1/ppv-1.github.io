import { describe, it, expect } from 'vitest'
import {
  LAYOUT,
  GHOST_ALPHA,
  HOLD_USED_ALPHA,
  PARTS,
  fitCell,
  miniPx,
  previewOffset,
  meterRows,
  canvasSize,
  rowFromY,
  boardCellPx,
  nextSlotRow,
  miniCellPx,
  TOP_OUT_MARKER_CELLS,
} from './layout.ts'
import type { Cell } from '../engine/types.ts'

// Shape offsets at rotation 0, typed from specs/tet/engine.md rule 4.
const SHAPES: Record<string, Cell[]> = {
  T: [{ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }],
  J: [{ x: -1, y: 1 }, { x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }],
  L: [{ x: 1, y: 1 }, { x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }],
  S: [{ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
  Z: [{ x: -1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }],
  I: [{ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }],
  O: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
}

describe('LAYOUT and constants', () => {
  it('has the grid of ui.md rule 2.2', () => {
    expect(LAYOUT).toEqual({ cols: 22, colsVersus: 28, rows: 22 })
  })
  it('alpha constants', () => {
    expect(GHOST_ALPHA).toBe(0.3)
    expect(HOLD_USED_ALPHA).toBe(0.35)
  })
})

describe('fitCell', () => {
  it('matches the spec examples', () => {
    expect(fitCell(1280, 720, 1, false)).toBe(32)
    expect(fitCell(1280, 720, 1.5, true)).toBe(49)
  })
  it('always returns an integer in 12..64', () => {
    for (const dpr of [1, 1.25, 1.5, 2, 3]) {
      for (const [w, h] of [[1, 1], [0, 0], [300, 200], [1280, 720], [5000, 5000]]) {
        for (const v of [false, true]) {
          const c = fitCell(w, h, dpr, v)
          expect(Number.isInteger(c)).toBe(true)
          expect(c).toBeGreaterThanOrEqual(12)
          expect(c).toBeLessThanOrEqual(64)
        }
      }
    }
    expect(fitCell(10, 10, 1, false)).toBe(12)
    expect(fitCell(9000, 9000, 1, false)).toBe(64)
    expect(fitCell(Number.NaN, 700, 1, false)).toBe(12)
  })
})

describe('positions', () => {
  it('every position is an integer for integer cellPx', () => {
    for (let c = 12; c <= 64; c++) {
      const vals: number[] = []
      for (const p of [PARTS.hold, PARTS.meter, PARTS.board, PARTS.buffer, PARTS.mini]) {
        vals.push(p.x * c, p.r * c, p.w * c, p.h * c)
      }
      for (let i = 0; i < 5; i++) vals.push(PARTS.next.x * c, nextSlotRow(i) * c)
      for (const v of vals) expect(Number.isInteger(v)).toBe(true)
    }
  })
  it('matches the table of rule 2.3', () => {
    expect(PARTS.hold).toEqual({ x: 0, r: 2, w: 5, h: 4 })
    expect(PARTS.meter).toEqual({ x: 5, r: 2, w: 1, h: 20 })
    expect(PARTS.board).toEqual({ x: 6, r: 2, w: 10, h: 20 })
    expect(PARTS.buffer).toEqual({ x: 6, r: 0, w: 10, h: 2 })
    expect(PARTS.next.x).toBe(17)
    expect([0, 1, 2, 3, 4].map(nextSlotRow)).toEqual([2, 5, 8, 11, 14])
    expect(PARTS.mini.x).toBe(23)
    expect(PARTS.mini.r).toBe(2)
  })
  it('miniPx is floor(cellPx / 2)', () => {
    expect(miniPx(31)).toBe(15)
    expect(miniPx(12)).toBe(6)
    expect(miniPx(49)).toBe(24)
  })
  it('row y maps to r = 21 - y', () => {
    expect(rowFromY(0)).toBe(21)
    expect(rowFromY(19)).toBe(2)
    expect(rowFromY(21)).toBe(0)
  })
  it('board cell pixel position', () => {
    expect(boardCellPx(0, 0, 30)).toEqual({ x: 180, y: 630 })
    expect(boardCellPx(9, 19, 30)).toEqual({ x: 450, y: 60 })
    expect(boardCellPx(4, 21, 10)).toEqual({ x: 100, y: 0 })
  })
  it('mini cell pixel position uses miniPx steps', () => {
    // cellPx 31 -> miniPx 15; mini region x = 23 * 31, y = 2 * 31
    expect(miniCellPx(0, 19, 31)).toEqual({ x: 713, y: 62 })
    expect(miniCellPx(9, 0, 31)).toEqual({ x: 713 + 135, y: 62 + 19 * 15 })
  })
  it('canvas size', () => {
    expect(canvasSize(32, false)).toEqual({ w: 704, h: 704 })
    expect(canvasSize(32, true)).toEqual({ w: 896, h: 704 })
  })
  it('top-out marker cells', () => {
    expect(TOP_OUT_MARKER_CELLS).toEqual([{ x: 4, y: 19 }, { x: 5, y: 19 }])
  })
})

describe('previewOffset', () => {
  it('column is 0 for I, 1 for O and 1 for Z L S J T, in both slot heights', () => {
    for (const rows of [3, 4]) {
      expect(previewOffset(SHAPES.I, rows).col).toBe(0)
      expect(previewOffset(SHAPES.O, rows).col).toBe(1)
      for (const k of ['Z', 'L', 'S', 'J', 'T']) expect(previewOffset(SHAPES[k], rows).col).toBe(1)
    }
  })
  it('row is floor((slotRows - h) / 2)', () => {
    // I is 1 tall, O is 2 tall, the rest are 2 tall.
    expect(previewOffset(SHAPES.I, 3).row).toBe(1)
    expect(previewOffset(SHAPES.I, 4).row).toBe(1)
    expect(previewOffset(SHAPES.O, 3).row).toBe(0)
    expect(previewOffset(SHAPES.O, 4).row).toBe(1)
    expect(previewOffset(SHAPES.T, 3).row).toBe(0)
    expect(previewOffset(SHAPES.T, 4).row).toBe(1)
  })
  it('reports the bounding box', () => {
    const o = previewOffset(SHAPES.T, 3)
    expect(o.minX).toBe(-1)
    expect(o.maxY).toBe(1)
    expect(o.w).toBe(3)
    expect(o.h).toBe(2)
  })
})

describe('meterRows', () => {
  it('is min(20, sum of rows)', () => {
    expect(meterRows([{ rows: 3 }, { rows: 2 }])).toBe(5)
    expect(meterRows([])).toBe(0)
    expect(meterRows([{ rows: 15 }, { rows: 10 }])).toBe(20)
  })
})
