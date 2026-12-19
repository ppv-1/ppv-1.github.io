import { describe, expect, it } from 'vitest'
import { CROPS, GROWTH_STAGES, SEASONS } from './constants.ts'
import { CROP_IDS, SEED_IDS, TOOL_IDS } from './common.ts'
import { cropDef, cropStage, growsIn, isRipe, sellPrice } from './crops.ts'
import type { CropDef, CropId } from './types.ts'

const RULE_9_TABLE: readonly CropDef[] = [
  { id: 'dewbulb', name: 'Dewbulb', seasons: ['spring'], growthDays: 3, regrowDays: null, seedPrice: 20, sellPrice: 50 },
  { id: 'sunpod', name: 'Sunpod', seasons: ['spring', 'summer'], growthDays: 4, regrowDays: 2, seedPrice: 40, sellPrice: 30 },
  { id: 'flarecurl', name: 'Flarecurl', seasons: ['summer'], growthDays: 5, regrowDays: null, seedPrice: 45, sellPrice: 120 },
  { id: 'brindlehusk', name: 'Brindlehusk', seasons: ['summer', 'autumn'], growthDays: 4, regrowDays: null, seedPrice: 30, sellPrice: 70 },
  { id: 'duskgourd', name: 'Duskgourd', seasons: ['autumn', 'winter'], growthDays: 6, regrowDays: null, seedPrice: 60, sellPrice: 170 },
  { id: 'snowknot', name: 'Snowknot', seasons: ['winter'], growthDays: 2, regrowDays: null, seedPrice: 15, sellPrice: 35 },
]

/** Rule 9.4 results: stages for days 0..g, keyed by growth days g. */
const STAGE_TABLE: Readonly<Record<number, readonly number[]>> = {
  2: [0, 1, 3],
  3: [0, 1, 2, 3],
  4: [0, 1, 1, 2, 3],
  5: [0, 1, 1, 2, 2, 3],
  6: [0, 1, 1, 1, 2, 2, 3],
}

describe('crops (rule 9)', () => {
  it('G-AC-16 CROPS equals the rule-9 table, in table order', () => {
    expect(Object.values(CROPS)).toEqual(RULE_9_TABLE)
    expect(CROP_IDS).toEqual(RULE_9_TABLE.map((c) => c.id))
    for (const def of RULE_9_TABLE) expect(cropDef(def.id)).toEqual(def)
  })

  it('G-AC-16 every season has a crop, every season but winter at least two; growth days 2..6', () => {
    const perSeason = SEASONS.map((s) => CROP_IDS.filter((c) => growsIn(c, s)).length)
    expect(perSeason).toEqual([2, 3, 2, 2])
    for (const n of perSeason) expect(n).toBeGreaterThanOrEqual(1)
    for (const n of perSeason.slice(0, 3)) expect(n).toBeGreaterThanOrEqual(2)
    for (const c of CROP_IDS) {
      expect(cropDef(c).growthDays).toBeGreaterThanOrEqual(2)
      expect(cropDef(c).growthDays).toBeLessThanOrEqual(6)
    }
    expect(CROP_IDS.filter((c) => cropDef(c).regrowDays !== null)).toEqual(['sunpod'])
  })

  it('G-AC-13 cropStage returns the rule-9.4 table for growth 2..6 and every days value', () => {
    for (const [g, stages] of Object.entries(STAGE_TABLE)) {
      const kind = CROP_IDS.find((c) => cropDef(c).growthDays === Number(g)) as CropId
      expect(kind).toBeDefined()
      expect(stages.map((_, days) => cropStage({ kind, days, withered: false }))).toEqual(stages)
      expect(cropStage({ kind, days: Number(g), withered: true })).toBe(GROWTH_STAGES - 1)
      expect(cropStage({ kind, days: Number(g) + 1, withered: false })).toBe(GROWTH_STAGES - 1)
    }
  })

  it('isRipe needs days == growthDays and not withered', () => {
    expect(isRipe({ kind: 'dewbulb', days: 3, withered: false })).toBe(true)
    expect(isRipe({ kind: 'dewbulb', days: 2, withered: false })).toBe(false)
    expect(isRipe({ kind: 'dewbulb', days: 3, withered: true })).toBe(false)
    expect(isRipe({ kind: 'sunpod', days: 4, withered: false })).toBe(true)
  })

  it('growsIn follows the seasons column', () => {
    expect(growsIn('sunpod', 'spring')).toBe(true)
    expect(growsIn('sunpod', 'summer')).toBe(true)
    expect(growsIn('sunpod', 'autumn')).toBe(false)
    expect(growsIn('snowknot', 'winter')).toBe(true)
    expect(growsIn('dewbulb', 'winter')).toBe(false)
  })

  it('sellPrice is the crop sell price for produce, null for tools and seeds', () => {
    for (const c of CROP_IDS) expect(sellPrice(c)).toBe(CROPS[c].sellPrice)
    for (const s of SEED_IDS) expect(sellPrice(s)).toBeNull()
    for (const t of TOOL_IDS) expect(sellPrice(t)).toBeNull()
  })
})
