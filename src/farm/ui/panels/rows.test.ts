import { describe, expect, it } from 'vitest'
import { addPlayer, clockMsAt, fillInventory, makeState, setSlot, slotsWith } from '../../engine/test-helpers.ts'
import { BIN_TILE, COUNTER_TILE } from '../../engine/index.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { boughtText, boughtToast, CHANNEL_FACTS, channelRow, clampQuantity, cropFacts, sharedReason, shipRows, shopHoursText, shopRows } from './rows.ts'

// Beside the props wherever the map puts them, so a map change does not break these tests.
const COUNTER_SIDE = { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }
const BIN_SIDE = { x: BIN_TILE.x, y: BIN_TILE.y + 1 }

function shopFarm(hour = 10) {
  const state = makeState({ clockMs: clockMsAt(hour, 0) })
  addPlayer(state, 'p1', { tile: COUNTER_SIDE, facing: 'up' })
  return state
}

describe('shopRows (FU-AC-34)', () => {
  it('lists the spring stock with prices, enabled when open with gold and room', () => {
    const rows = shopRows(shopFarm(), 'p1', { dewbulbSeed: 3 })
    expect(rows).toEqual([
      { item: 'dewbulbSeed', name: 'Dewbulb seeds', price: 20, quantity: 3, total: 60, materials: [], disabledReason: null, disabledText: null, facts: 'Ripe in 3 days. Spring. Sells for 50 gold.' },
      { item: 'sunpodSeed', name: 'Sunpod seeds', price: 40, quantity: 1, total: 40, materials: [], disabledReason: null, disabledText: null, facts: 'Ripe in 4 days, regrows in 2. Spring, summer. Sells for 30 gold.' },
    ])
  })

  it('gives the closed reason as text', () => {
    const rows = shopRows(shopFarm(6), 'p1', {})
    expect(rows.map((r) => r.disabledReason)).toEqual(['shopClosed', 'shopClosed'])
    expect(rows[0]?.disabledText).toBe(REJECT_MESSAGES.shopClosed)
  })

  it('gives the gold reason', () => {
    const state = shopFarm()
    state.gold = 30
    const rows = shopRows(state, 'p1', { dewbulbSeed: 2 })
    expect(rows.map((r) => r.disabledReason)).toEqual(['notEnoughGold', 'notEnoughGold'])
    expect(shopRows(state, 'p1', { dewbulbSeed: 1 })[0]?.disabledReason).toBeNull()
  })

  it('gives the full-bag reason', () => {
    const state = shopFarm()
    setSlot(state, 'p1', 2, { item: 'hoe', count: 1 })
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    const rows = shopRows(state, 'p1', {})
    expect(rows.map((r) => r.disabledText)).toEqual([REJECT_MESSAGES.inventoryFull, REJECT_MESSAGES.inventoryFull])
  })

  it('clamps the quantity to 1..99', () => {
    const state = shopFarm()
    state.gold = 999999
    expect(shopRows(state, 'p1', { dewbulbSeed: 0, sunpodSeed: 150 }).map((r) => r.quantity)).toEqual([1, 99])
    expect(shopRows(state, 'p1', { dewbulbSeed: Number.NaN, sunpodSeed: 2.7 }).map((r) => r.quantity)).toEqual([1, 2])
    expect(clampQuantity(-5)).toBe(1)
    expect(clampQuantity(7, 5)).toBe(5)
  })

  it('formats the hours and the bought line', () => {
    expect(shopHoursText(shopFarm())).toBe('Open now, 07:00 to 18:00')
    expect(shopHoursText(shopFarm(18))).toBe('Closed. Open 07:00 to 18:00')
    expect(boughtText({ item: 'dewbulbSeed', count: 3, cost: 60 })).toBe('Bought 3 Dewbulb seeds for 60 gold.')
    expect(boughtToast({ item: 'dewbulbSeed', count: 9, cost: 180 }, 'Ada')).toBe('Ada bought 9 Dewbulb seeds for 180 gold.')
  })
})

