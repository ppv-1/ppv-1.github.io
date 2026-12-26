import { describe, expect, it } from 'vitest'
import { MAP_W } from '../engine/index.ts'
import { addPlayer, makeState, setCrop, setPlot } from '../engine/test-helpers.ts'
import { CROP_WITHERED, FIELD_TILES, createFieldCodes, encodeField } from './encode.ts'
import type { FieldCodes } from './encode.ts'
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

/** The scan of every tile that encodeField replaced: the reference for its output. */
function fullScan(state: FarmState, prev: FieldCodes): number[] {
  const next = createFieldCodes()
  encodeField(state, next)
  const out: number[] = []
  for (let i = 0; i < FIELD_TILES; i++) {
    if (prev.plots[i] !== next.plots[i] || prev.crops[i] !== next.crops[i] || prev.rarities[i] !== next.rarities[i]) out.push(i)
  }
  return out
}

describe('encodeField', () => {
  it('gives the codes and changed tiles of a full scan over 200 random edits (CL-AC-7)', () => {
    const c = createFieldCodes()
    const s = makeState()
    let r = 1
    const rand = (n: number): number => (r = (r * 48271) % 2147483647) % n
    encodeField(s, c)
    for (let edit = 0; edit < 200; edit++) {
      const x = rand(8)
      const y = rand(8)
      const what = rand(4)
      if (what === 0) delete s.plots[String(idx(x, y))]
      else if (what === 1) setPlot(s, x, y, { watered: rand(2) === 1, crop: null })
      else setCrop(s, x, y, { kind: 'dewbulb', days: rand(4), withered: what === 3 })
      const before = { ...c, plots: c.plots.slice(), crops: c.crops.slice(), rarities: c.rarities.slice() }
      const expected = fullScan(s, before)
      const n = encodeField(s, c)
      expect(Array.from(c.changed.subarray(0, n))).toEqual(expected)
    }
  })
  it('reads O(plots) tiles, not the map', () => {
    const c = createFieldCodes()
    const s = makeState()
    for (let x = 0; x < 20; x++) setPlot(s, x, 8)
    let reads = 0
    s.plots = new Proxy(s.plots, { get: (t, k) => (reads++, Reflect.get(t, k)) })
    encodeField(s, c)
    reads = 0
    encodeField(s, c)
    expect(reads).toBeLessThanOrEqual(40)
  })
  it('reports every tile first, then nothing for an identical state', () => {
    const c = createFieldCodes()
    const s = deepFreeze(fixture())
    expect(encodeField(s, c)).toBe(FIELD_TILES)
    expect(encodeField(s, c)).toBe(0)
    expect(encodeField(structuredClone(s), c)).toBe(0)
  })
  it('writes codes: dry 1, wet 2; crops 1 + kind * 4 + stage; withered 65', () => {
    const c = createFieldCodes()
    const s = fixture()
    setCrop(s, 5, 8, { kind: 'snowknot', days: 2 }) // growthDays 2: ripe, stage 3
    setCrop(s, 6, 8, { kind: 'sunpod', days: 1, withered: true })
    encodeField(s, c)
    expect(c.plots[idx(3, 8)]).toBe(1)
    expect(c.plots[idx(4, 8)]).toBe(2)
    expect(c.plots[idx(2, 8)]).toBe(0)
    expect(c.crops[idx(3, 8)]).toBe(0)
    expect(c.crops[idx(4, 8)]).toBe(1)
    expect(c.crops[idx(5, 8)]).toBe(1 + 5 * 4 + 3)
    expect(c.crops[idx(6, 8)]).toBe(CROP_WITHERED)
    expect(CROP_WITHERED).toBe(65)
  })
  it('reports exactly one changed plot or stage', () => {
    const c = createFieldCodes()
    const s = fixture()
    encodeField(s, c)
    s.plots[String(idx(3, 8))].watered = true
    expect(encodeField(s, c)).toBe(1)
    expect(c.changed[0]).toBe(idx(3, 8))
    const plot = s.plots[String(idx(4, 8))]
    if (plot.crop) plot.crop.days = 3
    expect(encodeField(s, c)).toBe(1)
    expect(c.changed[0]).toBe(idx(4, 8))
    expect(encodeField(s, c)).toBe(0)
  })
  it('writes the rarity of a ripe crop, and reports a tile whose rarity alone changed', () => {
    const c = createFieldCodes()
    const s = makeState()
    setCrop(s, 4, 8, { kind: 'dewbulb', days: 3, rarity: 'epic' })
    setCrop(s, 5, 8, { kind: 'dewbulb', days: 3 })
    setCrop(s, 6, 8, { kind: 'dewbulb', days: 3, rarity: 'rare', withered: true })
    encodeField(s, c)
    expect([c.rarities[idx(4, 8)], c.rarities[idx(5, 8)], c.rarities[idx(6, 8)]]).toEqual([2, 0, 0])
    const crop = s.plots[String(idx(5, 8))].crop
    if (crop) crop.rarity = 'mythic'
    expect(encodeField(s, c)).toBe(1)
    expect(c.rarities[idx(5, 8)]).toBe(4)
  })
  it('does not change a day count that keeps the same stage', () => {
    const c = createFieldCodes()
    const s = makeState()
    setCrop(s, 1, 1, { kind: 'duskgourd', days: 0 })
    encodeField(s, c)
    // growthDays 6: days 1 and 2 are both stage 1
    const plot = s.plots[String(idx(1, 1))]
    if (plot.crop) plot.crop.days = 1
    expect(encodeField(s, c)).toBe(1)
    if (plot.crop) plot.crop.days = 2
    expect(encodeField(s, c)).toBe(0)
  })
})
