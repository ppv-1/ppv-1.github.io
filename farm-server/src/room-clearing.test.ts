// The Clearing update through a real room (specs/farm/clearing.md rules 11.5 and 12): the storage intents, the new
// synced fields and the larger save. Storage is switched on here whatever the release switch says.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CHEST_SLOTS, MAP_H, MAP_W, createFarm, tileAt, tileIndex, toSave } from '../../src/farm/engine/index.ts'
import type { FarmSave, InventorySlot } from '../../src/farm/engine/index.ts'
import { isTillable } from '../../src/farm/engine/map.ts'
import { MAX_SAVE_CHARS, encodeItem } from '../../src/farm/protocol/index.ts'
import { Harness, PLOT_KEY, TEST_TIMEOUT_MS, act, collectEvents, createOptions, makeSave, pkey, waitFor, waitForPlayer } from './test-helpers.ts'

vi.mock('../../src/farm/engine/constants.ts', async (original) => ({ ...(await original<object>()), STORAGE_ON: true }))

const h = new Harness()
beforeAll(() => h.start(), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

const ROCK_KEY = String(tileIndex(8, 6))

/** A chest on (4, 6), beside the first spawn tile, a hit rock, and two stacks below the hotbar. */
function chestSave(): FarmSave {
  const save = makeSave(pkey(1))
  delete save.plots[PLOT_KEY]
  save.chests[PLOT_KEY] = Array.from<unknown, InventorySlot>({ length: CHEST_SLOTS }, () => null)
  save.objects[ROCK_KEY] = { kind: 'rock', hp: 1 }
  const host = save.players[0]
  if (host === undefined) throw new Error('no host record')
  host.inventory[12] = { item: 'dewbulbSeed', count: 1 }
  return save
}

describe('storage through the room (clearing.md rule 12.5)', () => {
  it('syncs objects and chests, and applies store and sortBag', async () => {
    const a = await h.create(1, createOptions(1, 'Host', chestSave()))
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(b, 1)
    const events = collectEvents(b)
    expect(b.state.clearHome).toBe(false)
    expect(b.state.objects.has(ROCK_KEY)).toBe(true)
    expect(b.state.chests.get(PLOT_KEY)?.item.length).toBe(CHEST_SLOTS)

    act(a, 1, { type: 'store', to: 'chest', tx: 4, ty: 6, slot: 10, item: 'sunpod', count: 3 })
    await waitFor('the stack in the chest on B', () => b.state.chests.get(PLOT_KEY)?.item[0] === encodeItem('sunpod'))
    expect(b.state.chests.get(PLOT_KEY)?.count[0]).toBe(3)
    await waitFor('the stored event', () => events.some((e) => e.type === 'stored'))

    act(a, 2, { type: 'sortBag' })
    await waitFor('the sorted bag on B', () => b.state.players.get(pkey(1))?.invItem[8] === encodeItem('dewbulbSeed'))
    expect(b.state.players.get(pkey(1))?.invItem[12]).toBe(0)
  }, TEST_TIMEOUT_MS)
})

describe('the larger save (clearing.md rule 11.5)', () => {
  // The room options travel in the matchmaking request body, which Colyseus caps at 1 MiB.
  it('creates a room from a save over the old 262144 limit, with a crop on every soil tile', async () => {
    const save = toSave(createFarm(7))
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const terrain = tileAt(x, y)
        if (terrain !== null && isTillable(terrain)) {
          save.plots[String(tileIndex(x, y))] = { watered: true, crop: { kind: 'dewbulb', days: 1, withered: false } }
        }
      }
    }
    const size = JSON.stringify(save).length
    expect(size).toBeGreaterThan(262144)
    expect(size).toBeLessThanOrEqual(MAX_SAVE_CHARS)
    const a = await h.create(1, createOptions(1, 'Host', save))
    await waitForPlayer(a, 1)
    expect(a.state.plots.size).toBe(Object.keys(save.plots).length)
  }, TEST_TIMEOUT_MS)
})
