// The stock update's contract: every switch is on, what the engine does with them all off, and the shared wiring. The main session owns this file.
// It must stay green when the lanes fill in their modules, so it asks the stubs only for answers that never change.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compostOf, isItemId, isProduceId, isShopItemId, isStockItemId, speciesOfCrate, treeOfSapling } from './common.ts'
import * as constants from './constants.ts'
import { sellPrice } from './crops.ts'
import { advance, createFarm } from './farm.ts'
import { isIntent } from './intents.ts'
import { tileIndex } from './map.ts'
import { treeStage } from './orchard.ts'
import { fromSave, toSave } from './save.ts'
import { endPensDay, feedCount, penTiles } from './stock.ts'
import { animalsInPens, stockOrder } from './stock-orders.ts'
import { addPlayer, emptySlots, eventsOfType, makeState, setPlot, slotsWith, SWITCHES_OFF } from './test-helpers.ts'
import type { FarmState, Intent, ItemId, Pen } from './types.ts'

const at = (x: number, y: number): string => String(tileIndex(x, y))
const tend: Intent = { type: 'tend', t: 0, playerId: 'p1', tx: 11, ty: 10 }
const use: Intent = { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 }
const NEW_ITEMS = Object.keys(constants.ITEM_NAMES).slice(41, 60) as ItemId[]
const emptyPen = (): Pen => ({ species: null, trough: 0, animals: [] })

/** p1 at (10,10), facing right, with one item in hand. */
function farm(item: ItemId = 'hoe') {
  const state = makeState()
  const player = addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'right', inventory: slotsWith({ 0: { item, count: 1 } }) })
  return { state, player }
}

/** A pen on (11..13, 9..11), a tree, a fence, a gate and a slab, all on home soil. */
function placeAll(state: FarmState): void {
  state.pens[at(11, 9)] = emptyPen()
  state.trees[at(10, 12)] = { kind: 'veilpear', days: 0 }
  state.decor = { [at(9, 9)]: 'railFence', [at(9, 10)]: 'fieldGate', [at(9, 11)]: 'paver' }
}

describe('stock switches (stock.md, task breakdown)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  async function engineOff() {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, ...SWITCHES_OFF }))
    return { ...(await import('./farm.ts')), ...(await import('./economy.ts')), ...(await import('./fixtures.ts')) }
  }

  it('are all on', () => {
    const { PENS_ON, ORCHARD_ON, COMPOST_ON, DECOR_ON, STOCK_ORDERS_ON } = constants
    expect([PENS_ON, ORCHARD_ON, COMPOST_ON, DECOR_ON, STOCK_ORDERS_ON]).toEqual([true, true, true, true, true])
  })

  it('off: nothing new is sold, used or tended, and no fixture is seen', async () => {
    const { advance, fixtureAt, shopStock, validateIntent } = await engineOff()
    expect(shopStock(makeState()).map((o) => o.item)).toEqual(['dewbulbSeed', 'sunpodSeed', 'channel'])
    for (const item of NEW_ITEMS) expect(validateIntent(farm(item).state, use)).toBe('notUsable')
    const { state, player } = farm()
    placeAll(state)
    expect(validateIntent(state, tend)).toBe('notUsable')
    expect(validateIntent(state, { ...tend, type: 'harvest' })).toBe('nothingToHarvest')
    expect(validateIntent(state, use)).toBeNull() // the hoe tills there
    expect(fixtureAt(state, tileIndex(11, 10))).toBeNull()
    advance(state, [{ type: 'move', t: 0, playerId: 'p1', dx: 1, dy: 0, run: false }], 240)
    expect(player.x).toBe(11500)
  })

  it('off: a night leaves pens and trees alone, and a new season has five orders', async () => {
    const { advance } = await engineOff()
    const state = makeState({ day: 7 })
    placeAll(state)
    state.pens[at(11, 9)] = { species: 'quibbin', trough: 0, animals: [{ happiness: 50, tended: true, product: null }] }
    const before = structuredClone([state.pens, state.trees])
    addPlayer(state, 'p1', { asleep: true })
    expect(eventsOfType(advance(state, [], 10), 'dayEnded')[0]?.unfed).toBe(0)
    expect([state.pens, state.trees]).toEqual(before)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } })
  })
})

