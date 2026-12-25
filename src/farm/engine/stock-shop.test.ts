// stock.md rules 1.1, 1.8, 1.10, 5.1 and 7.1 at the counter and the bin (SK-AC-26), with every Clearing and Stock switch on.
import { describe, expect, it, vi } from 'vitest'
import { STOCK_PRODUCT_IDS, TREE_IDS } from './common.ts'
import { MAX_PENS, MAX_STACK, SEASONS } from './constants.ts'
import { binValue, shopStock } from './economy.ts'
import { advance, validateIntent } from './farm.ts'
import { BIN_TILE, COUNTER_TILE, tileIndex } from './map.ts'
import { addPlayer, clockMsAt, cloneState, fillInventory, makeState, playerOf, slotsWith } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, ItemStack, MaterialId, StockItemId, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  STORAGE_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
}))

/** Rules 1.1, 3.1, 4.1, 6.1 and 7.1, written out. */
const PRICES: Readonly<Record<StockItemId, [gold: number, materials: Partial<Record<MaterialId, number>>]>> = {
  pen: [400, { wood: 40, stone: 20 }],
  quibbinCrate: [150, {}],
  fennockCrate: [400, {}],
  lumbrelCrate: [900, {}],
  veilpearSapling: [300, {}],
  rustquinceSapling: [400, {}],
  frostmedlarSapling: [500, {}],
  feedMix: [12, {}],
  richCompost: [10, { fibre: 4 }],
  quickCompost: [10, { fibre: 4 }],
  railFence: [5, { wood: 2 }],
  fieldGate: [20, { wood: 4 }],
  paver: [5, { stone: 2 }],
}
const ITEMS = Object.keys(PRICES) as StockItemId[]

function shop(gold: number, bag: ItemStack[], settings: Partial<WorldSettings> = {}): FarmState {
  const state = makeState({ gold, clockMs: clockMsAt(9, 0), settings })
  addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, inventory: slotsWith({ ...bag }) })
  return state
}
const buy = (item: StockItemId, count = 1): Intent => ({ type: 'buy', t: 0, playerId: 'p1', item, count })
const act = (state: FarmState, intent: Intent): GameEvent[] => advance(state, [{ ...intent, t: state.time }], state.time + 10)
const bagOf = (state: FarmState): ItemStack[] => playerOf(state, 'p1').inventory.flatMap((slot) => (slot === null ? [] : [slot]))
const stacks = (materials: Partial<Record<MaterialId, number>>, times = 1): ItemStack[] =>
  Object.entries(materials).map(([item, count]) => ({ item: item as MaterialId, count: count * times }))

/** The refusal, which must change nothing. */
function refusal(state: FarmState, intent: Intent) {
  const before = cloneState(state)
  const reason = validateIntent(state, intent)
  expect(state).toEqual(before)
  return reason
}

