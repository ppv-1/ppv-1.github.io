import { describe, expect, it } from 'vitest'
import type { RejectReason } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, setCrop, setEnergy, setPlot, setSelectedSlot } from '../../engine/test-helpers.ts'
import { hintFor } from './hint.ts'

function farm() {
  const state = makeState()
  addPlayer(state, 'p1')
  return state
}

// A stand-in message table: hud/ takes messages as a parameter, so tests need not import messages.ts.
const MESSAGES = new Proxy({} as Record<RejectReason, string>, { get: (_t, key) => `msg:${String(key)}` })
const SOIL = { x: 4, y: 6 } // below spawn 0, which faces down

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

  it('the door gives E: Sleep', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 5, y: 5 }, facing: 'up' })
    expect(hintFor(state, 'p1', { x: 5, y: 4 }, 'sleep', MESSAGES)).toBe('E: Sleep')
  })

  it('the counter gives E: Open shop when open and the closed message when closed', () => {
    const state = makeState({ clockMs: clockMsAt(7, 0) })
    addPlayer(state, 'p1', { tile: { x: 14, y: 4 }, facing: 'up' })
    expect(hintFor(state, 'p1', { x: 14, y: 3 }, 'shop', MESSAGES)).toBe('msg:shopClosed')
    state.clockMs = clockMsAt(10, 0)
    expect(hintFor(state, 'p1', { x: 14, y: 3 }, 'shop', MESSAGES)).toBe('E: Open shop')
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