describe('the shape of the new intents, items and state', () => {
  it('isIntent takes tend at its limits only', () => {
    expect([tend, { ...tend, tx: 95, ty: 63 }].map(isIntent)).toEqual([true, true])
    for (const edit of [{ tx: 96 }, { ty: 64 }, { tx: -1 }, { ty: 0.5 }]) expect(isIntent({ ...tend, ...edit })).toBe(false)
  })

  it('the 19 new items stand 42nd to 60th in ITEM_NAMES; 13 are bought, 6 are produce (rules 1.1, 5.1, 12.2)', () => {
    expect(NEW_ITEMS).toHaveLength(19)
    expect(NEW_ITEMS.every(isItemId)).toBe(true)
    expect(NEW_ITEMS.map(isStockItemId)).toEqual([...Array.from({ length: 13 }, () => true), ...Array.from({ length: 6 }, () => false)])
    expect(NEW_ITEMS.filter(isShopItemId)).toEqual(NEW_ITEMS.slice(0, 13))
    expect(NEW_ITEMS.filter(isProduceId)).toEqual(NEW_ITEMS.slice(13))
    expect([speciesOfCrate('fennockCrate'), treeOfSapling('veilpearSapling'), compostOf('quickCompost')]).toEqual(['fennock', 'veilpear', 'quick'])
    expect([speciesOfCrate('fennock'), treeOfSapling('veilpear'), compostOf('compost')]).toEqual([null, null, null])
    expect(NEW_ITEMS.slice(13).map((item) => sellPrice(item, 'rare'))).toEqual([30, 60, 105, 90, 120, 150])
    expect(NEW_ITEMS.slice(0, 13).every((item) => sellPrice(item) === null)).toBe(true)
  })

  it('a new farm round-trips, and a version 3 save gains the new fields and keeps the rest', () => {
    const state = createFarm(7)
    advance(state, [{ type: 'join', t: 0, playerId: 'p1', name: 'Ana', record: null }], 10)
    setPlot(state, 11, 10)
    state.chests[at(22, 20)] = emptySlots()
    const save = toSave(state)
    expect(save).toMatchObject({ version: constants.SAVE_VERSION, pens: {}, trees: {}, decor: {}, orders: { animals: 0 } })
    expect(toSave(fromSave(save) as FarmState)).toEqual(save)

    const v3 = JSON.parse(JSON.stringify({ ...save, version: 3 })) as Record<string, unknown> & typeof save
    for (const key of ['pens', 'trees', 'decor']) delete v3[key]
    delete (v3.orders as Partial<typeof v3.orders>).animals
    for (const p of v3.players) for (const tally of [p.today, p.thisSeason] as Partial<typeof p.today>[]) for (const key of ['tended', 'collected'] as const) delete tally[key]
    expect(toSave(fromSave(v3) as FarmState)).toEqual(save)
    expect(fromSave({ ...v3, players: null })).toBeNull()
  })

  it('toSave copies fixtures and compost, and shares nothing', () => {
    const state = makeState()
    placeAll(state)
    state.pens[at(11, 9)] = { species: 'quibbin', trough: 4, animals: [{ happiness: 78, tended: true, product: 'rare' }] }
    state.trees[at(10, 12)] = { kind: 'veilpear', days: 10, rarity: 'epic' }
    setPlot(state, 20, 20, { watered: false, crop: null, compost: 'rich' })
    const save = toSave(state)
    expect([save.pens, save.trees, save.decor, save.plots]).toEqual([state.pens, state.trees, state.decor, state.plots])
    const before = JSON.stringify(state)
    for (const pen of Object.values(save.pens)) for (const animal of pen.animals) animal.happiness = 0
    for (const tree of Object.values(save.trees)) tree.days = 0
    delete save.decor[at(9, 9)]
    expect(JSON.stringify(state)).toBe(before)
  })
})

