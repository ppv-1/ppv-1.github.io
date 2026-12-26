// The shop, board, recap, guide, map and bag with the Stock update's switches on (stock.md rule 15).
import { describe, expect, it, vi } from 'vitest'
import { COUNTER_TILE, currentBoard, DEFAULT_SETTINGS, MAX_PENS, MAX_TREES } from '../../engine/index.ts'
import type { FarmState, StockItemId, TallyRow } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, setSlot } from '../../engine/test-helpers.ts'
import { keyOf } from '../session/test-stock.ts'
import { guideAnimalRows, guideHappinessRows, guideSections, guideTreeRows } from './guide.ts'
import { MAP_PX_W, MAP_ROLES, mapLegend, mapPixels } from './map-panel.ts'
import { orderCards, orderDoneText } from './orders.ts'
import { collectToast } from './rarity-text.ts'
import { recap } from './recap.ts'
import { cropFacts, shipRows, shopRows } from './rows.ts'
import { pickSection, shopTabs, stepRow, stepSection } from './shop-tabs.ts'
import type { ShopTabView } from './shop-tabs.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  STORAGE_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
}))

const ME = 'p'

function atShop(options: { gold?: number; settings?: Partial<FarmState['settings']> } = {}): FarmState {
  const state = makeState({ gold: options.gold ?? 5000, clockMs: clockMsAt(10, 0), settings: options.settings })
  addPlayer(state, ME, { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, facing: 'up' })
  setSlot(state, ME, 5, { item: 'wood', count: 31 })
  return state
}
function stockTab(state: FarmState, quantities = {}): ShopTabView {
  const tab = shopTabs(state, ME, quantities).find((t) => t.id === 'stock')
  if (tab === undefined) throw new Error('no Stock tab')
  return tab
}
const good = (state: FarmState, id: StockItemId, quantities = {}) => stockTab(state, quantities).goods.find((g) => g.id === id)

describe('the Stock tab (SK-AC-45)', () => {
  // Only Pond and pantry comes between (pantry.md rule 7.5).
  it('stands right after Storage, with three sections and each of the 13 rows once', () => {
    const state = atShop()
    expect(shopTabs(state, ME, {}).map((t) => t.label)).toEqual(['Seeds', 'Packs', 'Storage', 'Stock', 'Pond and pantry', 'Upgrades'])
    expect(shopRows(state, ME, {}).every((row) => row.item.endsWith('Seed'))).toBe(true)
    expect(stockTab(state).sections.map((s) => [s.label, s.goods.map((g) => g.name)])).toEqual([
      ['Animals', ['Pen', 'Quibbin', 'Fennock', 'Lumbrel', 'Feed mix']],
      ['Orchard', ['Veilpear sapling', 'Rustquince sapling', 'Frostmedlar sapling']],
      ['Yard', ['Rich compost', 'Quick compost', 'Rail fence', 'Field gate', 'Paving slab']],
    ])
    expect(stockTab(state).goods).toHaveLength(13)
  })

  it('has the points of rule 15.1f', () => {
    const points = Object.fromEntries(stockTab(atShop()).goods.map((g) => [g.name, g.points.map((p) => `${p.word}: ${p.text}`)]))
    expect(points).toEqual({
      Pen: ['Holds: 3 animals of one kind', 'Needs: 3 by 3 tiles of free soil'],
      Quibbin: ['Eats: 1 a night', 'Likes: snowknot, brindlehusk', 'Gives: egg, 20 gold'],
      Fennock: ['Eats: 2 a night', 'Likes: dewbulb, snowknot', 'Gives: floss, 40 gold'],
      Lumbrel: ['Eats: 3 a night', 'Likes: sunpod, brindlehusk', 'Gives: cream, 70 gold'],
      'Feed mix': ['Feeds: any animal, 1 serving each'],
      'Veilpear sapling': ['Grows: 7 nights', 'Fruits: spring, summer, every 3 nights', 'Sells for: 60 gold'],
      'Rustquince sapling': ['Grows: 7 nights', 'Fruits: summer, autumn, every 3 nights', 'Sells for: 80 gold'],
      'Frostmedlar sapling': ['Grows: 7 nights', 'Fruits: autumn, winter, every 3 nights', 'Sells for: 100 gold'],
      'Rich compost': ['Next crop: double luck for rarity', 'Lasts: one crop'],
      'Quick compost': ['Next crop: ripe one day sooner', 'Lasts: one crop'],
      'Rail fence': ['Blocks: the way for farmers', 'Joins: other fences and gates'],
      'Field gate': ['Opens: for every farmer by itself'],
      'Paving slab': ['Only: for looks'],
    })
  })

  it('has the price, the materials and the button', () => {
    const pen = good(atShop(), 'pen')
    expect(pen).toMatchObject({ line: '400 gold each', placed: '0 of 4 placed', button: 'Buy for 400', disabledText: 'You need more materials.', action: { type: 'buy', item: 'pen', count: 1 } })
    expect(pen?.tileMaterials.map((m) => m.text)).toEqual(['40 wood (you have 31)', '20 stone (you have 0)'])
    expect(good(atShop(), 'railFence', { railFence: 3 })).toMatchObject({ button: 'Buy 3 for 15', total: 15, disabledReason: null })
    expect(good(atShop({ settings: { overgrowth: 'off' } }), 'pen')).toMatchObject({ materials: [], disabledReason: null })
    expect(good(atShop({ settings: { rarity: 'off' } }), 'richCompost')).toBeUndefined()
    expect(good(atShop({ settings: { rarity: 'off' } }), 'quickCompost')).toBeDefined()
  })

  it('can be read but not bought at the limit (rule 15.1g)', () => {
    const state = atShop({ settings: { overgrowth: 'off' } })
    for (let i = 0; i < MAX_PENS; i++) state.pens[String(2000 + 4 * i)] = { species: null, trough: 0, animals: [] }
    for (let i = 0; i < MAX_TREES; i++) state.trees[String(3000 + i)] = { kind: 'veilpear', days: 0 }
    const full = { disabledReason: 'limitReached', disabledText: 'The farm has all of these it can hold.' }
    expect(good(state, 'pen')).toMatchObject({ placed: '4 of 4 placed', ...full })
    expect(good(state, 'veilpearSapling')).toMatchObject({ placed: null, ...full })
    expect(good(state, 'quibbinCrate')?.disabledReason).toBeNull()
    expect(stockTab(state).sections[1]).toMatchObject({ placed: '24 of 24 placed', limitText: full.disabledText })
    state.clockMs = clockMsAt(20, 0)
    expect(good(state, 'pen')?.disabledReason).toBe('shopClosed')
  })

  it('opens on the first section and row, and falls back to them', () => {
    const tab = stockTab(atShop())
    expect(pickSection(tab, null, null)).toMatchObject({ section: { id: 'animals' }, good: { id: 'pen' } })
    expect(pickSection(tab, 'yard', 'paver')).toMatchObject({ section: { id: 'yard' }, good: { id: 'paver' } })
    expect(pickSection(tab, 'orchard', 'paver')?.good.id).toBe('veilpearSapling')
    expect(pickSection({ ...tab, sections: [] }, null, null)).toBeNull()
  })

  it('moves by the keys of rule 15.1d', () => {
    const { sections } = stockTab(atShop())
    expect(['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowLeft', 'Tab'].map((key) => stepSection(sections, 'animals', key))).toEqual(['orchard', 'yard', 'animals', 'yard', null, null])
    expect(['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowRight'].map((key) => stepRow(5, 0, key))).toEqual([1, 0, 0, 4, null])
    expect(stepRow(5, 4, 'ArrowDown')).toBe(4)
  })
})

