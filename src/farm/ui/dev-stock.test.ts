// The DEV handle and the solo session with the Stock update's switches on.
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, fromSave } from '../engine/index.ts'
import type { FarmSave } from '../engine/index.ts'
import { devFarm } from './dev-seed.ts'
import type { DevFarm } from './dev-seed.ts'
import { createDevHandle } from './dev.ts'
import { createSoloSession } from './session/solo.ts'
import { memoryStore } from './session/test-store.ts'
import { keyOf } from './session/test-stock.ts'

vi.mock('../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
}))

const PLAYER = 'd'.repeat(32)
const PEN = { x: 9, y: 10, species: 'quibbin', trough: 9, animals: [{ happiness: 70 }, { tended: true, product: 'rare' }] } as const

function save(options: DevFarm): FarmSave {
  const farm = devFarm({ overgrowth: 'light', ...options }, PLAYER, 'Bo')
  if (farm === null) throw new Error('refused')
  return farm
}
function open(options: DevFarm) {
  const session = createSoloSession({ playerId: PLAYER, name: 'Bo', save: save(options), store: memoryStore(), nowMs: 0 })
  session.frame(100)
  return { session, handle: createDevHandle({ screen: 'play', overlay: null, session, renderer: null, camera: null, target: null }) }
}

describe('devFarm with the stock update', () => {
  it('furnishes a farm that loads', () => {
    const farm = save({
      pens: [PEN, { x: 13, y: 10 }],
      trees: [{ x: 5, y: 9, kind: 'veilpear', days: 10, rarity: 'epic' }],
      decor: [{ x: 6, y: 9, item: 'fieldGate' }],
      plots: [{ x: 7, y: 9, crop: 'dewbulb', days: 1, compost: 'quick' }, { x: 7, y: 8 }],
      orderAnimals: 2,
      rarity: 'lucky',
    })
    expect(fromSave(farm)).not.toBeNull()
    expect(farm.settings).toEqual({ ...DEFAULT_SETTINGS, rarity: 'lucky' })
    expect(farm.pens[keyOf(PEN)]).toEqual({ species: 'quibbin', trough: 9, animals: [{ happiness: 70, tended: false, product: null }, { happiness: 50, tended: true, product: 'rare' }] })
    expect(farm.pens[keyOf({ x: 13, y: 10 })]).toEqual({ species: null, trough: 0, animals: [] })
    expect(farm.trees[keyOf({ x: 5, y: 9 })]).toEqual({ kind: 'veilpear', days: 10, rarity: 'epic' })
    expect(farm.decor[keyOf({ x: 6, y: 9 })]).toBe('fieldGate')
    expect(farm.plots[keyOf({ x: 7, y: 9 })]).toEqual({ watered: false, crop: { kind: 'dewbulb', days: 1, withered: false }, compost: 'quick' })
    expect(farm.orders).toMatchObject({ animals: 2, progress: [0, 0, 0, 0, 0, 0] })
  })

  it('refuses what cannot stand', () => {
    expect(devFarm({ pens: [PEN], trees: [{ x: 10, y: 11, kind: 'veilpear' }] }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ decor: [{ x: 4, y: 5, item: 'paver' }] }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ pens: [{ x: 9, y: 10, trough: 16 }] }, PLAYER, 'Bo')).toBeNull()
  })

  it('lets nights pass before it saves', () => {
    const farm = save({ pens: [PEN], trees: [{ x: 5, y: 9, kind: 'veilpear' }], nights: 2 })
    expect(farm.day).toBe(3)
    expect(farm.trees[keyOf({ x: 5, y: 9 })]?.days).toBe(2)
    expect(farm.pens[keyOf(PEN)]?.trough).toBe(5)
  })
})

describe('the handle', () => {
  it('reads pens and trees, with a place to stand', () => {
    const { handle } = open({ pens: [PEN], trees: [{ x: 5, y: 9, kind: 'veilpear', days: 9 }] })
    expect(handle.pens).toMatchObject([{ x: 9, y: 10, trough: 9, animals: [{ happiness: 70 }, { happiness: 50 }] }])
    expect(handle.trees).toMatchObject([{ x: 5, y: 9, days: 9, stage: 2 }])
    expect(handle.switches).toMatchObject({ pens: true, orchard: true, compost: true, decor: true, stockOrders: true })
    const stand = handle.pens?.[0]?.stand
    if (stand === null || stand === undefined) throw new Error('no stand')
    expect(handle.place(stand.x, stand.y, stand.facing)).toBe(true)
    expect(handle.place(10, 11)).toBe(false)
    expect(handle.place(5, 9)).toBe(false)
  })

  it('skips a night by the rules of the engine', () => {
    const { session, handle } = open({ pens: [PEN], trees: [{ x: 5, y: 9, kind: 'veilpear', days: 9 }] })
    expect(handle.skipNight()).toBe(true)
    expect(handle.skipNight()).toBe(false)
    const ended = session.frame(200).find((e) => e.type === 'dayEnded')
    expect(ended).toMatchObject({ unfed: 0, forced: false })
    expect(handle.pens?.[0]?.animals.map((a) => a.happiness)).toEqual([66, 58])
    expect(handle.trees?.[0]?.stage).toBe(3)
    expect(handle.skipNight()).toBe(false)
    session.setPaused('summary', false)
    expect(handle.skipNight()).toBe(true)
  })
})

describe('the solo session', () => {
  it('carries tend and the new events', () => {
    const { session, handle } = open({ pens: [PEN] })
    handle.place(10, 9, 'down')
    session.send({ type: 'tend', tx: 10, ty: 10 })
    session.send({ type: 'harvest', tx: 10, ty: 10 })
    expect(session.frame(200).map((e) => e.type)).toEqual(expect.arrayContaining(['tended', 'collected']))
    expect(handle.pens?.[0]?.animals[0]?.tended).toBe(true)
  })
})
