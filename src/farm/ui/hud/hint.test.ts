import { describe, expect, it } from 'vitest'
import { plotAt, tileIndex } from '../../engine/index.ts'
import type { FarmState, RejectReason } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, setCrop, setEnergy, setPlot, setSelectedSlot, setSlot } from '../../engine/test-helpers.ts'
import { hintFor } from './hint.ts'

function farm() {
  const state = makeState()
  addPlayer(state, 'p1')
  return state
}

// A stand-in message table: hud/ takes messages as a parameter, so tests need not import messages.ts.
const MESSAGES = new Proxy({} as Record<RejectReason, string>, { get: (_t, key) => `msg:${String(key)}` })
const SOIL = { x: 4, y: 6 } // below spawn 0, which faces down

function setPlotWatered(state: FarmState): void {
  const plot = plotAt(state, SOIL.x, SOIL.y)
  if (plot !== null) plot.watered = true
}

describe('hintFor (FU-AC-32)', () => {
  it('hoe on untilled soil gives Space: Till', () => {
    expect(hintFor(farm(), 'p1', SOIL, 'none', MESSAGES)).toBe('Space: Till')
  })

  it('can on a dry plot gives Space: Water; a seed on a tilled plot gives Space: Plant', () => {
    const state = farm()
    setPlot(state, SOIL.x, SOIL.y)
    setSelectedSlot(state, 'p1', 1)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('Space: Water')
    setSelectedSlot(state, 'p1', 2)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('Space: Plant Dewbulb seeds')
  })

  it('a ripe crop gives E: Harvest with the crop name', () => {
    const state = farm()
    setCrop(state, SOIL.x, SOIL.y, { kind: 'dewbulb', days: 3 })
    expect(hintFor(state, 'p1', SOIL, 'harvest', MESSAGES)).toBe('E: Harvest Dewbulb')
  })

  it('the board gives E: Read the board', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 16, y: 5 }, facing: 'up' })
    expect(hintFor(state, 'p1', { x: 16, y: 4 }, 'orders', MESSAGES)).toBe('E: Read the board')
  })

  it('the door gives E: Sleep', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 5, y: 5 }, facing: 'up' })
    expect(hintFor(state, 'p1', { x: 5, y: 4 }, 'sleep', MESSAGES)).toBe('E: Sleep')
  })

  it('the counter gives E: Open shop when open and the closed message when closed', () => {
    const state = makeState({ clockMs: clockMsAt(6, 0) })
    addPlayer(state, 'p1', { tile: { x: 14, y: 4 }, facing: 'up' })
    expect(hintFor(state, 'p1', { x: 14, y: 3 }, 'shop', MESSAGES)).toBe('msg:shopClosed')
    state.clockMs = clockMsAt(10, 0)
    expect(hintFor(state, 'p1', { x: 14, y: 3 }, 'shop', MESSAGES)).toBe('E: Open shop')
  })

  it('on a storm day the days to ripe count the two days of growth tonight', () => {
    const state = makeState({ seed: 1, day: 2 }) // a storm (almanac.md rule 2.4)
    addPlayer(state, 'p1')
    setCrop(state, SOIL.x, SOIL.y, { kind: 'dewbulb', days: 0 })
    setPlotWatered(state)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('Dewbulb: watered, 2 days to ripe')
    setCrop(state, SOIL.x, SOIL.y, { kind: 'dewbulb', days: 2 })
    setPlotWatered(state)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('Dewbulb: watered, 1 day to ripe')
  })

  it('0 energy gives the noEnergy message', () => {
    const state = farm()
    setEnergy(state, 'p1', 0)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('msg:noEnergy')
  })

  it('asleep gives E: Get up; no target and no context gives nothing', () => {
    const state = makeState()
    addPlayer(state, 'p1', { asleep: true })
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('E: Get up')
    expect(hintFor(farm(), 'p1', null, 'none', MESSAGES)).toBe('')
  })
})

describe('hintFor planted tiles (FU-AC-58)', () => {
  const planted = (crop: { days?: number; withered?: boolean }, watered: boolean, slot: number, energy = 100) => {
    const state = farm()
    setCrop(state, SOIL.x, SOIL.y, { kind: 'dewbulb', ...crop }, watered)
    setSelectedSlot(state, 'p1', slot)
    setEnergy(state, 'p1', energy)
    return hintFor(state, 'p1', SOIL, 'none', MESSAGES)
  }

  it('a dry growing crop: the can waters it, anything else reports the state', () => {
    expect(planted({ days: 0 }, false, 1)).toBe('Space: Water Dewbulb, 3 days to ripe')
    expect(planted({ days: 2 }, false, 1)).toBe('Space: Water Dewbulb, 1 day to ripe')
    expect(planted({ days: 0 }, false, 0)).toBe('Dewbulb: needs water, 3 days to ripe')
    expect(planted({ days: 0 }, false, 2)).toBe('Dewbulb: needs water, 3 days to ripe')
  })

  it('a watered growing crop reports watered for every tool', () => {
    for (const slot of [0, 1, 2]) expect(planted({ days: 1 }, true, slot)).toBe('Dewbulb: watered, 2 days to ripe')
  })

  it('a ripe crop gives Harvest for every tool', () => {
    for (const slot of [0, 1, 2]) expect(planted({ days: 3 }, true, slot)).toBe('E: Harvest Dewbulb')
  })

  it('a withered crop: the hoe clears it, the other items only explain', () => {
    expect(planted({ days: 1, withered: true }, false, 0)).toBe('Space: Clear withered Dewbulb')
    for (const slot of [1, 2]) expect(planted({ days: 1, withered: true }, false, slot)).toBe('Withered Dewbulb. Clear it with the Hoe.')
  })

  it('0 energy gives the noEnergy message on a planted tile', () => {
    expect(planted({ days: 0 }, false, 1, 0)).toBe('msg:noEnergy')
    expect(planted({ days: 1, withered: true }, false, 0, 0)).toBe('msg:noEnergy')
  })

  it('every planted hint is at most 60 characters', () => {
    for (const slot of [0, 1, 2]) {
      for (const watered of [false, true]) {
        for (const crop of [{ days: 0 }, { days: 2 }, { days: 1, withered: true }]) expect(planted(crop, watered, slot).length).toBeLessThanOrEqual(60)
      }
    }
  })
})

describe('hintFor with channels (almanac.md rule 5)', () => {
  it('names the verbs lay and lift, not plant and till', () => {
    const state = farm()
    setSlot(state, 'p1', 2, { item: 'channel', count: 5 })
    setSelectedSlot(state, 'p1', 2)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('Space: Lay channel')
    state.channels = [tileIndex(SOIL.x, SOIL.y)]
    setSelectedSlot(state, 'p1', 0)
    expect(hintFor(state, 'p1', SOIL, 'none', MESSAGES)).toBe('Space: Lift channel')
  })
})
