// clearing.md rules 4.9, 5 and 6.1 (CL-AC-26, the buy part of CL-AC-30): materials at the counter, with the tools and the storage switched on.
import { describe, expect, it, vi } from 'vitest'
import { CHEST_PRICE, CROPS, MAX_STACK, UPGRADE_PRICES, WILD_CROPS } from './constants.ts'
import { advance, validateIntent } from './farm.ts'
import { BIN_TILE, BOARD_TILE, COUNTER_TILE } from './map.ts'
import { shopMaterials, takeMaterials, upgradeMaterials } from './materials.ts'
import { addPlayer, clockMsAt, cloneState, fillInventory, makeState, playerOf, setSlot, slotsWith } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, ItemStack, Season, ShopItemId, UpgradeLevel, UpgradeLine, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), CLEARING_TOOLS_ON: true, STORAGE_ON: true }))

const below = (tile: { x: number; y: number }) => ({ x: tile.x, y: tile.y + 1 })

function shop(gold: number, bag: Record<number, ItemStack>, overgrowth: WorldSettings['overgrowth'] = 'light'): FarmState {
  const state = makeState({ gold, clockMs: clockMsAt(9, 0), settings: { overgrowth } })
  addPlayer(state, 'p1', { tile: below(COUNTER_TILE), inventory: slotsWith(bag) })
  return state
}
const upgrade = (line: UpgradeLine, level: UpgradeLevel): Intent => ({ type: 'upgrade', t: 0, playerId: 'p1', line, level })
const buy = (item: ShopItemId, count = 1): Intent => ({ type: 'buy', t: 0, playerId: 'p1', item, count })
const act = (state: FarmState, intent: Intent): GameEvent[] => advance(state, [{ ...intent, t: state.time }], state.time + 10)

/** The refusal, which must change nothing. */
function refusal(state: FarmState, intent: Intent) {
  const before = cloneState(state)
  const reason = validateIntent(state, intent)
  expect(state).toEqual(before)
  return reason
}

describe('takeMaterials (rules 5.3, 5.4)', () => {
  it('takes from the lowest slots first, over several stacks', () => {
    const bag = slotsWith({ 1: { item: 'wood', count: 4 }, 2: { item: 'fibre', count: 9 }, 5: { item: 'wood', count: 8 }, 9: { item: 'wood', count: 3 } })
    expect(takeMaterials(bag, { wood: 10, fibre: 5 })).toBe(true)
    expect(bag).toEqual(slotsWith({ 2: { item: 'fibre', count: 4 }, 5: { item: 'wood', count: 2 }, 9: { item: 'wood', count: 3 } }))
  })

  it('is all or nothing, and an empty cost takes nothing', () => {
    const bag = slotsWith({ 0: { item: 'wood', count: 10 }, 1: { item: 'fibre', count: 4 } })
    const before = structuredClone(bag)
    expect(takeMaterials(bag, { wood: 10, fibre: 5 })).toBe(false)
    expect(takeMaterials(bag, {})).toBe(true)
    expect(bag).toEqual(before)
  })
})

describe('the two new upgrade lines (rule 4.9, CL-AC-26)', () => {
  it('cost gold and materials at each level; all fourteen upgrades cost 18400 gold', () => {
    const state = shop(2900, { 0: { item: 'wood', count: 99 }, 1: { item: 'wood', count: 1 }, 2: { item: 'fibre', count: 40 }, 3: { item: 'stone', count: 70 } })
    for (const line of ['tanglehook', 'rubblemaul'] as const) {
      expect(act(state, upgrade(line, 2))).toMatchObject([{ type: 'upgraded', line, level: 2, cost: 250 }])
      expect(act(state, upgrade(line, 3))).toMatchObject([{ type: 'upgraded', line, level: 3, cost: 1200 }])
      expect(refusal(state, upgrade(line, 3))).toBe('maxLevel')
      expect(upgradeMaterials(state, line)).toEqual({})
    }
    expect(state.gold).toBe(0)
    expect(playerOf(state, 'p1').inventory).toEqual(slotsWith({}))
    expect(Object.values(UPGRADE_PRICES).flat().reduce((a, b) => a + b, 0)).toBe(18400)
  })

  it('one item short is notEnoughItems, after notEnoughGold, and changes nothing', () => {
    const state = shop(249, { 0: { item: 'wood', count: 10 }, 1: { item: 'stone', count: 9 } })
    expect(refusal(state, upgrade('rubblemaul', 2))).toBe('notEnoughGold')
    state.gold = 250
    expect(refusal(state, upgrade('rubblemaul', 2))).toBe('notEnoughItems')
    setSlot(state, 'p1', 1, { item: 'stone', count: 10 })
    expect(refusal(state, upgrade('rubblemaul', 2))).toBeNull()
  })

  it("does not count another player's bag", () => {
    const state = shop(250, {})
    addPlayer(state, 'p2', { inventory: slotsWith({ 0: { item: 'wood', count: 10 }, 1: { item: 'stone', count: 10 } }) })
    expect(refusal(state, upgrade('rubblemaul', 2))).toBe('notEnoughItems')
  })

  it('the four old lines need no materials', () => {
    const state = shop(10500, {})
    for (const line of ['hoe', 'wateringCan', 'basket', 'sluice'] as const) {
      for (const level of [2, 3] as const) expect(act(state, upgrade(line, level))).toMatchObject([{ type: 'upgraded', line, level }])
    }
  })
})

