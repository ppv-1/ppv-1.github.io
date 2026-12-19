import { describe, expect, it } from 'vitest'
import type { RejectReason } from '../../engine/index.ts'
import { addPlayer, makeState, setEnergy, setSelectedSlot, setSlot } from '../../engine/test-helpers.ts'
import { hintFor } from './hint.ts'
import { HUD_SNAPSHOT_MS, LOW_ENERGY_PERCENT, TOAST_MS, createSnapshotGate, hudSnapshot, sameSnapshot } from './snapshot.ts'
import { weatherView } from './weather-text.ts'

// A stand-in message table: hud/ takes messages as a parameter, so tests need not import messages.ts.
const MESSAGES = new Proxy({} as Record<RejectReason, string>, { get: (_t, key) => `msg:${String(key)}` })
const SOIL = { x: 4, y: 6 } // below spawn 0, which faces down

function farm() {
  const state = makeState()
  addPlayer(state, 'p1')
  return state
}

describe('constants', () => {
  it('match ui.md rule 1', () => {
    expect([HUD_SNAPSHOT_MS, TOAST_MS, LOW_ENERGY_PERCENT]).toEqual([100, 2500, 20])
  })
})

describe('hudSnapshot (FU-AC-31)', () => {
  it('reads gold, energy, hotbar, selected slot and hint', () => {
    const state = farm()
    state.gold = 321
    setSelectedSlot(state, 'p1', 2)
    const snap = hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false)
    expect(snap.present).toBe(true)
    expect(snap.gold).toBe(321)
    expect(snap.energy).toBe(100)
    expect(snap.energyText).toBe('100/100')
    expect(snap.selectedSlot).toBe(2)
    expect(snap.hotbar).toHaveLength(8)
    expect(snap.hotbar[0]).toEqual({ slot: 0, key: '1', item: 'hoe', rarity: 'common', frame: 'item.hoe', name: 'Hoe', count: 1, countText: '', selected: false })
    expect(snap.hotbar[2]).toEqual({ slot: 2, key: '3', item: 'dewbulbSeed', rarity: 'common', frame: 'item.dewbulbSeed', name: 'Dewbulb seeds', count: 9, countText: '9', selected: true })
    expect(snap.hotbar[7]).toEqual({ slot: 7, key: '8', item: null, rarity: 'common', frame: '', name: '', count: 0, countText: '', selected: false })
    expect(snap.hint).toBe(hintFor(state, 'p1', SOIL, 'none', MESSAGES))
    expect(snap.saveFailed).toBe(false)
    expect(hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, true).saveFailed).toBe(true)
  })

  it('a tool upgrade changes the art and publishes a new snapshot', () => {
    const state = farm()
    const before = hudSnapshot(state, 'p1', null, 'none', MESSAGES, false)
    state.upgrades.hoe = 2
    const after = hudSnapshot(state, 'p1', null, 'none', MESSAGES, false)
    expect(after.hotbar[0]?.frame).toBe('item.hoe.2')
    expect(sameSnapshot(before, after)).toBe(false)
  })

  it('names a rare stack and publishes a new snapshot when only its rarity changes (almanac.md rule 15.11)', () => {
    const state = farm()
    setSlot(state, 'p1', 4, { item: 'dewbulb', count: 2 })
    const before = hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false)
    setSlot(state, 'p1', 4, { item: 'dewbulb', count: 2, rarity: 'epic' })
    const after = hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false)
    expect(after.hotbar[4]).toMatchObject({ rarity: 'epic', name: 'Epic Dewbulb' })
    expect(sameSnapshot(before, after)).toBe(false)
  })

  it('is low at 20 energy and not at 21', () => {
    const state = farm()
    setEnergy(state, 'p1', 21)
    expect(hudSnapshot(state, 'p1', null, 'none', MESSAGES, false).lowEnergy).toBe(false)
    setEnergy(state, 'p1', 20)
    expect(hudSnapshot(state, 'p1', null, 'none', MESSAGES, false).lowEnergy).toBe(true)
  })

  it("AL-AC-38 uses the farm's own energy: 150 is the maximum and 30 is low", () => {
    const state = makeState({ settings: { energy: 150 } })
    addPlayer(state, 'p1')
    setEnergy(state, 'p1', 31)
    expect(hudSnapshot(state, 'p1', null, 'none', MESSAGES, false)).toMatchObject({ maxEnergy: 150, energyText: '31/150', lowEnergy: false })
    setEnergy(state, 'p1', 30)
    expect(hudSnapshot(state, 'p1', null, 'none', MESSAGES, false).lowEnergy).toBe(true)
  })

  it('is empty for an absent player', () => {
    const snap = hudSnapshot(makeState(), 'p1', null, 'none', MESSAGES, false)
    expect(snap.present).toBe(false)
    expect(snap.lowEnergy).toBe(false)
    expect(snap.hint).toBe('')
    expect(snap.hotbar.every((s) => s.item === null && !s.selected)).toBe(true)
  })

  it('sameSnapshot is true for equal values and false for a change', () => {
    const state = farm()
    const a = hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false)
    const b = hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false)
    expect(a).not.toBe(b)
    expect(sameSnapshot(a, b)).toBe(true)
    setSlot(state, 'p1', 2, { item: 'dewbulbSeed', count: 8 })
    expect(sameSnapshot(a, hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false))).toBe(false)
    expect(sameSnapshot(a, { ...a, gold: a.gold + 1 })).toBe(false)
    expect(sameSnapshot(a, { ...a, hint: 'x' })).toBe(false)
    expect(sameSnapshot(a, { ...a, weather: null })).toBe(false)
    expect(sameSnapshot(a, { ...a, weather: a.weather === null ? null : { ...a.weather, tomorrow: weatherView('frost', 'winter') } })).toBe(false)
  })
})

describe('createSnapshotGate (FU-AC-32)', () => {
  it('publishes at most once per interval and only on change', () => {
    const state = farm()
    const gate = createSnapshotGate(HUD_SNAPSHOT_MS)
    const s0 = hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false)
    expect(gate.offer(s0, 1000)).toBe(s0)
    // Same values: never published again, however long it waits.
    expect(gate.offer(hudSnapshot(state, 'p1', SOIL, 'none', MESSAGES, false), 1500)).toBeNull()
    const s1 = { ...s0, gold: 1 }
    expect(gate.offer(s1, 1550)).toBe(s1)
    const s2 = { ...s0, gold: 2 }
    expect(gate.offer(s2, 1600)).toBeNull() // changed, but only 50 ms later
    expect(gate.offer(s2, 1649)).toBeNull()
    expect(gate.offer(s2, 1650)).toBe(s2)
  })

  it('keeps publishes at or under 10 per second for a value changing every frame', () => {
    const gate = createSnapshotGate(HUD_SNAPSHOT_MS)
    const base = hudSnapshot(farm(), 'p1', null, 'none', MESSAGES, false)
    let published = 0
    for (let frame = 0; frame < 60; frame++) {
      if (gate.offer({ ...base, gold: frame }, frame * 16.6) !== null) published++
    }
    expect(published).toBeLessThanOrEqual(10)
  })
})
