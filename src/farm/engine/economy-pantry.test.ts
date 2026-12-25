// The rod and the machines at the counter, fish and products in the bin and their prices (specs/farm/pantry.md rules 1.1, 6.1, 6.2, 6.9 and 6.10), with
// the switches on.
import { describe, expect, it, vi } from 'vitest'
import { FISH_IDS, isRawId, MACHINE_IDS, productOf, SEED_IDS, SHOP_CROP_IDS } from './common.ts'
import { FISH, ITEM_NAMES, MAX_STACK, PRODUCTS, RARITIES, SEASONS } from './constants.ts'
import { sellPrice } from './crops.ts'
import { binValue, shopStock } from './economy.ts'
import { advance, validateIntent } from './farm.ts'
import { BIN_TILE, COUNTER_TILE, tileIndex } from './map.ts'
import { addPlayer, clockMsAt, cloneState, fillInventory, makeState, playerOf, slotsWith } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, ItemId, ItemStack, MachineId, MaterialId, ProductId, ShopItemId, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), OVERGROWTH_ON: true, FISHING_ON: true, MACHINES_ON: true }))

/** Rule 6.1, written out. */
const PRICES: Readonly<Record<MachineId, [gold: number, materials: Partial<Record<MaterialId, number>>]>> = {
  pulpPress: [1200, { wood: 30, stone: 10 }],
  sunRack: [1500, { wood: 40 }],
  paddleChurn: [1000, { wood: 30, stone: 5 }],
  emberBox: [800, { wood: 10, stone: 40 }],
}
const RAW_IDS = (Object.keys(ITEM_NAMES) as ItemId[]).filter(isRawId)
const PRODUCT_IDS = Object.keys(PRODUCTS) as ProductId[]

function shop(gold: number, bag: ItemStack[], settings: Partial<WorldSettings> = {}): FarmState {
  const state = makeState({ gold, clockMs: clockMsAt(9, 0), settings })
  addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, inventory: slotsWith({ ...bag }) })
  return state
}
const buy = (item: ShopItemId, count = 1, playerId = 'p1'): Intent => ({ type: 'buy', t: 0, playerId, item, count })
const act = (state: FarmState, ...intents: Intent[]): GameEvent[] => advance(state, intents.map((intent) => ({ ...intent, t: state.time })), state.time + 10)
const bagOf = (state: FarmState): ItemStack[] => playerOf(state, 'p1').inventory.flatMap((slot) => slot ?? [])
const stacks = (materials: Partial<Record<MaterialId, number>>, times = 1): ItemStack[] =>
  Object.entries(materials).map(([item, count]) => ({ item: item as MaterialId, count: count * times }))

/** The refusal, which must change nothing. */
function refusal(state: FarmState, intent: Intent) {
  const before = cloneState(state)
  const reason = validateIntent(state, intent)
  expect(state).toEqual(before)
  return reason
}

describe('the rod (PP-AC-9, shop part)', () => {
  it('is sold once to each player, for gold alone', () => {
    const state = shop(1200, [])
    addPlayer(state, 'p2', { tile: { x: COUNTER_TILE.x + 1, y: COUNTER_TILE.y + 1 } })
    expect(act(state, buy('withyRod'), buy('withyRod'), buy('withyRod', 1, 'p2'))).toMatchObject([
      { type: 'bought', item: 'withyRod', count: 1, cost: 400 },
      { type: 'rejected', reason: 'alreadyOwned' },
      { type: 'bought', playerId: 'p2' },
    ])
    expect([state.gold, bagOf(state)]).toEqual([400, [{ item: 'withyRod', count: 1 }]])
  })

  it('refuses two at once and a second one before it looks at the gold', () => {
    expect(refusal(shop(9999, []), buy('withyRod', 2))).toBe('alreadyOwned')
    expect(refusal(shop(0, [{ item: 'withyRod', count: 1 }]), buy('withyRod'))).toBe('alreadyOwned')
    expect(refusal(shop(399, []), buy('withyRod'))).toBe('notEnoughGold')
  })
})

