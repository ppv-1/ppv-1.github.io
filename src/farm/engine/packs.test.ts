import { describe, expect, it } from 'vitest'
import { CROPS, PACK_BAG, PACK_PRICES } from './constants.ts'
import { bagLeft, bagOf, drawSeeds } from './packs.ts'
import type { FarmState, PackCropId, PackSize } from './types.ts'

describe('packs', () => {
  it('gives the vector of rule 17.12', () => {
    expect(bagOf(1, 0).map((s) => s.slice(0, -4))).toEqual([
      'hastebloom', 'mistcup', 'charmwort', 'gildplum', 'echopod', 'charmwort', 'zestroot', 'mistcup', 'zestroot', 'charmwort',
      'gildplum', 'echopod', 'hastebloom', 'hastebloom', 'mistcup', 'hastebloom', 'echopod', 'mistcup', 'zestroot', 'zestroot',
    ])
    expect(drawSeeds(1, 0, 3)).toEqual(['hastebloomSeed', 'mistcupSeed', 'charmwortSeed'])
  })
  it('every bag of 1,000 seeds holds exactly the table counts', () => {
    for (let seed = 0; seed < 1000; seed++) {
      const counts: Record<string, number> = {}
      for (const s of bagOf(seed, seed % 7)) counts[s] = (counts[s] ?? 0) + 1
      for (const [c, n] of Object.entries(PACK_BAG)) expect(counts[`${c}Seed`]).toBe(n)
    }
  })
  it('a pack at draw 18 takes 2 seeds from bag 0 and the rest from bag 1', () => {
    expect(drawSeeds(1, 18, 5)).toEqual([...bagOf(1, 0).slice(18), ...bagOf(1, 1).slice(0, 3)])
  })
  it('bagLeft counts the rest of the current bag', () => {
    const st = (packDraws: number) => ({ seed: 1, packDraws }) as unknown as FarmState
    expect(bagLeft(st(0))).toEqual(PACK_BAG)
    const left = bagLeft(st(23))
    const want = bagOf(1, 1).slice(3)
    for (const c of Object.keys(PACK_BAG) as PackCropId[]) expect(left[c]).toBe(want.filter((s) => s === `${c}Seed`).length)
    expect(bagLeft(st(20))).toEqual(PACK_BAG)
  })
  it('AL-AC-49 the unluckiest pack sells for less than its price, the average one for more', () => {
    const crops = Object.keys(PACK_BAG) as PackCropId[]
    const worst = Math.min(...crops.map((c) => CROPS[c].sellPrice))
    const bag = crops.reduce((sum, c) => sum + PACK_BAG[c] * CROPS[c].sellPrice, 0)
    const rows = ([3, 5, 10] as const).map((size) => [size, PACK_PRICES[size], worst * size, (bag * size) / 20])
    expect(rows).toEqual([[3, 150, 120, 316.5], [5, 250, 200, 527.5], [10, 500, 400, 1055]])
  })
  it('AL-AC-49 the unluckiest pack really comes up, for every size, and none is worse', () => {
    const value = (seed: number, at: number, size: PackSize): number =>
      drawSeeds(seed, at, size).reduce((sum, s) => sum + CROPS[s.slice(0, -4) as PackCropId].sellPrice, 0)
    for (const size of [3, 5] as const) {
      let low = Infinity
      for (let seed = 0; seed < 3000; seed++) for (let at = 0; at < 20; at += size) low = Math.min(low, value(seed, at, size))
      expect(low).toBe(40 * size)
    }
    let low = Infinity
    for (let seed = 0; seed < 3000; seed++) for (let at = 0; at < 20; at++) low = Math.min(low, value(seed, at, 10))
    expect(low).toBeGreaterThanOrEqual(400)
    expect(low).toBeLessThan(PACK_PRICES[10])
  })
})
