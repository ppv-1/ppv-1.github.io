// The clearing update as the solo session sees it (specs/farm/clearing.md rules 11.1, 11.3 and 11.6).
import { describe, expect, it, vi } from 'vitest'
import { CHEST_SLOTS, createFarm, SAVE_VERSION, tileIndex, toSave } from '../../engine/index.ts'
import type * as Constants from '../../engine/constants.ts'
import type { FarmSave } from '../../engine/index.ts'
import { createSaveStore, STORAGE_KEYS } from '../storage.ts'
import type { KeyValueStore } from '../storage.ts'
import { createSoloSession } from './solo.ts'
import { memoryStore } from './test-store.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<typeof Constants>()), STORAGE_ON: true }))

const PLAYER = 'a'.repeat(32)
/** Width of the map that version 2 saves were made on. */
const OLD_MAP_W = 40

function storeWith(text: string): { kv: KeyValueStore; text(): string } {
  let saved = text
  return {
    text: () => saved,
    kv: {
      getItem: (key) => (key === STORAGE_KEYS.save ? saved : null),
      setItem: (key, value) => {
        if (key === STORAGE_KEYS.save) saved = value
      },
      removeItem: () => {},
    },
  }
}

/** A real version 2 save, written out so that later changes of `toSave` cannot change it. */
const VERSION_2 = JSON.stringify({
  version: 2, seed: 77, time: 487330, clockMs: 7330, year: 1, season: 'spring', day: 2, gold: 150, rng: 77,
  plots: { [6 * OLD_MAP_W + 4]: { watered: false, crop: { kind: 'dewbulb', days: 1, withered: false } } },
  bin: [],
  players: [
    {
      id: PLAYER, name: 'Ana', selectedSlot: 0, energy: 50,
      inventory: [{ item: 'hoe', count: 1 }, { item: 'wateringCan', count: 1 }, ...Array.from({ length: 22 }, () => null)],
      today: { earned: 0, tilled: 1, planted: 1, watered: 0, harvested: 0 },
      thisSeason: { earned: 0, tilled: 1, planted: 1, watered: 0, harvested: 0 },
    },
  ],
  settings: {
    dayMinutes: 8, seasonDays: 7, weather: 'full', orders: 'normal', energy: 100, recap: 'full', moveSpeed: 'normal', rarity: 'normal',
  },
  upgrades: { hoe: 2, wateringCan: 1, basket: 1, sluice: 1 },
  channels: [7 * OLD_MAP_W + 4],
  orders: { size: 1, progress: [0, 0, 0, 0, 0] },
  ribbons: { spring: 0, summer: 0, autumn: 0, winter: 0 },
  packDraws: 0, packBought: false,
})

describe('solo session with the clearing update', () => {
  it('carries store and sortBag to the engine and their events back', () => {
    const [tx, ty] = [4, 6]
    const session = createSoloSession({ playerId: PLAYER, name: 'Bo', save: toSave(createFarm(1)), store: memoryStore(), nowMs: 0 })
    session.frame(10)
    session.state().chests[String(tileIndex(tx, ty))] = Array.from({ length: CHEST_SLOTS }, () => null)
    session.send({ type: 'store', to: 'chest', tx, ty, slot: 2, item: 'dewbulbSeed', count: 3 })
    session.send({ type: 'sortBag' })
    const events = session.frame(20)
    expect(session.log().slice(1)).toEqual([
      { type: 'store', to: 'chest', tx, ty, slot: 2, item: 'dewbulbSeed', count: 3, t: 10, playerId: PLAYER },
      { type: 'sortBag', t: 10, playerId: PLAYER },
    ])
    expect(events).toEqual([expect.objectContaining({ type: 'stored', playerId: PLAYER, to: 'chest', item: 'dewbulbSeed', count: 3 })])
  })

  it('opens a version 2 save and saves it back in the version of today, crops in place', () => {
    const { kv, text } = storeWith(VERSION_2)
    const store = createSaveStore(kv)
    const loaded = store.load()
    if (loaded.kind !== 'ok') throw new Error(`the old save is ${loaded.kind}`)
    expect(text()).toBe(VERSION_2)
    const session = createSoloSession({ playerId: PLAYER, name: 'Ana', save: loaded.save, store, nowMs: 0 })
    session.frame(10)
    expect(session.saveNow()).toBe(true)
    const saved = JSON.parse(text()) as FarmSave
    expect(saved.version).toBe(SAVE_VERSION)
    expect(saved.plots).toEqual({ [tileIndex(4, 6)]: { watered: false, crop: { kind: 'dewbulb', days: 1, withered: false } } })
    expect(saved.channels).toEqual([tileIndex(4, 7)])
    expect(saved).toMatchObject({ gold: 150, objects: {}, chests: {}, clearHome: true, settings: { overgrowth: 'light' }, upgrades: { hoe: 2, tanglehook: 1 } })
  })

  it('leaves a newer save alone', () => {
    const newer = JSON.stringify({ ...toSave(createFarm(1)), version: SAVE_VERSION + 1 })
    const { kv, text } = storeWith(newer)
    expect(createSaveStore(kv).load()).toEqual({ kind: 'newer', raw: newer, version: SAVE_VERSION + 1 })
    expect(text()).toBe(newer)
  })
})
