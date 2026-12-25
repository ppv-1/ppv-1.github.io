import { describe, expect, it } from 'vitest'
import type { TallyRow } from '../../engine/index.ts'
import { pennantHolders, recap, shownRecap } from './recap.ts'

const row = (playerId: string, over: Partial<TallyRow> = {}): TallyRow => ({ playerId, name: playerId.toUpperCase(), earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0, ...over })
const titles = (rows: TallyRow[]) => recap(rows).lines.map((l) => [l.playerId, l.title])

describe('recap (AL-AC-24)', () => {
  it('sorts by earned, then id, and names the top and the lightest', () => {
    expect(titles([row('a', { earned: 50 }), row('b', { earned: 200 }), row('c', { earned: 120 })])).toEqual([['b', 'top'], ['c', null], ['a', 'lightest']])
  })

  it('gives a title to everyone on a tie', () => {
    expect(titles([row('d', { earned: 10 }), row('c', { earned: 90 }), row('b', { earned: 10 }), row('a', { earned: 90 })])).toEqual([['a', 'top'], ['c', 'top'], ['b', 'lightest'], ['d', 'lightest']])
  })

  it('gives no title when all earned the same, also when that is nothing', () => {
    for (const earned of [0, 70]) {
      const result = recap([row('a', { earned, tilled: 1 }), row('b', { earned, watered: 1 })])
      expect(result.allEqual).toBe(true)
      expect(result.lines.map((l) => l.title)).toEqual([null, null])
    }
  })

  it('never calls a row of zeros the lightest purse, and needs two rows with work', () => {
    const result = recap([row('a', { earned: 80 }), row('b'), row('c', { earned: 20 })])
    expect(result.lines.map((l) => [l.playerId, l.title, l.note])).toEqual([['a', 'top', null], ['c', 'lightest', null], ['b', null, 'Took the day off']])
    const one = recap([row('a', { earned: 80 }), row('b')])
    expect(one.allEqual).toBe(false)
    expect(one.lines.map((l) => l.title)).toEqual([null, null])
    expect(recap([row('a'), row('b')]).allEqual).toBe(false)
    expect(recap([row('a', { earned: 5 })])).toMatchObject({ allEqual: false, lines: [{ title: null }] })
  })

  it('"Best at" takes the largest share, and a tie follows the field order', () => {
    const [a, b] = recap([row('a', { earned: 9, tilled: 5, watered: 38 }), row('b', { tilled: 5, watered: 62, harvested: 1 })]).lines
    expect(a?.note).toBe('Tilled 50 % of the soil')
    expect(b?.note).toBe('Harvested 100 % of the produce')
    expect(recap([row('a', { planted: 1, watered: 2 }), row('b', { planted: 2, watered: 4 })]).lines.map((l) => l.note)).toEqual(['Planted 33 % of the seeds', 'Planted 67 % of the seeds'])
    expect(recap([row('a', { watered: 1 }), row('b', { watered: 999 })]).lines[0]?.note).toBe('Watered 1 % of the crops')
  })
})

describe('cleared (CL-AC-28)', () => {
  it('can be "Best at", loses a tie, and is no day off', () => {
    const lines = recap([row('a', { cleared: 62 }), row('b', { cleared: 38, watered: 1 })]).lines
    expect(lines.map((l) => l.note)).toEqual(['Cleared 62 % of the overgrowth', 'Watered 100 % of the crops'])
    expect(recap([row('a', { harvested: 1, cleared: 1 }), row('b')]).lines[0]?.note).toBe('Harvested 100 % of the produce')
  })
})

describe('the recap setting (AL-AC-37)', () => {
  const rows = [row('a', { earned: 5, watered: 3 }), row('b', { earned: 9 })]

  it('topOnly hides only the lightest purse', () => {
    const full = shownRecap(rows, 'full')
    const top = shownRecap(rows, 'topOnly')
    expect(full?.lines.map((l) => l.title)).toEqual(['top', 'lightest'])
    expect(top).toEqual({ ...full, lines: full?.lines.map((l) => ({ ...l, title: l.title === 'lightest' ? null : l.title })) })
  })

  it('shows nothing when off or with one row', () => {
    expect(shownRecap(rows, 'off')).toBeNull()
    expect(shownRecap(rows.slice(0, 1), 'full')).toBeNull()
  })

  it('gives the pennant to the top earners, and to nobody when off', () => {
    expect([...pennantHolders(rows, 'full')]).toEqual(['b'])
    expect([...pennantHolders(rows, 'topOnly')]).toEqual(['b'])
    expect(pennantHolders(rows, 'off').size).toBe(0)
  })
})
