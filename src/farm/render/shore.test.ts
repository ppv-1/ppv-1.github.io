import { describe, expect, it } from 'vitest'
import { shoreOverlays } from './shore.ts'

describe('shoreOverlays', () => {
  const pond = (x: number, y: number): boolean => x >= 0 && x < 3 && y >= 0 && y < 3
  it('puts edge pieces on the sides facing land', () => {
    expect(shoreOverlays(0, 1, pond)).toEqual(['w'])
    expect(shoreOverlays(1, 0, pond)).toEqual(['n'])
  })
  it('puts two edges and no diagonal on a pond corner', () => {
    expect(shoreOverlays(0, 0, pond).sort()).toEqual(['n', 'w'])
  })
  it('adds a corner piece for an inner corner only', () => {
    const l = (x: number, y: number): boolean => pond(x, y) && !(x === 2 && y === 0)
    expect(shoreOverlays(1, 1, l)).toEqual(['ne'])
    expect(shoreOverlays(1, 1, pond)).toEqual([])
  })
})
