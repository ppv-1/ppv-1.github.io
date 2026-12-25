import { describe, expect, it } from 'vitest'
import { MAP_H, MAP_W, MAX_LUCK, RARITIES, RARITY_PER_MILLE, RARITY_SALT } from './constants.ts'
import { rarityOf, rollRarity, settingsLuck, withRarity } from './rarity.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'

describe('rarity', () => {
  it('CL-AC-4 gives the table of clearing.md rule 1.9', () => {
    const table = [
      [673, 460, 'common', 'common'],
      [674, 194, 'rare', 'rare'],
      [680, 6, 'legendary', 'legendary'],
      [681, 326, 'common', 'rare'],
      [689, 45, 'epic', 'epic'],
    ] as const
    for (const [tile, draw, normal, lucky] of table) {
      expect(nextInt(stream(1, 2 * 6144 + tile, RARITY_SALT), 1000)).toBe(draw)
      expect([1, 2].map((luck) => rollRarity(1, 2, tile, luck))).toEqual([normal, lucky])
    }
  })
  it('luck 0 is always common and the same inputs give the same rarity', () => {
    for (let t = 0; t < 500; t++) expect(rollRarity(9, 4, t, 0)).toBe('common')
    expect(rollRarity(9, 4, 77, 1)).toBe(rollRarity(9, 4, 77, 1))
  })
  it('matches the table over 100,000 rolls, and lucky doubles the rare chances', () => {
    for (const [luck, mult] of [[1, 1], [2, 2]] as const) {
      const counts: Record<string, number> = {}
      for (let i = 0; i < 100000; i++) {
        const r = rollRarity(11, Math.floor(i / (MAP_W * MAP_H)), i % (MAP_W * MAP_H), luck)
        counts[r] = (counts[r] ?? 0) + 1
      }
      for (const r of RARITIES) {
        const want = r === 'common' ? 1000 - 220 * mult : RARITY_PER_MILLE[r] * mult
        expect(Math.abs(((counts[r] ?? 0) / 100000) * 1000 - want)).toBeLessThan(5)
      }
    }
  })
  it('caps luck at MAX_LUCK', () => {
    for (let t = 0; t < 300; t++) expect(rollRarity(2, 3, t, 99)).toBe(rollRarity(2, 3, t, MAX_LUCK))
  })
  it('settingsLuck and rarity helpers', () => {
    expect(['off', 'normal', 'lucky'].map((rarity) => settingsLuck({ rarity: rarity as 'off' }))).toEqual([0, 1, 2])
    expect(rarityOf({})).toBe('common')
    expect(rarityOf({ rarity: 'epic' })).toBe('epic')
    expect(withRarity({ a: 1, rarity: 'rare' as const }, 'common')).toEqual({ a: 1 })
    expect(withRarity({ a: 1 }, 'mythic')).toEqual({ a: 1, rarity: 'mythic' })
  })
})
