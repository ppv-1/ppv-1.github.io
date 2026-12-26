import { afterEach, describe, expect, it, vi } from 'vitest'
import * as constants from './constants.ts'
import { SEASONS, STARTING_GOLD } from './constants.ts'
import { applyBuy, applyShip, binValue, checkBuy, checkShip, shopStock } from './economy.ts'
import { BIN_TILE } from './map.ts'
import {
  addPlayer,
  clockMsAt,
  cloneState,
  eventsOfType,
  fillInventory,
  makeState,
  playerOf,
  setSlot,
  slotsWith,
  starterSlots,
} from './test-helpers.ts'
import type { BuyIntent, FarmState, GameEvent, ShipIntent, ShopItemId, TileXY } from './types.ts'

/** Path tile below the counter (14,3): the counter is in reach. */
const AT_COUNTER: TileXY = { x: 14, y: 4 }
/** Path tile below the bin: the bin is in reach. */
const AT_BIN: TileXY = { x: BIN_TILE.x, y: BIN_TILE.y + 1 }
/** Spawn 0 (4,5): neither the counter nor the bin is in reach. */
const AWAY: TileXY = { x: 4, y: 5 }

function buy(item: ShopItemId, count: number, playerId = 'p1'): BuyIntent {
  return { type: 'buy', t: 0, playerId, item, count }
}

function ship(slot: number, count: number, playerId = 'p1'): ShipIntent {
  return { type: 'ship', t: 0, playerId, slot, count }
}

function shopState(hour = 9, minute = 0, tile: TileXY = AT_COUNTER): FarmState {
  const state = makeState({ clockMs: clockMsAt(hour, minute), time: 1230 })
  addPlayer(state, 'p1', { tile })
  return state
}

function binState(tile: TileXY = AT_BIN): FarmState {
  const state = makeState({ time: 2000 })
  addPlayer(state, 'p1', {
    tile,
    inventory: slotsWith({
      0: { item: 'hoe', count: 1 },
      1: { item: 'dewbulbSeed', count: 5 },
      2: { item: 'dewbulb', count: 4 },
      3: { item: 'sunpod', count: 6 },
      4: { item: 'dewbulb', count: 2 },
    }),
  })
  return state
}

/** What the shop sells by the season: up to the channel. The goods sold after it all year are in the contract and shop tests of each update. */
const seedStock = (state: FarmState) => shopStock(state).slice(0, shopStock(state).findIndex((offer) => offer.item === 'channel') + 1)

