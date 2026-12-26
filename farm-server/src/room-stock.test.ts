// The Stock update through a real room (specs/farm/stock.md rule 12): what one client places reaches the other, blocks it, and can
// be lifted again. The features are switched on here whatever the release switches say.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HAPPY_START, tileIndex } from '../../src/farm/engine/index.ts'
import type { FarmSave, ItemId } from '../../src/farm/engine/index.ts'
import { ACCOUNT_PROTOCOL_VERSION, ERR, PROTOCOL_VERSION, buildFarmState } from '../../src/farm/protocol/index.ts'
import { Harness, PLOT_KEY, TEST_TIMEOUT_MS, act, collectEvents, createOptions, failure, joinOptions, makeSave, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'

vi.mock('../../src/farm/engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
}))

const h = new Harness()
beforeAll(() => h.start(), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

const FIRST_SLOT = 3
/** A starts on (4, 5) and B on (6, 5). A pen placed downwards from (4, 6) covers x 3 to 5. */
const PEN_KEY = String(tileIndex(3, 6))
const COMPOST_KEY = String(tileIndex(6, 6))
const TREE_KEY = String(tileIndex(7, 6))
const FENCE_KEY = String(tileIndex(8, 6))

/** Records of A and B with these items from hotbar slot FIRST_SLOT on, and a second tilled plot. */
function stockSave(a: readonly ItemId[], b: readonly ItemId[]): FarmSave {
  const save = makeSave(pkey(1))
  save.plots[COMPOST_KEY] = { watered: false, crop: null }
  const host = save.players[0]
  if (host === undefined) throw new Error('no host record')
  const guest = { ...structuredClone(host), id: pkey(2), name: 'Guest' }
  a.forEach((item, i) => { host.inventory[FIRST_SLOT + i] = { item, count: 1 } })
  b.forEach((item, i) => { guest.inventory[FIRST_SLOT + i] = { item, count: 1 } })
  save.players.push(guest)
  return save
}

describe('fixtures through the room (SK-AC-28, SK-AC-30)', () => {
  it('syncs a pen, compost, a tree and a fence; the pen blocks; the last untended animal is tended once; a lifted fence is gone', async () => {
    const save = stockSave(['pen', 'quibbinCrate'], ['richCompost', 'veilpearSapling', 'railFence'])
    const a = await h.create(1, createOptions(1, 'Host', save))
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(b, 1)
    await waitForPlayer(a, 2)
    const aEvents = collectEvents(a)
    const bEvents = collectEvents(b)

    act(a, 1, { type: 'selectSlot', slot: FIRST_SLOT })
    act(a, 2, { type: 'useItem', tx: 4, ty: 6 })
    act(a, 3, { type: 'selectSlot', slot: FIRST_SLOT + 1 })
    act(a, 4, { type: 'useItem', tx: 4, ty: 6 })
    await waitFor('the animal on B', () => b.state.pens.get(PEN_KEY)?.happiness.length === 1)
    expect(buildFarmState(b.state).pens).toEqual({ [PEN_KEY]: { species: 'quibbin', trough: 0, animals: [{ happiness: HAPPY_START, tended: false, product: null }] } })
    expect(b.state.plots.has(PLOT_KEY)).toBe(false)
    expect(bEvents.filter((e) => e.type === 'placed').map((e) => e.item)).toEqual(['pen', 'quibbinCrate'])

    act(a, 5, { type: 'tend', tx: 4, ty: 6 })
    act(b, 1, { type: 'tend', tx: 5, ty: 6 })
    const refused = (): number => [...aEvents, ...bEvents].filter((e) => e.type === 'rejected' && e.intent === 'tend' && e.reason === 'nothingToTend').length
    await waitFor('one tend refused', () => refused() === 1)
    await waitFor('the tended animal on both', () => [a, b].every((room) => room.state.pens.get(PEN_KEY)?.tended[0] === 1))
    expect(bEvents.filter((e) => e.type === 'tended')).toHaveLength(1)

    act(b, 2, { type: 'selectSlot', slot: FIRST_SLOT })
    act(b, 3, { type: 'useItem', tx: 6, ty: 6 })
    act(b, 4, { type: 'selectSlot', slot: FIRST_SLOT + 1 })
    act(b, 5, { type: 'useItem', tx: 7, ty: 6 })
    await waitFor('the tree on A', () => a.state.trees.has(TREE_KEY))
    const seen = buildFarmState(a.state)
    expect(seen.trees[TREE_KEY]).toEqual({ kind: 'veilpear', days: 0 })
    expect(seen.plots[COMPOST_KEY]).toEqual({ watered: false, crop: null, compost: 'rich' })

    // B walks to (7, 5), where (8, 6) is in reach.
    act(b, 6, { type: 'move', run: false, dx: 1, dy: 0 })
    act(b, 7, { type: 'move', run: false, dx: 1, dy: 0 })
    act(b, 8, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('B on (7,5)', () => b.state.players.get(pkey(2))?.x === 7500)
    act(b, 9, { type: 'selectSlot', slot: FIRST_SLOT + 2 })
    act(b, 10, { type: 'useItem', tx: 8, ty: 6 })
    await waitFor('the fence on A', () => a.state.decor.has(FENCE_KEY))
    expect(buildFarmState(a.state).decor).toEqual({ [FENCE_KEY]: 'railFence' })
    act(b, 11, { type: 'selectSlot', slot: 0 }) // the hoe
    act(b, 12, { type: 'useItem', tx: 8, ty: 6 })
    await waitFor('the lifted fence gone on A', () => !a.state.decor.has(FENCE_KEY))

    // Both push down: A against the pen, B against the tree.
    act(a, 6, { type: 'move', run: true, dx: 0, dy: 1 })
    act(b, 13, { type: 'move', run: false, dx: 0, dy: 1 })
    act(b, 14, { type: 'move', run: false, dx: 0, dy: 1 }) // the first press only turns
    await waitFor('both pushes', () => a.state.players.get(pkey(1))?.moveY === 1 && a.state.players.get(pkey(2))?.moveY === 1)
    await sleep(400)
    expect([a.state.players.get(pkey(1))?.y, a.state.players.get(pkey(2))?.y]).toEqual([5500, 5500])
  }, TEST_TIMEOUT_MS)

  it('refuses a client of the version before', async () => {
    const a = await h.create(1)
    for (const v of [PROTOCOL_VERSION - 2, ACCOUNT_PROTOCOL_VERSION - 2]) {
      expect((await failure(h.client.joinById(a.roomId, { ...joinOptions(2), v }))).code).toBe(ERR.version)
    }
  }, TEST_TIMEOUT_MS)
})
