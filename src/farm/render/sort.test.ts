import { describe, expect, it } from 'vitest'
import { artPos } from './test-art.ts'
import { compareSorted } from './sort.ts'
import type { SortKey } from './sort.ts'

const prop = (footY: number, x: number, id: string): SortKey => ({ footY, kind: 'prop', x, id })
const player = (footY: number, x: number, id: string): SortKey => ({ footY, kind: 'player', x, id })

describe('compareSorted', () => {
  it('orders by foot y first', () => {
    expect(compareSorted(prop(10, 0, 'a'), player(20, 0, 'a'))).toBeLessThan(0)
    expect(compareSorted(player(30, 0, 'a'), prop(20, 99, 'z'))).toBeGreaterThan(0)
  })
  it('puts props before players on a tie, then x, then id', () => {
    expect(compareSorted(prop(80, 5, 'b'), player(80, 1, 'a'))).toBeLessThan(0)
    expect(compareSorted(player(80, 1, 'a'), prop(80, 5, 'b'))).toBeGreaterThan(0)
    expect(compareSorted(player(80, 1, 'z'), player(80, 2, 'a'))).toBeLessThan(0)
    expect(compareSorted(player(80, 1, 'a'), player(80, 1, 'b'))).toBeLessThan(0)
    expect(compareSorted(player(80, 1, 'a'), player(80, 1, 'a'))).toBe(0)
  })
  it('a player at y 5500 sorts after the house (foot y 80)', () => {
    const house = prop(5 * 16, 88, 'house')
    expect(compareSorted(house, player(artPos(5500), 72, 'p'))).toBeLessThan(0)
  })
  it('sorts a mixed list stably by the rules', () => {
    const list = [player(88, 72, 'p1'), prop(80, 88, 'house'), prop(88, 72, 'tree'), player(88, 60, 'p0')]
    list.sort(compareSorted)
    expect(list.map((k) => k.id)).toEqual(['house', 'tree', 'p0', 'p1'])
  })
})