describe('the sixth order (rules 10 and 15.8)', () => {
  it('has a card like the others', () => {
    const state = makeState()
    state.orders = { size: 1, animals: 3, extras: { catch: false, make: false }, progress: [0, 0, 0, 0, 0, 4] }
    const cards = orderCards(state, ME)
    expect(cards).toHaveLength(6)
    // Rule 10.5: seed 1 draws tend in spring and collect in winter.
    expect(cards[5]).toMatchObject({ index: 5, goal: 'Tend animals 15 times', progressText: '4 of 15', reward: 75, icon: 'mark.tend', deliverable: null })
    expect(orderDoneText(currentBoard(state), { order: 5, reward: 75, ribbon: false })).toBe('Order done: animals tended 15 times. 75 gold.')
    state.season = 'winter'
    expect(orderCards(state, ME)[5]).toMatchObject({ goal: 'Collect 15 animal products', reward: 150, icon: 'item.quibbinEgg' })
    state.orders = { size: 1, animals: 0, extras: { catch: false, make: false }, progress: [0, 0, 0, 0, 0] }
    expect(orderCards(state, ME)).toHaveLength(5)
  })
})

describe('recap, bin and bag', () => {
  it('credits tending and collecting (rule 10.6)', () => {
    const row = (playerId: string, over: Partial<TallyRow>): TallyRow => ({ playerId, name: playerId, earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0, ...over })
    const notes = recap([row('a', { earned: 5, tended: 4, collected: 9 }), row('b', { earned: 1, tended: 1, collected: 11 })]).lines.map((l) => l.note)
    expect(notes).toEqual(['Tended 80 % of the animals', 'Collected 55 % of the stock and fruit'])
  })

  it('ships products and fruit, and says what they are', () => {
    const state = makeState()
    addPlayer(state, ME)
    setSlot(state, ME, 0, { item: 'quibbinEgg', count: 2, rarity: 'rare' })
    setSlot(state, ME, 1, { item: 'veilpear', count: 1 })
    setSlot(state, ME, 2, { item: 'feedMix', count: 1 })
    expect(shipRows(state, ME).rows.map((r) => [r.name, r.valueEach])).toEqual([['Rare Quibbin egg', 30], ['Veilpear', 60]])
    expect(cropFacts('veilpear')).toBe('Sells for 60 gold.')
    expect(cropFacts('pen')).toBe('Holds 3 animals of one kind. Needs 3 by 3 tiles of free soil.')
    expect(cropFacts('hoe')).toBeNull()
    expect(cropFacts('wood')).toBeNull()
  })

  it('tells everyone about an epic find', () => {
    expect(collectToast({ item: 'quibbinEgg', rarity: 'epic' }, 'Ada')).toBe('Ada collected an epic Quibbin egg.')
    expect(collectToast({ item: 'veilpear', rarity: 'rare' }, 'Ada')).toBeNull()
    expect(collectToast({ item: 'veilpear' }, 'Ada')).toBeNull()
  })
})

