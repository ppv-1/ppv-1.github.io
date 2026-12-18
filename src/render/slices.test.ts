import { describe, it, expect } from 'vitest'
import { slotRect, slotForCell, STRIP_WIDTH, STRIP_HEIGHT, SLOT_COUNT } from './slices.ts'
import type { CellKind } from '../engine/types.ts'

describe('slotRect', () => {
  it('slots 0..10 start at 31 * i', () => {
    const xs = [0, 31, 62, 93, 124, 155, 186, 217, 248, 279, 310]
    for (let i = 0; i <= 10; i++) {
      expect(slotRect(i)).toEqual({ x: xs[i], y: 0, w: 30, h: 30 })
    }
  })
  it('slot 11 starts at 342, not 341', () => {
    expect(slotRect(11)).toEqual({ x: 342, y: 0, w: 30, h: 30 })
    expect(slotRect(11).x).not.toBe(31 * 11)
  })
  it('all 12 rects lie inside the 372 x 30 strip', () => {
    expect(STRIP_WIDTH).toBe(372)
    expect(STRIP_HEIGHT).toBe(30)
    expect(SLOT_COUNT).toBe(12)
    for (let i = 0; i < 12; i++) {
      const r = slotRect(i)
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.x + r.w).toBeLessThanOrEqual(372)
      expect(r.y + r.h).toBeLessThanOrEqual(30)
    }
  })
  it('rejects an invalid slot', () => {
    expect(() => slotRect(12)).toThrow(RangeError)
    expect(() => slotRect(-1)).toThrow(RangeError)
    expect(() => slotRect(1.5)).toThrow(RangeError)
  })
})

describe('slotForCell', () => {
  it('maps Z L O S I J T to 0..6 and G to 8', () => {
    const kinds: CellKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T']
    kinds.forEach((k, i) => expect(slotForCell(k, false)).toBe(i))
    expect(slotForCell('G', false)).toBe(8)
  })
  it('maps every non-null cell to 10 when topped out', () => {
    const kinds: CellKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T', 'G']
    for (const k of kinds) expect(slotForCell(k, true)).toBe(10)
  })
  it('never returns 9', () => {
    const kinds: CellKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T', 'G']
    for (const k of kinds) {
      expect(slotForCell(k, false)).not.toBe(9)
      expect(slotForCell(k, true)).not.toBe(9)
    }
  })
})
