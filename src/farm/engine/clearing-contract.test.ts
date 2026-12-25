// The clearing update's contract: every switch is on, what the engine does with them all off, and the shared wiring. The main session owns this
// file.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as constants from './constants.ts'
import { createFarm } from './farm.ts'
import { isIntent } from './intents.ts'
import { fromSave, toSave } from './save.ts'
import { addPlayer, emptySlots, makeState, setPlot, slotsWith, SWITCHES_OFF } from './test-helpers.ts'
import type { Intent } from './types.ts'

const TILE = 11 * constants.MAP_W + 50 // new land, soil
const store: Intent = { type: 'store', t: 0, playerId: 'p1', to: 'chest', tx: 11, ty: 10, slot: 0, item: 'wood', count: 1 }
const sort: Intent = { type: 'sortBag', t: 0, playerId: 'p1' }

function farm() {
  const state = makeState()
  const player = addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, inventory: slotsWith({ 0: { item: 'tanglehook', count: 1 }, 1: { item: 'chest', count: 1 }, 2: { item: 'hoe', count: 1 } }) })
  return { state, player }
}

describe('clearing switches (clearing.md, task breakdown)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  async function engineOff() {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, ...SWITCHES_OFF }))
    return { ...(await import('./farm.ts')), ...(await import('./objects.ts')), ...(await import('./economy.ts')), ...(await import('./upgrades.ts')) }
  }

  it('are all on', () => {
    const { OVERGROWTH_ON, CLEARING_TOOLS_ON, WILD_SEEDS_ON, STORAGE_ON } = constants
    expect([OVERGROWTH_ON, CLEARING_TOOLS_ON, WILD_SEEDS_ON, STORAGE_ON]).toEqual([true, true, true, true])
  })

  it('off: no mark shows, the new items cannot be used, the new intents are refused, nothing new is sold', async () => {
    const { objectAt, shopStock, upgradePrice, validateIntent } = await engineOff()
    const { state, player } = farm()
    state.objects[String(TILE)] = { kind: 'rock', hp: 2 }
    expect(objectAt(state, TILE)).toBeNull()
    for (const slot of [0, 1]) {
      player.selectedSlot = slot
      expect(validateIntent(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 })).toBe('notUsable')
    }
    expect([store, sort].map((i) => validateIntent(state, i))).toEqual(['notUsable', 'notUsable'])
    expect(shopStock(state).map((o) => o.item)).not.toContain('chest')
    expect([upgradePrice(state, 'tanglehook'), upgradePrice(state, 'rubblemaul')]).toEqual([null, null])
  })
})

describe('the shape of the new intents and state', () => {
  it('isIntent takes store and sortBag at their limits only', () => {
    expect([store, sort, { ...store, to: 'bag', tx: 95, ty: 63, slot: 23, count: 99 }].map(isIntent)).toEqual([true, true, true])
    const bad = [{ to: 'bin' }, { tx: 96 }, { ty: 64 }, { slot: 24 }, { slot: -1 }, { item: 'gold' }, { count: 0 }, { count: 100 }]
    for (const edit of bad) expect(isIntent({ ...store, ...edit })).toBe(false)
  })

  it('a new farm round-trips, and a version 2 save gains the new fields', () => {
    const save = toSave(createFarm(7))
    expect(save).toMatchObject({ version: constants.SAVE_VERSION, objects: {}, chests: {}, clearHome: false })
    expect(toSave(fromSave(save) as NonNullable<ReturnType<typeof fromSave>>)).toEqual(save)
    const v2 = { ...save, version: 2 }
    expect(fromSave(v2)).toMatchObject({ clearHome: true, settings: { overgrowth: 'light' } })
  })
})

describe('the wiring with a switch on', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('a marked object stops a step and the hoe; a plot hides it; a chest stops a step too', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, OVERGROWTH_ON: true }))
    const { advance, canUseItem } = await import('./farm.ts')
    const { state, player } = farm()
    player.facing = 'right'
    player.selectedSlot = 2
    const key = String(10 * constants.MAP_W + 11)
    state.objects[key] = { kind: 'rock', hp: 2 }
    const walk: Intent = { type: 'move', t: 0, playerId: 'p1', dx: 1, dy: 0, run: false }
    advance(state, [walk], 500)
    expect(player.x).toBe(10500)
    expect(canUseItem(state, 'p1', 11, 10)).toBe('overgrown')
    state.objects[key] = null
    state.chests[key] = emptySlots()
    advance(state, [], 1000)
    expect(player.x).toBe(10500)
    state.chests = {}
    state.objects[key] = { kind: 'rock', hp: 2 }
    setPlot(state, 11, 10)
    advance(state, [], 1500)
    expect(player.x).toBeGreaterThan(10500)
  })
})