describe('shop (rule 11.2)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('G-AC-30 buying 3 dewbulbSeed at 09:00 by the counter costs 60, merges and emits bought', () => {
    const state = shopState()
    expect(checkBuy(state, buy('dewbulbSeed', 3))).toBeNull()
    const events: GameEvent[] = []
    applyBuy(state, buy('dewbulbSeed', 3), events)
    expect(state.gold).toBe(STARTING_GOLD - 60)
    expect(playerOf(state, 'p1').inventory[2]).toEqual({ item: 'dewbulbSeed', count: 12 })
    expect(playerOf(state, 'p1').inventory.filter((s) => s !== null)).toHaveLength(3)
    expect(events).toEqual([{ type: 'bought', t: 1230, playerId: 'p1', item: 'dewbulbSeed', count: 3, cost: 60 }])
  })

  it('G-AC-30 a new seed kind goes into the first empty slot', () => {
    const state = shopState()
    const events: GameEvent[] = []
    applyBuy(state, buy('sunpodSeed', 2), events)
    expect(state.gold).toBe(STARTING_GOLD - 80)
    expect(playerOf(state, 'p1').inventory[3]).toEqual({ item: 'sunpodSeed', count: 2 })
    expect(eventsOfType(events, 'bought')[0]?.cost).toBe(80)
  })

  it('G-AC-30 a cost above gold is notEnoughGold and gold is unchanged; equal to gold is accepted', () => {
    const state = shopState()
    state.gold = 59
    const before = cloneState(state)
    expect(checkBuy(state, buy('dewbulbSeed', 3))).toBe('notEnoughGold')
    expect(state).toEqual(before)
    state.gold = 60
    expect(checkBuy(state, buy('dewbulbSeed', 3))).toBeNull()
    applyBuy(state, buy('dewbulbSeed', 3), [])
    expect(state.gold).toBe(0)
  })

  it('G-AC-31 shopClosed at 06:59 and 18:00, accepted at 07:00 and 17:59', () => {
    expect(checkBuy(shopState(6, 59), buy('dewbulbSeed', 1))).toBe('shopClosed')
    expect(checkBuy(shopState(18, 0), buy('dewbulbSeed', 1))).toBe('shopClosed')
    expect(checkBuy(shopState(7, 0), buy('dewbulbSeed', 1))).toBeNull()
    expect(checkBuy(shopState(17, 59), buy('dewbulbSeed', 1))).toBeNull()
  })

  it('G-AC-31 away from the counter is notAtShop, even when closed', () => {
    expect(checkBuy(shopState(9, 0, AWAY), buy('dewbulbSeed', 1))).toBe('notAtShop')
    expect(checkBuy(shopState(6, 59, AWAY), buy('dewbulbSeed', 1))).toBe('notAtShop')
    expect(checkBuy(shopState(9, 0, AT_BIN), buy('dewbulbSeed', 1))).toBe('notAtShop')
  })

  it('G-AC-32 spring stock is dewbulbSeed 20, sunpodSeed 40; flarecurlSeed is notInStock', () => {
    const state = shopState()
    expect(seedStock(state)).toEqual([
      { item: 'dewbulbSeed', price: 20 },
      { item: 'sunpodSeed', price: 40 },
      { item: 'channel', price: 30 },
    ])
    expect(checkBuy(state, buy('flarecurlSeed', 1))).toBe('notInStock')
  })

  it('G-AC-32 stock follows the season in CROPS table order', () => {
    const state = shopState()
    state.season = 'summer'
    expect(seedStock(state)).toEqual([
      { item: 'sunpodSeed', price: 40 },
      { item: 'flarecurlSeed', price: 45 },
      { item: 'brindlehuskSeed', price: 30 },
      { item: 'channel', price: 30 },
    ])
    state.season = 'winter'
    expect(seedStock(state)).toEqual([
      { item: 'duskgourdSeed', price: 60 },
      { item: 'snowknotSeed', price: 15 },
      { item: 'channel', price: 30 },
    ])
    expect(checkBuy(state, buy('dewbulbSeed', 1))).toBe('notInStock')
    expect(checkBuy(state, buy('snowknotSeed', 1))).toBeNull()
  })

  it('almanac.md 17.13 pack seeds are not in stock, in any season', () => {
    const state = shopState()
    for (const season of SEASONS) {
      state.season = season
      for (const item of ['mistcupSeed', 'gildplumSeed'] as const) expect(checkBuy(state, buy(item, 1))).toBe('notInStock')
    }
  })

  it('clearing.md: while storage is off a chest is notInStock', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, STORAGE_ON: false }))
    const { checkBuy } = await import('./economy.ts')
    const state = shopState()
    expect(checkBuy(state, buy('chest', 1))).toBe('notInStock')
  })

  it('G-AC-32 notInStock comes before notEnoughGold', () => {
    const state = shopState()
    state.gold = 0
    expect(checkBuy(state, buy('flarecurlSeed', 1))).toBe('notInStock')
  })

  it('buy rejects unknownPlayer and asleep first', () => {
    const state = shopState(8, 0, AWAY)
    expect(checkBuy(state, buy('dewbulbSeed', 1, 'nobody'))).toBe('unknownPlayer')
    playerOf(state, 'p1').asleep = true
    expect(checkBuy(state, buy('dewbulbSeed', 1))).toBe('asleep')
  })

  it('G-AC-36 a buy that does not fit is inventoryFull and changes nothing', () => {
    const state = shopState()
    fillInventory(state, 'p1', { item: 'dewbulb', count: 1 })
    setSlot(state, 'p1', 2, { item: 'dewbulbSeed', count: 98 })
    const before = cloneState(state)
    expect(checkBuy(state, buy('dewbulbSeed', 2))).toBe('inventoryFull')
    expect(state).toEqual(before)
    expect(checkBuy(state, buy('dewbulbSeed', 1))).toBeNull()
  })

  it('shopStock returns new objects', () => {
    const state = shopState()
    const stock = shopStock(state)
    const first = stock[0]
    if (first !== undefined) first.price = 1
    expect(shopStock(state)[0]?.price).toBe(20)
  })
})

