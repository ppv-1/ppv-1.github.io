import { describe, expect, it } from 'vitest'
import { MAP_W } from '../engine/index.ts'
import { addPlayer, makeState, setCrop, setPlot } from '../engine/test-helpers.ts'
import { CROP_WITHERED, FIELD_TILES, createFieldCodes, encodeField } from './encode.ts'
import type { FarmState } from '../engine/index.ts'

function deepFreeze<T extends object>(o: T): T {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v)
  return Object.freeze(o)
}
const idx = (x: number, y: number): number => y * MAP_W + x

function fixture(): FarmState {
  const s = makeState()
  addPlayer(s, 'p')
  setPlot(s, 3, 8)
  setCrop(s, 4, 8, { kind: 'dewbulb', days: 0 }, true)
  return s
}

describe('encodeField', () => {
  it('reports every tile first, then nothing for an identical state', () => {
    const c = createFieldCodes()
    const s = deepFreeze(fixture())
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(FIELD_TILES)
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(0)
    expect(encodeField(structuredClone(s), c.plots, c.crops, c.rarities, c.changed)).toBe(0)
  })
  it('writes codes: dry 1, wet 2; crops 1 + kind * 4 + stage; withered 25', () => {
    const c = createFieldCodes()
    const s = fixture()
    setCrop(s, 5, 8, { kind: 'snowknot', days: 2 }) // growthDays 2: ripe, stage 3
    setCrop(s, 6, 8, { kind: 'sunpod', days: 1, withered: true })
    encodeField(s, c.plots, c.crops, c.rarities, c.changed)
    expect(c.plots[idx(3, 8)]).toBe(1)
    expect(c.plots[idx(4, 8)]).toBe(2)
    expect(c.plots[idx(2, 8)]).toBe(0)
    expect(c.crops[idx(3, 8)]).toBe(0)
    expect(c.crops[idx(4, 8)]).toBe(1)
    expect(c.crops[idx(5, 8)]).toBe(1 + 5 * 4 + 3)
    expect(c.crops[idx(6, 8)]).toBe(CROP_WITHERED)
    expect(CROP_WITHERED).toBe(25)
  })
  it('reports exactly one changed plot or stage', () => {
    const c = createFieldCodes()
    const s = fixture()
    encodeField(s, c.plots, c.crops, c.rarities, c.changed)
    s.plots[String(idx(3, 8))].watered = true
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(1)
    expect(c.changed[0]).toBe(idx(3, 8))
    const plot = s.plots[String(idx(4, 8))]
    if (plot.crop) plot.crop.days = 3
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(1)
    expect(c.changed[0]).toBe(idx(4, 8))
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(0)
  })
  it('writes the rarity of a ripe crop, and reports a tile whose rarity alone changed', () => {
    const c = createFieldCodes()
    const s = makeState()
    setCrop(s, 4, 8, { kind: 'dewbulb', days: 3, rarity: 'epic' })
    setCrop(s, 5, 8, { kind: 'dewbulb', days: 3 })
    setCrop(s, 6, 8, { kind: 'dewbulb', days: 3, rarity: 'rare', withered: true })
    encodeField(s, c.plots, c.crops, c.rarities, c.changed)
    expect([c.rarities[idx(4, 8)], c.rarities[idx(5, 8)], c.rarities[idx(6, 8)]]).toEqual([2, 0, 0])
    const crop = s.plots[String(idx(5, 8))].crop
    if (crop) crop.rarity = 'mythic'
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(1)
    expect(c.rarities[idx(5, 8)]).toBe(4)
  })
  it('does not change a day count that keeps the same stage', () => {
    const c = createFieldCodes()
    const s = makeState()
    setCrop(s, 1, 1, { kind: 'duskgourd', days: 0 })
    encodeField(s, c.plots, c.crops, c.rarities, c.changed)
    // growthDays 6: days 1 and 2 are both stage 1
    const plot = s.plots[String(idx(1, 1))]
    if (plot.crop) plot.crop.days = 1
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(1)
    if (plot.crop) plot.crop.days = 2
    expect(encodeField(s, c.plots, c.crops, c.rarities, c.changed)).toBe(0)
  })
})
