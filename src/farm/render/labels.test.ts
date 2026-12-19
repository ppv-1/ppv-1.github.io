import { describe, expect, it } from 'vitest'
import { LABEL_CLEAR_PX, placeLabels } from './labels.ts'
import type { Plate } from './labels.ts'

const plate = (id: string, x: number, bottom: number, w = 80, h = 20): Plate => ({ id, x, bottom, w, h })

describe('placeLabels (ui.md rule 15.11)', () => {
  it('two players side by side at the same y: the lower id counts as higher and moves up 2 px clear', () => {
    expect(LABEL_CLEAR_PX).toBe(2)
    const out = placeLabels([plate('b', 110, 200), plate('a', 100, 200)])
    expect(out.get('b')).toBe(200)
    expect(out.get('a')).toBe(200 - 20 - 2)
  })

  it('the plate higher on the screen moves, not the lower one', () => {
    const out = placeLabels([plate('a', 100, 210), plate('b', 120, 200)])
    expect(out.get('a')).toBe(210)
    expect(out.get('b')).toBe(210 - 20 - 2)
  })

  it('three in a row stack upward in y order', () => {
    const out = placeLabels([plate('a', 100, 200), plate('b', 110, 200), plate('c', 120, 200)])
    expect(out.get('c')).toBe(200)
    expect(out.get('b')).toBe(178)
    expect(out.get('a')).toBe(156)
  })

  it('plates far apart, or already clear, do not move', () => {
    const out = placeLabels([plate('a', 100, 200), plate('b', 300, 200), plate('c', 100, 150)])
    expect([out.get('a'), out.get('b'), out.get('c')]).toEqual([200, 200, 150])
  })
})