describe('machines at the counter (rule 6.2)', () => {
  it('cost their gold and materials together', () => {
    for (const item of MACHINE_IDS) {
      const [gold, materials] = PRICES[item]
      const state = shop(2 * gold, stacks(materials, 2))
      expect(act(state, buy(item, 2))).toMatchObject([{ type: 'bought', item, count: 2, cost: 2 * gold }])
      expect([state.gold, bagOf(state)]).toEqual([0, [{ item, count: 2 }]])
    }
  })

  it('one gold short is notEnoughGold, one material short notEnoughItems', () => {
    for (const item of MACHINE_IDS) {
      const [gold, materials] = PRICES[item]
      expect(refusal(shop(gold - 1, []), buy(item))).toBe('notEnoughGold')
      for (const short of Object.keys(materials)) {
        const bag = stacks(materials).map((s) => (s.item === short ? { ...s, count: s.count - 1 } : s))
        expect(refusal(shop(gold, bag), buy(item))).toBe('notEnoughItems')
      }
    }
  })

  it('cost gold alone with `overgrowth` off, and leave materials in the bag', () => {
    for (const item of MACHINE_IDS) {
      const state = shop(PRICES[item][0], [{ item: 'wood', count: 99 }], { overgrowth: 'off' })
      expect(act(state, buy(item))).toMatchObject([{ type: 'bought', item }])
      expect([state.gold, bagOf(state)]).toEqual([0, [{ item: 'wood', count: 99 }, { item, count: 1 }]])
    }
  })

  it('need a free slot once the materials are out', () => {
    const state = shop(9999, [{ item: 'wood', count: 40 }, { item: 'stone', count: 99 }])
    fillInventory(state, 'p1', { item: 'dewbulbSeed', count: MAX_STACK })
    expect(refusal(state, buy('sunRack'))).toBeNull()
    expect(refusal(state, buy('emberBox'))).toBe('inventoryFull')
  })

  it('can be bought at the limit, which is checked when one is placed (rule 6.4c)', () => {
    const state = shop(1500, stacks(PRICES.sunRack[1]))
    for (let i = 0; i < 4; i++) state.machines[String(tileIndex(23 + i, 46))] = { kind: 'sunRack', load: null }
    expect(refusal(state, buy('sunRack'))).toBeNull()
  })

  it('and the rod are sold all year; the seeds of pack and wild crops never are', () => {
    const never = SEED_IDS.filter((seed) => !SHOP_CROP_IDS.some((crop) => seed === `${crop}Seed`))
    expect(never).toHaveLength(10)
    for (const season of SEASONS) {
      const state = shop(9999, [])
      state.season = season
      const stock = shopStock(state).map((offer) => offer.item)
      expect(stock.slice(-5)).toEqual(['withyRod', ...MACHINE_IDS])
      for (const seed of never) expect(refusal(state, buy(seed))).toBe('notInStock')
    }
  })
})

describe('PP-AC-13 prices (rule 6.9)', () => {
  it('a product is worth the factor of its machine at every rarity, more than its raw item', () => {
    const percent = { pulpPress: 140, sunRack: 170, paddleChurn: 160, emberBox: 200 }
    const rarityPercent = RARITIES.map((rarity) => (sellPrice('gildplum', rarity) ?? 0) / (sellPrice('gildplum') ?? 1))
    let pairs = 0
    for (const kind of MACHINE_IDS) {
      for (const raw of RAW_IDS) {
        const product = productOf(kind, raw)
        if (product === null) continue
        pairs += 1
        const common = Math.floor(((sellPrice(raw) ?? 0) * percent[kind]) / 100)
        RARITIES.forEach((rarity, i) => {
          expect(sellPrice(product, rarity)).toBe(Math.floor(common * (rarityPercent[i] ?? 0)))
          expect(sellPrice(product, rarity)).toBeGreaterThan(sellPrice(raw, rarity) ?? Infinity)
        })
      }
    }
    expect(pairs).toBe(51)
  })
})

describe('shipping (rule 6.10)', () => {
  const ship = (slot: number, count: number): Intent => ({ type: 'ship', t: 0, playerId: 'p1', slot, count })
  function atBin(bag: ItemStack[]): FarmState {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: BIN_TILE.x, y: BIN_TILE.y + 1 }, inventory: slotsWith({ ...bag }) })
    return state
  }

  it('every fish and product ships by item and rarity, at its price, and counts as earned', () => {
    for (const item of [...FISH_IDS, ...PRODUCT_IDS]) {
      const [common, rare] = [sellPrice(item) ?? 0, sellPrice(item, 'rare') ?? 0]
      expect(common).toBeGreaterThan(0)
      const state = atBin([{ item, count: 3 }, { item, count: 2, rarity: 'rare' }])
      expect(act(state, ship(0, 3), ship(1, 2))).toMatchObject([{ type: 'shipped', item, value: 3 * common }, { type: 'shipped', item, rarity: 'rare', value: 2 * rare }])
      expect(state.bin).toEqual([{ item, count: 3 }, { item, count: 2, rarity: 'rare' }])
      expect([binValue(state), playerOf(state, 'p1').today.earned]).toEqual([3 * common + 2 * rare, 3 * common + 2 * rare])
    }
    expect(FISH_IDS.map((id) => sellPrice(id))).toEqual(FISH_IDS.map((id) => FISH[id].sellPrice))
  })

  it('the rod and machines do not ship', () => {
    for (const item of ['withyRod', ...MACHINE_IDS] as const) expect(refusal(atBin([{ item, count: 1 }]), ship(0, 1))).toBe('cannotShip')
  })
})