describe('buying (SK-AC-26)', () => {
  it('takes the gold and the materials of each one together', () => {
    for (const item of ITEMS) {
      const [gold, materials] = PRICES[item]
      const state = shop(2 * gold, stacks(materials, 2))
      expect(act(state, buy(item, 2))).toMatchObject([{ type: 'bought', item, count: 2, cost: 2 * gold }])
      expect([state.gold, bagOf(state)]).toEqual([0, [{ item, count: 2 }]])
    }
  })

  it('one gold short is notEnoughGold, then one material short is notEnoughItems, and nothing changes', () => {
    for (const item of ITEMS) {
      const [gold, materials] = PRICES[item]
      expect(refusal(shop(gold - 1, []), buy(item))).toBe('notEnoughGold')
      for (const short of Object.keys(materials)) {
        const bag = stacks(materials).map((s) => (s.item === short ? { ...s, count: s.count - 1 } : s))
        expect(refusal(shop(gold, bag), buy(item))).toBe('notEnoughItems')
      }
      expect(refusal(shop(gold, stacks(materials)), buy(item))).toBeNull()
    }
  })

  it("does not take from another player's bag", () => {
    const state = shop(400, [])
    addPlayer(state, 'p2', { inventory: slotsWith({ 0: { item: 'wood', count: 40 }, 1: { item: 'stone', count: 20 } }) })
    expect(refusal(state, buy('pen'))).toBe('notEnoughItems')
  })

  it('with `overgrowth` off gold alone is enough, and materials stay in the bag (rule 1.10)', () => {
    for (const item of ITEMS) {
      const state = shop(PRICES[item][0], [{ item: 'wood', count: 99 }], { overgrowth: 'off' })
      expect(act(state, buy(item))).toMatchObject([{ type: 'bought', item }])
      expect([state.gold, bagOf(state)]).toEqual([0, [{ item: 'wood', count: 99 }, { item, count: 1 }]])
    }
  })

  it('the slot that the materials leave free counts as room; without that it is inventoryFull', () => {
    const state = shop(1000, [{ item: 'wood', count: 40 }, { item: 'stone', count: 21 }])
    fillInventory(state, 'p1', { item: 'dewbulbSeed', count: MAX_STACK })
    expect(refusal(state, buy('pen'))).toBeNull()
    expect(refusal(state, buy('quibbinCrate'))).toBe('inventoryFull')
  })

  it('is sold in every season; only rich compost goes away with `rarity` off (rules 1.1, 7.1)', () => {
    for (const season of SEASONS) {
      const state = shop(0, [])
      state.season = season
      const stock = shopStock(state).map((offer) => offer.item)
      expect(ITEMS.filter((item) => !stock.includes(item))).toEqual([])
    }
    const off = shop(999, [{ item: 'fibre', count: 99 }], { rarity: 'off' })
    expect(ITEMS.filter((item) => refusal(off, buy(item)) === 'notInStock')).toEqual(['richCompost'])
  })

  it('a farm that holds all its pens may still buy one: the limit is checked when it is placed (rule 1.8)', () => {
    const state = shop(400, stacks(PRICES.pen[1]))
    for (let i = 0; i < MAX_PENS; i++) state.pens[String(tileIndex(23 + 3 * i, 46))] = { species: null, trough: 0, animals: [] }
    expect(refusal(state, buy('pen'))).toBeNull()
  })
})

describe('shipping (rule 5.1)', () => {
  const ship = (slot: number, count: number): Intent => ({ type: 'ship', t: 0, playerId: 'p1', slot, count })
  function atBin(bag: ItemStack[]): FarmState {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: BIN_TILE.x, y: BIN_TILE.y + 1 }, inventory: slotsWith({ ...bag }) })
    return state
  }

  it('products and fruit ship by item and rarity, at their price, and count as earned', () => {
    const worth = [20, 40, 70, 60, 80, 100]
    for (const [i, item] of [...STOCK_PRODUCT_IDS, ...TREE_IDS].entries()) {
      const price = worth[i] ?? 0
      const state = atBin([{ item, count: 3 }, { item, count: 2, rarity: 'legendary' }])
      expect(act(state, ship(0, 1))).toMatchObject([{ type: 'shipped', item, count: 1, value: price }])
      expect(act(state, ship(0, 2))).toMatchObject([{ type: 'shipped', value: 2 * price }])
      expect(act(state, ship(1, 2))).toMatchObject([{ type: 'shipped', item, rarity: 'legendary', value: 7 * price }])
      expect(state.bin).toEqual([{ item, count: 3 }, { item, count: 2, rarity: 'legendary' }])
      expect([binValue(state), playerOf(state, 'p1').today.earned]).toEqual([10 * price, 10 * price])
    }
  })

  it('nothing that the counter sells ships', () => {
    for (const item of ITEMS) expect(refusal(atBin([{ item, count: 1 }]), ship(0, 1))).toBe('cannotShip')
  })
})