describe('buying a chest (rules 5.4, 6.1)', () => {
  it('takes the gold and the materials of each chest together', () => {
    const state = shop(200, { 0: { item: 'wood', count: 21 }, 1: { item: 'fibre', count: 10 } })
    expect(act(state, buy('chest', 2))).toMatchObject([{ type: 'bought', item: 'chest', count: 2, cost: 2 * CHEST_PRICE }])
    expect(state.gold).toBe(0)
    expect(playerOf(state, 'p1').inventory).toEqual(slotsWith({ 0: { item: 'wood', count: 1 }, 1: { item: 'chest', count: 2 } }))
  })

  it('checks gold, then materials, then room', () => {
    const state = shop(99, { 0: { item: 'wood', count: 11 }, 1: { item: 'fibre', count: 5 } })
    fillInventory(state, 'p1', { item: 'dewbulb', count: MAX_STACK })
    expect(refusal(state, buy('chest'))).toBe('notEnoughGold')
    state.gold = 100
    expect(refusal(state, buy('chest', 1))).toBeNull() // the fibre leaves slot 1 before the chest needs it
    setSlot(state, 'p1', 1, { item: 'fibre', count: 6 })
    expect(refusal(state, buy('chest'))).toBe('inventoryFull')
    setSlot(state, 'p1', 1, { item: 'fibre', count: 4 })
    expect(refusal(state, buy('chest'))).toBe('notEnoughItems')
  })

  it('seeds and channels need no materials', () => {
    const state = shop(500, {})
    expect([shopMaterials(state, 'dewbulbSeed', 9), shopMaterials(state, 'channel', 9)]).toEqual([{}, {}])
    expect(validateIntent(state, buy('channel'))).toBeNull()
  })
})

it('on an `off` farm every material cost is zero (rule 5.4)', () => {
  const state = shop(600, {}, 'off')
  for (const intent of [upgrade('tanglehook', 2), upgrade('rubblemaul', 2), buy('chest')]) expect(act(state, intent)[0]?.type).not.toBe('rejected')
  expect(state.gold).toBe(0)
})

it('wild seeds are never in stock, in any season (rule 16.6)', () => {
  for (const season of ['spring', 'summer', 'autumn', 'winter'] satisfies Season[]) {
    const state = shop(1000, {})
    state.season = season
    for (const crop of WILD_CROPS) {
      expect(CROPS[crop].seedPrice).toBeNull()
      expect(refusal(state, buy(`${crop}Seed`))).toBe('notInStock')
    }
  }
})

it('materials, the new tools and chests cannot be shipped, and materials cannot be delivered (rule 5.2)', () => {
  const state = makeState()
  const items = ['wood', 'stone', 'fibre', 'tanglehook', 'rubblemaul', 'chest'] as const
  addPlayer(state, 'p1', { tile: below(BIN_TILE), inventory: slotsWith(Object.fromEntries(items.map((item, i) => [i, { item, count: 1 }]))) })
  for (const slot of items.keys()) expect(refusal(state, { type: 'ship', t: 0, playerId: 'p1', slot, count: 1 })).toBe('cannotShip')
  addPlayer(state, 'p1', { tile: below(BOARD_TILE), inventory: slotsWith({ 0: { item: 'wood', count: 1 } }) })
  for (const order of [0, 1, 2] as const) expect(refusal(state, { type: 'deliver', t: 0, playerId: 'p1', order, slot: 0, count: 1 })).toBe('wrongItem')
})
