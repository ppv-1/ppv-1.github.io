import { describe, expect, it } from 'vitest'
import { MAX_SHEET, PAD, pack, type Placement } from './pack.ts'

function overlaps(a: Placement, b: Placement): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function checkPacking(width: number, height: number, placements: readonly Placement[]): void {
  expect(width).toBeLessThanOrEqual(MAX_SHEET)
  expect(height).toBeLessThanOrEqual(MAX_SHEET)
  for (const p of placements) {
    expect(p.x).toBeGreaterThanOrEqual(PAD)
    expect(p.y).toBeGreaterThanOrEqual(PAD)
    expect(p.x + p.w + PAD).toBeLessThanOrEqual(width)
    expect(p.y + p.h + PAD).toBeLessThanOrEqual(height)
  }
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) expect(overlaps(placements[i], placements[j])).toBe(false)
  }
}

describe('pack', () => {
  it('places mixed sizes inside the sheet without overlap, in input order', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ name: `s${i}`, w: 16 * (1 + (i % 3)), h: 8 + 8 * (i % 4) }))
    const packed = pack(items)
    expect(packed.placements.map((p) => p.name)).toEqual(items.map((i) => i.name))
    checkPacking(packed.width, packed.height, packed.placements)
  })

  it('is deterministic', () => {
    const items = [{ name: 'a', w: 16, h: 16 }, { name: 'b', w: 32, h: 32 }, { name: 'c', w: 16, h: 24 }]
    expect(pack(items)).toEqual(pack(items))
  })

  it('moves to a 1024-wide sheet when 512 is too tall and fails past 1024 x 1024', () => {
    const tall = Array.from({ length: 40 }, (_, i) => ({ name: `t${i}`, w: 200, h: 100 }))
    expect(pack(tall).width).toBe(1024)
    const huge = Array.from({ length: 100 }, (_, i) => ({ name: `h${i}`, w: 300, h: 300 }))
    expect(() => pack(huge)).toThrow(/do not fit/)
  })
})