describe('shipping bin (rule 11.3)', () => {
  it('G-AC-33 ship moves items into the bin, merged by item, new items at the end', () => {
    const state = binState()
    const events: GameEvent[] = []
    expect(checkShip(state, ship(2, 3))).toBeNull()
    applyShip(state, ship(2, 3), events)
    expect(playerOf(state, 'p1').inventory[2]).toEqual({ item: 'dewbulb', count: 1 })
    expect(state.bin).toEqual([{ item: 'dewbulb', count: 3 }])
    applyShip(state, ship(3, 6), events)
    expect(playerOf(state, 'p1').inventory[3]).toBeNull()
    applyShip(state, ship(4, 2), events)
    expect(playerOf(state, 'p1').inventory[4]).toBeNull()
    expect(state.bin).toEqual([
      { item: 'dewbulb', count: 5 },
      { item: 'sunpod', count: 6 },
    ])
    expect(events).toEqual([
      { type: 'shipped', t: 2000, playerId: 'p1', item: 'dewbulb', count: 3, value: 150 },
      { type: 'shipped', t: 2000, playerId: 'p1', item: 'sunpod', count: 6, value: 180 },
      { type: 'shipped', t: 2000, playerId: 'p1', item: 'dewbulb', count: 2, value: 100 },
    ])
  })

  it('G-AC-33 binValue is the sum of count x sell price', () => {
    const state = makeState()
    expect(binValue(state)).toBe(0)
    state.bin = [
      { item: 'dewbulb', count: 5 },
      { item: 'sunpod', count: 6 },
      { item: 'duskgourd', count: 2 },
    ]
    expect(binValue(state)).toBe(5 * 50 + 6 * 30 + 2 * 170)
  })

  it('G-AC-33 tools and seeds are cannotShip', () => {
    const state = binState()
    expect(checkShip(state, ship(0, 1))).toBe('cannotShip')
    expect(checkShip(state, ship(1, 1))).toBe('cannotShip')
  })

  it('G-AC-33 a count above the stack is notEnoughItems; equal is accepted', () => {
    const state = binState()
    expect(checkShip(state, ship(2, 5))).toBe('notEnoughItems')
    expect(checkShip(state, ship(2, 4))).toBeNull()
  })

  it('G-AC-33 away from the bin is notAtBin', () => {
    expect(checkShip(binState(AWAY), ship(2, 1))).toBe('notAtBin')
    expect(checkShip(binState(AT_COUNTER), ship(2, 1))).toBe('notAtBin')
  })

  it('ship check order: unknownPlayer, asleep, notAtBin, emptySlot, cannotShip, notEnoughItems', () => {
    const state = binState(AWAY)
    expect(checkShip(state, ship(9, 1, 'nobody'))).toBe('unknownPlayer')
    playerOf(state, 'p1').asleep = true
    expect(checkShip(state, ship(9, 1))).toBe('asleep')
    playerOf(state, 'p1').asleep = false
    expect(checkShip(state, ship(9, 1))).toBe('notAtBin')
    const near = binState()
    expect(checkShip(near, ship(9, 1))).toBe('emptySlot')
    expect(checkShip(near, ship(0, 5))).toBe('cannotShip')
  })

  it('checks never mutate the state', () => {
    const state = binState()
    const before = cloneState(state)
    checkShip(state, ship(2, 4))
    checkShip(state, ship(0, 1))
    checkBuy(state, buy('dewbulbSeed', 1))
    shopStock(state)
    binValue(state)
    expect(state).toEqual(before)
  })

  it('G-AC-34 maths: two players ship into one bin and binValue sums both', () => {
    const state = binState()
    addPlayer(state, 'p2', { tile: { x: BIN_TILE.x + 1, y: BIN_TILE.y + 1 }, inventory: starterSlots() })
    setSlot(state, 'p2', 5, { item: 'dewbulb', count: 3 })
    applyShip(state, ship(2, 4), [])
    applyShip(state, ship(5, 3, 'p2'), [])
    expect(state.bin).toEqual([{ item: 'dewbulb', count: 7 }])
    expect(binValue(state)).toBe(350)
  })
})