describe('How to play (rule 15.10)', () => {
  const OFF = { ...DEFAULT_SETTINGS, rarity: 'off', overgrowth: 'off' } as const
  const text = (title: string, settings = DEFAULT_SETTINGS) => guideSections(settings).find((s) => s.title === title)?.text.join(' ') ?? ''

  it('has the four sections with their numbers', () => {
    expect(text('Animals')).toContain('a pen for 400 gold, 40 wood and 20 stone.')
    expect(text('Animals')).toContain('Fed and tended adds 8, fed but not tended takes 4, and a night without food takes 20.')
    expect(text('Orchard')).toContain('It grows up in 7 nights')
    expect(text('Compost')).toContain('Rich compost: the next crop that ripens there has 2 times the luck')
    expect(text('Fences and gates')).toContain('A rail fence costs 5 gold and 2 wood')
    expect(guideSections(DEFAULT_SETTINGS).flatMap((s) => s.text).join(' ')).not.toMatch(/[!\u2014]|undefined/)
  })

  it('leaves out rich compost, the luck column and materials where they do not count', () => {
    expect(text('Compost', OFF)).not.toMatch(/Rich|fibre/)
    expect(text('Animals', OFF)).not.toContain('wood')
    expect(guideHappinessRows(OFF).every((row) => row.luck === null)).toBe(true)
  })

  it('has the tables', () => {
    expect(guideHappinessRows(DEFAULT_SETTINGS)).toEqual([
      { range: '0 to 29', word: 'Restless', luck: 'No product' },
      { range: '30 to 69', word: 'Content', luck: 'Normal' },
      { range: '70 to 99', word: 'Happy', luck: '2 times' },
      { range: '100', word: 'Thriving', luck: '3 times' },
    ])
    expect(guideAnimalRows()[1]).toEqual({ item: 'fennockCrate', name: 'Fennock', price: 400, eats: '2 servings', likes: 'dewbulb, snowknot', gives: 'Fennock floss', sellPrice: 40 })
    expect(guideTreeRows()[2]).toEqual({ item: 'frostmedlar', name: 'Frostmedlar', seasons: 'Autumn, winter', price: 500, sellPrice: 100 })
  })
})

describe('the farm map (rule 15.12)', () => {
  it('marks and names every fixture', () => {
    const state = makeState({ settings: { overgrowth: 'off' } })
    state.pens[keyOf({ x: 9, y: 10 })] = { species: null, trough: 0, animals: [] }
    state.trees = { [keyOf({ x: 2, y: 8 })]: { kind: 'veilpear', days: 9 }, [keyOf({ x: 3, y: 8 })]: { kind: 'veilpear', days: 10 } }
    state.decor = { [keyOf({ x: 4, y: 8 })]: 'railFence', [keyOf({ x: 5, y: 8 })]: 'fieldGate', [keyOf({ x: 6, y: 8 })]: 'paver' }
    const pixels = mapPixels(state, ME)
    const roles = (x: number, y: number) => new Set([0, 1, MAP_PX_W, MAP_PX_W + 1].map((d) => MAP_ROLES[pixels[2 * y * MAP_PX_W + 2 * x + d] ?? 0]).filter((role) => role !== 'ink'))
    expect([[9, 10], [11, 12], [2, 8], [3, 8], [4, 8], [5, 8], [6, 8]].map(([x = 0, y = 0]) => [...roles(x, y)])).toEqual([
      ['bark-light'], ['bark-light'], ['leaf-light'], ['sun'], ['bark-light'], ['straw', 'bark-light'], ['stone-light'],
    ])
    // A rail fence is drawn, and named, as the map's own fence.
    expect(mapLegend().map((entry) => entry.label)).toEqual(expect.arrayContaining(['Fence', 'Pen', 'Orchard tree', 'Ripe orchard tree', 'Field gate', 'Paving slab']))
  })
})