describe('shipRows (FU-AC-34)', () => {
  it('lists only produce slots and totals the bin with binValue', () => {
    const state = makeState()
    addPlayer(state, 'p1', {
      tile: BIN_SIDE,
      facing: 'up',
      inventory: slotsWith({
        0: { item: 'hoe', count: 1 },
        2: { item: 'dewbulbSeed', count: 9 },
        5: { item: 'dewbulb', count: 3 },
        9: { item: 'sunpod', count: 2 },
      }),
    })
    state.bin = [{ item: 'dewbulb', count: 2 }, { item: 'flarecurl', count: 1 }]
    const data = shipRows(state, 'p1')
    expect(data.rows).toEqual([
      { slot: 5, item: 'dewbulb', rarity: 'common', name: 'Dewbulb', count: 3, valueEach: 50, valueAll: 150, disabledReason: null, disabledText: null },
      { slot: 9, item: 'sunpod', rarity: 'common', name: 'Sunpod', count: 2, valueEach: 30, valueAll: 60, disabledReason: null, disabledText: null },
    ])
    expect(data.bin).toEqual([
      { item: 'dewbulb', rarity: 'common', name: 'Dewbulb', count: 2, valueEach: 50, value: 100 },
      { item: 'flarecurl', rarity: 'common', name: 'Flarecurl', count: 1, valueEach: 120, value: 120 },
    ])
    expect(data.binTotal).toBe(220)
  })

  it('prices a rare stack and a rare bin line at their rarity and names both (almanac.md rule 15.11)', () => {
    const state = makeState()
    addPlayer(state, 'p1', {
      tile: BIN_SIDE,
      facing: 'up',
      inventory: slotsWith({ 5: { item: 'dewbulb', count: 2, rarity: 'epic' }, 6: { item: 'dewbulb', count: 1 } }),
    })
    state.bin = [{ item: 'dewbulb', count: 1 }, { item: 'dewbulb', count: 3, rarity: 'mythic' }]
    const data = shipRows(state, 'p1')
    expect(data.rows.map((r) => [r.name, r.rarity, r.valueEach, r.valueAll])).toEqual([['Epic Dewbulb', 'epic', 100, 200], ['Dewbulb', 'common', 50, 50]])
    expect(data.bin.map((l) => [l.name, l.valueEach, l.value])).toEqual([['Dewbulb', 50, 50], ['Mythic Dewbulb', 350, 1050]])
    expect(data.binTotal).toBe(1100)
  })

  it('disables Ship away from the bin and is empty without produce', () => {
    const state = makeState()
    addPlayer(state, 'p1', { inventory: slotsWith({ 3: { item: 'dewbulb', count: 1 } }) })
    expect(shipRows(state, 'p1').rows[0]?.disabledText).toBe(REJECT_MESSAGES.notAtBin)
    const empty = makeState()
    addPlayer(empty, 'p1')
    expect(shipRows(empty, 'p1')).toEqual({ rows: [], bin: [], binTotal: 0 })
  })
})

describe('sharedReason (rule 8, shipping row; rule 15.8)', () => {
  it('gives the reason once when every row has the same one', () => {
    const a = { disabledText: 'Stand next to the bin to ship.' }
    expect(sharedReason([a, { ...a }])).toBe('Stand next to the bin to ship.')
    expect(sharedReason([a])).toBe('Stand next to the bin to ship.')
  })

  it('gives null for no rows, an enabled row, or different reasons', () => {
    expect(sharedReason([])).toBeNull()
    expect(sharedReason([{ disabledText: 'x' }, { disabledText: null }])).toBeNull()
    expect(sharedReason([{ disabledText: 'x' }, { disabledText: 'y' }])).toBeNull()
  })
})

describe('cropFacts (FU-AC-57)', () => {
  it('gives the same facts for a seed and its produce, with regrowth when the crop regrows', () => {
    expect(cropFacts('dewbulbSeed')).toBe('Ripe in 3 days. Spring. Sells for 50 gold.')
    expect(cropFacts('dewbulb')).toBe(cropFacts('dewbulbSeed'))
    expect(cropFacts('sunpod')).toBe('Ripe in 4 days, regrows in 2. Spring, summer. Sells for 30 gold.')
    expect(cropFacts('mistcupSeed')).toBe('Ripe in 5 days. Every season. Sells for 60 gold.')
    expect(cropFacts('larkspindleSeed')).toBe('Ripe in 4 days. Spring. Sells for 130 gold. Often gives its seed back.')
  })

  it('is null for tools', () => {
    expect(cropFacts('hoe')).toBeNull()
    expect(cropFacts('wateringCan')).toBeNull()
  })
})

describe('channelRow (almanac.md rule 9.2)', () => {
  it('is its own row with the channel text, kept out of the seed rows', () => {
    const state = shopFarm()
    expect(shopRows(state, 'p1', {}).map((r) => r.item)).not.toContain('channel')
    expect(channelRow(state, 'p1', { channel: 4 })).toMatchObject({ item: 'channel', name: 'Clay channel', price: 30, quantity: 4, total: 120, disabledReason: null, facts: CHANNEL_FACTS })
    expect(channelRow(shopFarm(6), 'p1', {})?.disabledReason).toBe('shopClosed')
  })
})