describe('what is real already', () => {
  it('penTiles covers the 9 tiles of rule 2.1', () => {
    const box = (facing: 'up' | 'down' | 'left' | 'right') => {
      const tiles = penTiles(facing, 20, 20)
      return [tiles.length, tiles[0], tiles[8]]
    }
    expect(box('up')).toEqual([9, { x: 19, y: 18 }, { x: 21, y: 20 }])
    expect(box('down')).toEqual([9, { x: 19, y: 20 }, { x: 21, y: 22 }])
    expect(box('left')).toEqual([9, { x: 18, y: 19 }, { x: 20, y: 21 }])
    expect(box('right')).toEqual([9, { x: 20, y: 19 }, { x: 22, y: 21 }])
  })

  it('treeStage follows rule 6.9; the stubs answer for nothing', () => {
    expect([0, 3, 4, 6, 7, 9, 10].map((days) => treeStage({ kind: 'veilpear', days }))).toEqual([0, 0, 1, 1, 2, 2, 3])
    const state = makeState()
    expect([endPensDay(state), animalsInPens(state), feedCount(emptyPen(), { item: 'feedMix', count: 5 })]).toEqual([0, 0, 0])
    expect(stockOrder({ rng: 1 }, 0, state.settings)).toBeNull()
  })
})

