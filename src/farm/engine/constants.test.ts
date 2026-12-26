import { describe, expect, it } from 'vitest'
import {
  CROPS,
  DAY_LENGTH_MINUTES,
  ITEM_NAMES,
  MAP_H,
  MAP_ROWS,
  MAP_W,
  MS_PER_DAY,
  MS_PER_GAME_MINUTE,
  SAVE_MIGRATIONS,
  SAVE_VERSION,
} from './constants.ts'

describe('MAP_ROWS (rule 5.1)', () => {
  it('has MAP_H rows of MAP_W legend characters', () => {
    expect(MAP_ROWS).toHaveLength(64)
    expect(MAP_H).toBe(64)
    expect(MAP_W).toBe(96)
    for (const row of MAP_ROWS) expect(row).toMatch(/^[.=1234#DSBQ~TF]{96}$/)
  })

  it('has exactly one each of D, S, B, Q, 1, 2, 3, 4 at the rule-5.2 tiles, and 5,086 soil tiles', () => {
    const all = MAP_ROWS.join('')
    const count = (ch: string): number => all.split(ch).length - 1
    for (const ch of ['D', 'S', 'B', 'Q', '1', '2', '3', '4']) expect(count(ch)).toBe(1)
    expect(count('.')).toBe(5086)
    const at = (x: number, y: number): string | undefined => MAP_ROWS[y]?.[x]
    expect(at(5, 4)).toBe('D')
    expect(at(14, 3)).toBe('S')
    expect(at(21, 4)).toBe('B')
    expect(at(16, 4)).toBe('Q')
    expect([at(4, 5), at(6, 5), at(3, 5), at(7, 5)]).toEqual(['1', '2', '3', '4'])
  })
})

describe('CROPS (rule 9)', () => {
  it('starts with the rule-9 table, in table order (crops.test.ts checks all twelve)', () => {
    const rows = Object.values(CROPS).slice(0, 6).map((c) => [c.id, c.name, c.seasons, c.growthDays, c.regrowDays, c.seedPrice, c.sellPrice])
    expect(rows).toEqual([
      ['dewbulb', 'Dewbulb', ['spring'], 3, null, 20, 50],
      ['sunpod', 'Sunpod', ['spring', 'summer'], 4, 2, 40, 30],
      ['flarecurl', 'Flarecurl', ['summer'], 5, null, 45, 120],
      ['brindlehusk', 'Brindlehusk', ['summer', 'autumn'], 4, null, 30, 70],
      ['duskgourd', 'Duskgourd', ['autumn', 'winter'], 6, null, 60, 170],
      ['snowknot', 'Snowknot', ['winter'], 2, null, 15, 35],
    ])
    for (const [key, def] of Object.entries(CROPS)) expect(def.id).toBe(key)
  })

  it('names every item per rule 12.1', () => {
    expect(Object.keys(ITEM_NAMES)).toHaveLength(126)
    expect(ITEM_NAMES.dewbulbSeed).toBe('Dewbulb seeds')
    expect(ITEM_NAMES.brindlehusk).toBe('Brindlehusk')
    expect(ITEM_NAMES.wateringCan).toBe('Watering can')
  })
})

describe('time and save constants', () => {
  it('MS_PER_DAY equals DAY_LENGTH_MINUTES * MS_PER_GAME_MINUTE', () => {
    expect(MS_PER_DAY).toBe(DAY_LENGTH_MINUTES * MS_PER_GAME_MINUTE)
    expect(MS_PER_DAY).toBe(480000)
  })

  it('has SAVE_VERSION - 1 migrations (rule 17.4)', () => {
    expect(SAVE_MIGRATIONS).toHaveLength(SAVE_VERSION - 1)
  })
})
