import { afterEach, describe, expect, it, vi } from 'vitest'
import * as constants from './constants.ts'
import { CROPS, DEFAULT_SETTINGS, SEASONS } from './constants.ts'
import { boardOf } from './board.ts'
import { fnv1a } from './hash.ts'
import type { Order, WorldSettings } from './types.ts'

afterEach(() => {
  vi.doUnmock('./constants.ts')
  vi.resetModules()
})

const S = DEFAULT_SETTINGS
const shape = (o: Order[]) => o.map((x) => (x.kind === 'deliver' ? `${x.amount} ${x.crop}` : `${x.amount}`))

describe('boardOf', () => {
  it('gives the table of rule 3.10', () => {
    expect(shape(boardOf(1, 1, 'spring', 1, S))).toEqual(['5 sunpod', '7 dewbulb', '10 dewbulb', '15', '250'])
    expect(shape(boardOf(1, 1, 'summer', 1, S))).toEqual(['7 brindlehusk', '6 flarecurl', '16 brindlehusk', '17', '600'])
    expect(shape(boardOf(1, 1, 'autumn', 1, S))).toEqual(['6 brindlehusk', '5 duskgourd', '11 duskgourd', '18', '800'])
    expect(shape(boardOf(1, 1, 'winter', 1, S))).toEqual(['4 duskgourd', '9 snowknot', '11 duskgourd', '16', '800'])
  })
  it('pays the rewards of rule 3.11', () => {
    expect(boardOf(1, 1, 'spring', 1, S).map((o) => o.reward)).toEqual([225, 525, 875, 150, 100])
  })
  it('keeps A and B apart, every crop in season and C never regrowing, for 1,000 seeds', () => {
    for (let seed = 0; seed < 1000; seed++) {
      for (const season of SEASONS) {
        const [a, b, c] = boardOf(seed, 1, season, 1, S)
        if (a?.kind !== 'deliver' || b?.kind !== 'deliver' || c?.kind !== 'deliver') throw new Error('not deliver')
        expect(a.crop).not.toBe(b.crop)
        for (const o of [a, b, c]) expect(CROPS[o.crop].seasons).toContain(season)
        expect(CROPS[c.crop].regrowDays).toBeNull()
      }
    }
  })
  it('scales: size 4 in year 5 is 7.5 times the base, rounded up; year caps at 5', () => {
    const big = boardOf(1, 5, 'spring', 4, S)
    expect(big.map((o) => o.amount)[4]).toBe(1875)
    const one = boardOf(1, 1, 'spring', 1, S).map((o) => o.amount)
    boardOf(1, 1, 'spring', 4, S).forEach((o, i) => expect(o.amount).toBe(Math.ceil((one[i] ?? 0) * 2.5)))
    expect(boardOf(1, 9, 'spring', 4, S)[4]?.amount).toBe(1875)
  })
  it('follows the order setting and season length (rule 14.3)', () => {
    const at = (o: Partial<WorldSettings>) => boardOf(1, 1, 'spring', 1, { ...S, ...o }).map((x) => x.amount)
    expect(at({ orders: 'easy' })).toEqual([3, 4, 5, 8, 125])
    expect(at({ orders: 'hard' })).toEqual([8, 11, 15, 23, 375])
    expect(at({ seasonDays: 14 })).toEqual([10, 14, 20, 30, 250])
    expect(at({ orders: 'off' })).toEqual([])
  })
  it('with the Stock orders off, gives the boards from before the Stock update, whatever the animals', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, STOCK_ORDERS_ON: false }))
    const { boardOf } = await import('./board.ts')
    const levels = ['easy', 'normal', 'hard'] as const
    const parts: string[] = []
    for (let seed = 0; seed < 1000; seed++) {
      const settings = { orders: levels[seed % 3] ?? 'normal', seasonDays: seed % 2 === 0 ? 7 : 14 } as const
      for (const season of SEASONS) parts.push(JSON.stringify(boardOf(seed, 1 + (seed % 7), season, 1 + (seed % 4), settings, seed % 13)))
    }
    // Computed with the board.ts of the commit before the Stock update.
    expect(fnv1a(parts.join(''))).toBe('5fa30064')
  })
})

it('PANTRY_ORDERS_ON off: the extras of pantry.md rule 8.3 add no order', async () => {
  vi.resetModules()
  vi.doMock('./constants.ts', () => ({ ...constants, PANTRY_ORDERS_ON: false }))
  const { boardOf } = await import('./board.ts')
  for (const season of SEASONS) {
    expect(boardOf(1, 1, season, 1, DEFAULT_SETTINGS, 0, { catch: true, make: true })).toEqual(boardOf(1, 1, season, 1, DEFAULT_SETTINGS))
  }
})