describe('the wiring with the switches on', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  async function engineOn() {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, OVERGROWTH_ON: true, PENS_ON: true, ORCHARD_ON: true, COMPOST_ON: true, DECOR_ON: true }))
    return {
      ...(await import('./farm.ts')),
      ...(await import('./place-fixture.ts')),
      ...(await import('./chest.ts')),
      ...(await import('./economy.ts')),
      ...(await import('./materials.ts')),
      ...(await import('./objects.ts')),
      ...(await import('./fixtures.ts')),
    }
  }

  it('pens, trees and rail fences stop a step; gates and slabs do not', async () => {
    const { advance } = await engineOn()
    const reached = (place: (state: FarmState) => void): number => {
      const { state, player } = farm()
      place(state)
      advance(state, [{ type: 'move', t: 0, playerId: 'p1', dx: 1, dy: 0, run: false }], 240)
      return player.x
    }
    expect(reached((s) => (s.pens[at(11, 8)] = emptyPen()))).toBe(10500) // its lowest left tile
    expect(reached((s) => (s.trees[at(11, 10)] = { kind: 'rustquince', days: 0 }))).toBe(10500)
    const past = (['railFence', 'fieldGate', 'paver'] as const).map((d) => reached((s) => (s.decor[at(11, 10)] = d)))
    expect(past).toEqual([10500, 11500, 11500])
    expect(reached((s) => (s.pens[at(12, 9)] = emptyPen()))).toBe(11500)
  })

  it('a fixture tile is taken for a channel and a chest, holds no object, and keeps weeds away', async () => {
    const { canUseItem, checkPlaceChest, objectAt, fixtureTiles } = await engineOn()
    const { state, player } = farm('channel')
    placeAll(state)
    expect(fixtureTiles(state)).toHaveLength(13)
    expect([canUseItem(state, 'p1', 11, 10), canUseItem(state, 'p1', 9, 10), checkPlaceChest(state, player, 9, 11)]).toEqual(['cannotPlace', 'cannotPlace', 'cannotPlace'])
    for (const tile of fixtureTiles(state)) {
      state.objects[String(tile)] = { kind: 'rock', hp: 2 }
      expect(objectAt(state, tile)).toBeNull()
    }
  })

  it('checkPlace gives the reasons of rule 11.1 in order, and SK-AC-40 the vectors of rule 1.12c', async () => {
    const { checkPlace } = await engineOn()
    const { state, player } = farm()
    state.clearHome = true
    const cover = (item: 'pen' | 'veilpearSapling' | 'railFence' | 'fieldGate', x: number, y: number) => checkPlace(state, player, item, item === 'pen' ? penTiles('right', x, y) : [{ x, y }])
    expect(cover('pen', 11, 10)).toBeNull()
    setPlot(state, 13, 11, { watered: false, crop: { kind: 'dewbulb', days: 1, withered: true } })
    expect(cover('pen', 11, 10)).toBe('occupied')
    state.channels = [tileIndex(12, 9)]
    expect(cover('pen', 11, 10)).toBe('cannotPlace')
    state.objects[at(13, 9)] = { kind: 'weed', hp: 1 }
    expect(cover('pen', 11, 10)).toBe('overgrown')
    expect([cover('railFence', 10, 10), cover('fieldGate', 10, 10)]).toEqual(['cannotPlace', null]) // p1 stands there
    expect(cover('pen', 94, 30)).not.toBeNull() // it would reach over the edge

    expect([cover('railFence', 1, 1), cover('railFence', 1, 2), cover('veilpearSapling', 1, 3), cover('fieldGate', 1, 2)]).toEqual([null, 'cutsOff', 'cutsOff', null])
    state.decor = { [at(25, 19)]: 'railFence', [at(24, 20)]: 'railFence', [at(26, 20)]: 'railFence' }
    expect([cover('railFence', 25, 21), cover('fieldGate', 25, 21)]).toEqual(['cutsOff', null])
    player.energy = 0
    expect(cover('fieldGate', 25, 21)).toBe('noEnergy')

    for (const x of [50, 54, 58, 62]) state.pens[at(x, 48)] = emptyPen()
    for (let x = 0; x < 24; x++) state.trees[at(50 + x, 52)] = { kind: 'veilpear', days: 0 }
    expect([cover('pen', 22, 15), cover('veilpearSapling', 22, 15)]).toEqual(['limitReached', 'limitReached'])
  })

  it('the counter sells the 13 items at the prices and materials of rules 1.1, 3.1, 4.1, 6.1 and 7.1', async () => {
    const { shopStock, shopMaterials } = await engineOn()
    const stock = shopStock(makeState()).map((o) => o.item)
    const first = stock.indexOf('pen') // after the seeds, the channel and the chest; the rod and the machines follow (economy.ts)
    const offers = shopStock(makeState()).slice(first, first + 13)
    expect(offers.map((o) => o.item)).toEqual(NEW_ITEMS.slice(0, 13))
    expect(offers.map((o) => o.price)).toEqual([400, 150, 400, 900, 300, 400, 500, 12, 10, 10, 5, 20, 5])
    const cost = (item: 'pen' | 'richCompost' | 'railFence' | 'fieldGate' | 'paver' | 'feedMix', count: number, overgrowth: 'light' | 'off' = 'light') =>
      shopMaterials(makeState({ settings: { overgrowth } }), item, count)
    expect(cost('pen', 2)).toEqual({ wood: 80, stone: 40 })
    expect([cost('richCompost', 1), cost('railFence', 3), cost('fieldGate', 1), cost('paver', 1), cost('feedMix', 9)]).toEqual([{ fibre: 4 }, { wood: 6 }, { wood: 4 }, { stone: 2 }, {}])
    expect(cost('pen', 1, 'off')).toEqual({})
    const noRarity = shopStock(makeState({ settings: { rarity: 'off' } })).map((o) => o.item)
    expect([noRarity.includes('richCompost'), noRarity.includes('quickCompost')]).toEqual([false, true])
  })

  it('tend reaches its own row', async () => {
    const { validateIntent } = await engineOn()
    expect(validateIntent(farm().state, tend)).toBe('nothingToTend')
  })
})
