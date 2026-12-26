import { describe, expect, it, vi } from 'vitest'
import type { FarmState, ItemId, Season } from '../../engine/index.ts'
import { fillInventory, setCrop, setEnergy, setPlot, setSlot } from '../../engine/test-helpers.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { contextAction } from '../target.ts'
import { animal, BELOW, keyOf, ME, penFarm, stockFarm } from '../session/test-stock.ts'
import { hintLines, treeText } from './hint.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
}))

const lines = (state: FarmState) => hintLines(state, ME, BELOW, contextAction(state, ME, BELOW), REJECT_MESSAGES)
const none = { hint: '', second: '', note: '' }

describe('the two keys on a pen (SK-AC-44)', () => {
  it('has E, then Space, when both work', () => {
    const state = penFarm('quibbin', [animal({ tended: true }), animal(), animal()], 7, 'feedMix', 20)
    expect(lines(state)).toEqual({ hint: 'E: Tend the Quibbin (2 of 3)', second: 'Space: Add 8 feed mix', note: '' })
  })

  it('leaves out the key that would be refused', () => {
    const full = penFarm('quibbin', [animal()], 15, 'feedMix', 20)
    expect(lines(full)).toEqual({ ...none, hint: 'E: Tend the Quibbin' })
    const tended = penFarm('quibbin', [animal({ tended: true })], 5, 'snowknot', 20)
    expect(lines(tended)).toEqual({ ...none, hint: 'Space: Add 2 snowknots' })
    tended.pen.trough = 10
    expect(lines(tended).hint).toBe('Space: Add 1 snowknot')
    tended.pen.trough = 15
    expect(lines(tended)).toEqual(none)
    const tired = penFarm('quibbin', [animal()], 0, 'feedMix', 20)
    setEnergy(tired, ME, 0)
    expect(lines(tired)).toEqual(none)
  })

  it('collects first, unless nothing fits in the bag', () => {
    const state = penFarm('quibbin', [animal({ product: 'rare' }), animal()])
    expect(lines(state)).toEqual({ ...none, hint: 'E: Collect' })
    fillInventory(state, ME, { item: 'feedMix', count: 99 })
    setSlot(state, ME, 0, { item: 'feedMix', count: 99 })
    expect(lines(state)).toEqual({ ...none, hint: 'Space: Add 15 feed mix' })
  })

  it('names the animal that moves in and what the hoe does', () => {
    expect(lines(penFarm(null, [], 0, 'fennockCrate')).hint).toBe('Space: Move in the Fennock')
    expect(lines(penFarm('quibbin', [animal({ tended: true })], 0, 'fennockCrate'))).toEqual(none)
    expect(lines(penFarm(null, [], 0, 'hoe')).hint).toBe('Space: Lift pen')
    expect(lines(penFarm('quibbin', [animal({ tended: true }), animal()], 0, 'hoe')).second).toBe('Space: Crate the Quibbin (happiness is lost)')
    // The engine keeps a tended animal until the morning, so there is no key to offer.
    expect(lines(penFarm('quibbin', [animal({ tended: true })], 0, 'hoe'))).toEqual(none)
  })
})

describe('trees (rule 15.3d)', () => {
  it('say how far they are', () => {
    const at = (season: Season, day: number, days: number) => {
      const state = stockFarm()
      Object.assign(state, { season, day })
      return treeText(state, { kind: 'veilpear', days })
    }
    expect(at('winter', 1, 3)).toBe('Veilpear: grown in 4 nights')
    expect(at('winter', 1, 6)).toBe('Veilpear: grown in 1 night')
    expect(at('spring', 7, 8)).toBe('Veilpear: fruit in 2 nights')
    expect(at('summer', 5, 7)).toBe('Veilpear: fruit in 3 nights')
    expect(at('summer', 6, 7)).toBe('Veilpear: no fruit until spring')
    expect(at('autumn', 1, 9)).toBe('Veilpear: no fruit until spring')
    expect(at('autumn', 1, 10)).toBe('Veilpear: ripe')
  })

  it('keep that line under a key', () => {
    const state = stockFarm('hoe')
    state.trees[keyOf(BELOW)] = { kind: 'rustquince', days: 2 }
    expect(lines(state)).toEqual({ hint: 'Space: Dig up Rustquince (starts again as a sapling)', second: '', note: 'Rustquince: grown in 5 nights' })
    setSlot(state, ME, 0, { item: 'wateringCan', count: 1 })
    expect(lines(state)).toEqual({ ...none, hint: 'Rustquince: grown in 5 nights' })
    state.trees[keyOf(BELOW)] = { kind: 'rustquince', days: 10 }
    expect(lines(state)).toEqual({ hint: 'E: Collect', second: '', note: 'Rustquince: ripe' })
  })
})

describe('soil, compost and fences', () => {
  it('names what is placed', () => {
    const texts = (['pen', 'veilpearSapling', 'railFence', 'fieldGate', 'paver'] satisfies ItemId[]).map((item) => lines(stockFarm(item)).hint)
    expect(texts).toEqual(['Space: Place pen', 'Space: Plant Veilpear sapling', 'Space: Place rail fence', 'Space: Place field gate', 'Space: Place paving slab'])
    const blocked = stockFarm('pen')
    blocked.channels = [Number(keyOf(BELOW))]
    expect(lines(blocked).hint).toBe('A pen needs 3 by 3 tiles of free soil.')
  })

  it('shows the compost of a plot as a second line', () => {
    const state = stockFarm('quickCompost')
    setPlot(state, BELOW.x, BELOW.y)
    expect(lines(state)).toEqual({ ...none, hint: 'Space: Add quick compost' })
    state.plots[keyOf(BELOW)] = { watered: false, crop: null, compost: 'rich' }
    expect(lines(state)).toEqual({ hint: REJECT_MESSAGES.alreadyComposted, second: '', note: 'Rich compost' })
    setCrop(state, BELOW.x, BELOW.y, { kind: 'dewbulb', days: 1 })
    expect(lines(state)).toEqual({ ...none, hint: 'Space: Add quick compost to Dewbulb, 2 days to ripe' })
  })

  it('names a fence and how to lift it', () => {
    const state = stockFarm()
    state.decor[keyOf(BELOW)] = 'railFence'
    expect(lines(state).hint).toBe('Rail fence. Lift it with the Hoe.')
    setSlot(state, ME, 0, { item: 'hoe', count: 1 })
    expect(lines(state).hint).toBe('Space: Lift rail fence')
  })
})
