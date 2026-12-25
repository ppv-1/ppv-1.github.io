// almanac.md rule 15 across the engine: the night roll, harvest, stacks, prices, orders, saves, and a random farm that
// loses and invents nothing.
import { describe, expect, it } from 'vitest'
import { CROP_IDS, isToolId, seedOf, sortedKeys } from './common.ts'
import { CROPS, MAP_W, MAX_STACK, RARITIES, RARITY_PER_MILLE, RARITY_PRICE_PERCENT, TICK_MS } from './constants.ts'
import { bestRipe, growCrop, growsIn, sellPrice } from './crops.ts'
import { endDay } from './day-end.ts'
import { binValue } from './economy.ts'
import { advance } from './farm.ts'
import { addItems, canAdd, emptyInventory, moveStack } from './inventory.ts'
import { BIN_TILE, BOARD_TILE, tileIndex } from './map.ts'
import { currentBoard, deliverStacks } from './orders.ts'
import { rarityOf, rollRarity, withRarity } from './rarity.ts'
import { nextInt } from './rng.ts'
import { fromSave, toSave } from './save.ts'
import { addPlayer, centreOf, eventsOfType, fillInventory, makeState, playerOf, setCrop, setPlot, setSlot, slotsWith } from './test-helpers.ts'
import type { CropId, CropState, FarmState, GameEvent, Intent, ItemId, ItemStack, OrderIndex, ProduceId, Rarity, TileXY } from './types.ts'

const HOME: TileXY = { x: 10, y: 10 }
const BAG = 3

/** Tiles of the vector table of clearing.md rule 1.9 (seed 1, the night of day 3), by what they roll on `normal`. */
const RARE = tileIndex(2, 7)
const LEGENDARY = tileIndex(8, 7)
/** Common on `normal`, rare on `lucky`. */
const COMMON = tileIndex(9, 7)

function night(state: FarmState): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, true, events)
  return events
}

function run(state: FarmState, intent: Intent): GameEvent[] {
  return advance(state, [{ ...intent, t: state.time }], state.time + TICK_MS)
}

function harvest(tx: number, ty: number, playerId = 'p1'): Intent {
  return { type: 'harvest', t: 0, playerId, tx, ty }
}

function cropAt(state: FarmState, tile: number): CropState | null {
  return state.plots[String(tile)]?.crop ?? null
}

/** A watered crop on a tile given by its index. */
function plant(state: FarmState, tile: number, crop: Pick<CropState, 'kind'> & Partial<CropState>): void {
  setCrop(state, tile % MAP_W, Math.floor(tile / MAP_W), crop, true)
}

function expectSaves(state: FarmState): void {
  const save = toSave(state)
  const loaded = fromSave(JSON.parse(JSON.stringify(save)))
  expect(loaded).not.toBeNull()
  if (loaded !== null) expect(toSave(loaded)).toEqual(save)
}

describe('the night roll (rules 15.2 to 15.4, 15.9)', () => {
  it('AL-AC-40 a crop rolls with the ending day and its tile; normal, lucky and off give the vectors of clearing.md rule 1.9', () => {
    const ripened = (rarity: 'off' | 'normal' | 'lucky'): string[] => {
      const state = makeState({ day: 3, settings: { rarity } })
      for (const tile of [RARE, LEGENDARY, COMMON]) plant(state, tile, { kind: 'dewbulb', days: 2 })
      night(state)
      return [RARE, LEGENDARY, COMMON].map((tile) => rarityOf(cropAt(state, tile) ?? {}))
    }
    expect(ripened('normal')).toEqual(['rare', 'legendary', 'common'])
    expect(ripened('lucky').at(-1)).toBe('rare')
    expect(ripened('off')).toEqual(['common', 'common', 'common'])
  })

  it('AL-AC-40 a growing or dry crop does not roll, and a ripe one keeps its rarity on later nights', () => {
    const state = makeState({ day: 3 })
    plant(state, RARE, { kind: 'dewbulb', days: 1 })
    setCrop(state, 8, 7, { kind: 'dewbulb', days: 2 }) // LEGENDARY, but dry
    plant(state, COMMON, { kind: 'dewbulb', days: 3, rarity: 'epic' })
    plant(state, COMMON + 1, { kind: 'dewbulb', days: 3 })
    night(state)
    expect(cropAt(state, RARE)).toEqual({ kind: 'dewbulb', days: 2, withered: false })
    expect(cropAt(state, LEGENDARY)).toEqual({ kind: 'dewbulb', days: 2, withered: false })
    for (let i = 0; i < 3; i++) {
      for (const tile of [COMMON, COMMON + 1]) plant(state, tile, cropAt(state, tile) as CropState)
      night(state)
    }
    expect(cropAt(state, COMMON)).toEqual({ kind: 'dewbulb', days: 3, withered: false, rarity: 'epic' })
    expect(cropAt(state, COMMON + 1)).toEqual({ kind: 'dewbulb', days: 3, withered: false })
  })

  it('AL-AC-40 growing 2 days at once rolls once, when ripe, and never passes ripe', () => {
    const state = makeState({ day: 3 })
    for (const [from, to, rarity] of [[0, 2, 'common'], [1, 3, 'rare'], [2, 3, 'rare']] as const) {
      const crop: CropState = { kind: 'dewbulb', days: from, withered: false }
      growCrop(state, RARE, crop, 2)
      expect([crop.days, rarityOf(crop)]).toEqual([to, rarity])
    }
    const ripe: CropState = { kind: 'dewbulb', days: 3, withered: false, rarity: 'mythic' }
    growCrop(state, RARE, ripe, 2)
    expect(ripe.rarity).toBe('mythic')
  })

  it('AL-AC-40 a regrowing crop is common after its harvest and rolls again', () => {
    const state = makeState({ day: 3 })
    addPlayer(state, 'p1', { tile: { x: 2, y: 8 } })
    plant(state, RARE, { kind: 'sunpod', days: 4, rarity: 'epic' })
    const events = run(state, harvest(2, 7))
    expect(eventsOfType(events, 'harvested')[0]).toMatchObject({ count: 2, rarity: 'epic', regrows: true })
    expect(cropAt(state, RARE)).toEqual({ kind: 'sunpod', days: 2, withered: false })
    expectSaves(state)
    plant(state, RARE, { kind: 'sunpod', days: 3 })
    night(state)
    expect(cropAt(state, RARE)).toEqual({ kind: 'sunpod', days: 4, withered: false, rarity: 'rare' })
  })

  it('a crop that withers loses its rarity, also one that ripened that night, and the save loads', () => {
    const state = makeState({ day: 7 })
    const tile = Array.from({ length: 20 }, (_, i) => 10 * MAP_W + 5 + i).find((i) => rollRarity(1, 6, i, 1) !== 'common') ?? -1
    plant(state, tile, { kind: 'dewbulb', days: 2 })
    plant(state, RARE, { kind: 'dewbulb', days: 3, rarity: 'mythic' })
    plant(state, COMMON, { kind: 'sunpod', days: 4, rarity: 'legendary' })
    night(state)
    for (const i of [tile, RARE]) expect(cropAt(state, i)).toEqual({ kind: 'dewbulb', days: 3, withered: true })
    expect(cropAt(state, COMMON)?.rarity).toBe('legendary')
    expectSaves(state)
  })

  it('never draws from state.rng', () => {
    const state = makeState({ day: 3 })
    plant(state, RARE, { kind: 'dewbulb', days: 2 })
    night(state)
    expect(state.rng).toBe(1)
  })

  it('rule 15.12 bestRipe is the rarest ripe crop, then the dearest, then the lowest tile; null when all are common', () => {
    const state = makeState()
    const row = (x: number): number => tileIndex(x, 7)
    plant(state, row(5), { kind: 'dewbulb', days: 3 })
    expect(bestRipe(state)).toBeNull()
    plant(state, row(10), { kind: 'dewbulb', days: 3, rarity: 'epic' })
    plant(state, row(11), { kind: 'duskgourd', days: 6, rarity: 'epic' })
    plant(state, row(12), { kind: 'duskgourd', days: 6, rarity: 'epic' })
    plant(state, row(6), { kind: 'gildplum', days: 8, rarity: 'rare' })
    expect(bestRipe(state)).toEqual({ tile: row(11), crop: 'duskgourd', rarity: 'epic' })
  })
})

describe('harvest (rules 15.1, 15.5, 15.6)', () => {
  /** p1 beside one ripe mythic dewbulb. Seed 1 draws 62 (no bonus), then 0 (bonus). */
  function mythicFarm(): FarmState {
    const state = makeState()
    addPlayer(state, 'p1', { tile: HOME })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3, rarity: 'mythic' })
    return state
  }

  it('AL-AC-41 a mythic dewbulb gives 3 items, or 4 with the bonus, with one draw each; 3 sell for 1,050', () => {
    const state = mythicFarm()
    expect(run(state, harvest(11, 10))[0]).toEqual(
      { type: 'harvested', t: 0, playerId: 'p1', tx: 11, ty: 10, crop: 'dewbulb', count: 3, rarity: 'mythic', bonus: false, regrows: false, seedBack: false },
    )
    expect(playerOf(state, 'p1').inventory[BAG]).toEqual({ item: 'dewbulb', count: 3, rarity: 'mythic' })
    expect(3 * (sellPrice('dewbulb', 'mythic') ?? 0)).toBe(1050)
    expect(state.orders.progress[3]).toBe(3)
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3, rarity: 'mythic' })
    expect(run(state, harvest(11, 10))[0]).toMatchObject({ count: 4, bonus: true })
    const draws = { rng: 1 }
    expect([nextInt(draws, 100), nextInt(draws, 100)].map((r) => r < 10)).toEqual([false, true])
    expect(state.rng).toBe(draws.rng)
  })

  it('AL-AC-41 with room for 2 it is inventoryFull, draws nothing and stays', () => {
    const state = mythicFarm()
    fillInventory(state, 'p1', { item: 'dewbulb', count: 1 }) // room in common stacks does not help
    setSlot(state, 'p1', BAG, { item: 'dewbulb', count: MAX_STACK - 2, rarity: 'mythic' })
    expect(eventsOfType(run(state, harvest(11, 10)), 'rejected')[0]?.reason).toBe('inventoryFull')
    expect(state.rng).toBe(1)
    expect(cropAt(state, tileIndex(11, 10))?.rarity).toBe('mythic')
    setSlot(state, 'p1', BAG, { item: 'dewbulb', count: MAX_STACK - 3, rarity: 'mythic' })
    expect(eventsOfType(run(state, harvest(11, 10)), 'harvested')[0]?.count).toBe(3)
  })

  it('a full bag refuses a rare crop although a common stack of it has room', () => {
    const state = mythicFarm()
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3, rarity: 'rare' })
    fillInventory(state, 'p1', { item: 'dewbulb', count: 1 })
    expect(eventsOfType(run(state, harvest(11, 10)), 'rejected')[0]?.reason).toBe('inventoryFull')
  })
})

describe('stacks (rule 15.7)', () => {
  it('AL-AC-42 adding tops up only the stack of the same rarity', () => {
    const bag = slotsWith({ 0: { item: 'dewbulb', count: 5 }, 1: { item: 'dewbulb', count: 98, rarity: 'rare' } })
    expect(addItems(bag, 'dewbulb', 2, 'rare')).toBe(true)
    expect(bag.slice(0, 3)).toEqual([
      { item: 'dewbulb', count: 5 },
      { item: 'dewbulb', count: 99, rarity: 'rare' },
      { item: 'dewbulb', count: 1, rarity: 'rare' },
    ])
    expect(addItems(bag, 'dewbulb', 1)).toBe(true)
    expect(bag[0]).toEqual({ item: 'dewbulb', count: 6 })
    const full = emptyInventory().map((): ItemStack => ({ item: 'dewbulb', count: 1 }))
    expect([canAdd(full, 'dewbulb', 1), canAdd(full, 'dewbulb', 1, 'epic')]).toEqual([true, false])
  })

  it('AL-AC-42 moving merges the same rarity and swaps different ones', () => {
    const bag = slotsWith({
      0: { item: 'dewbulb', count: 5 },
      1: { item: 'dewbulb', count: 2, rarity: 'rare' },
      2: { item: 'dewbulb', count: 98, rarity: 'rare' },
    })
    moveStack(bag, 0, 1)
    expect(bag.slice(0, 2)).toEqual([{ item: 'dewbulb', count: 2, rarity: 'rare' }, { item: 'dewbulb', count: 5 }])
    moveStack(bag, 0, 2)
    expect([bag[0], bag[2]]).toEqual([{ item: 'dewbulb', count: 1, rarity: 'rare' }, { item: 'dewbulb', count: 99, rarity: 'rare' }])
  })
})

describe('prices and the bin (rules 15.1, 15.7)', () => {
  it('the price rounds down per item and is an integer for every crop and rarity', () => {
    expect(RARITIES.map((r) => sellPrice('dewbulb', r))).toEqual([50, 75, 100, 175, 350])
    expect(sellPrice('zestroot', 'rare')).toBe(67) // 67.5
    expect(sellPrice('snowknot', 'legendary')).toBe(122) // 122.5
    expect(sellPrice('dewbulbSeed', 'rare')).toBeNull()
    for (const crop of CROP_IDS) for (const r of RARITIES) expect(Number.isInteger(sellPrice(crop, r))).toBe(true)
  })

  it('AL-AC-42 the bin keeps one entry per item and rarity, and the night pays each at its price', () => {
    const state = makeState({ settings: { orders: 'off' } })
    addPlayer(state, 'p1', { tile: { x: BIN_TILE.x, y: BIN_TILE.y + 1 } })
    const events: GameEvent[] = []
    for (const rarity of ['common', 'epic', 'epic', 'rare', 'common'] as const) {
      setSlot(state, 'p1', BAG, withRarity<ItemStack>({ item: 'dewbulb', count: 2 }, rarity))
      events.push(...run(state, { type: 'ship', t: 0, playerId: 'p1', slot: BAG, count: 2 }))
    }
    const shipped = eventsOfType(events, 'shipped')
    expect(shipped.map((e) => [e.rarity, e.value])).toEqual([[undefined, 100], ['epic', 200], ['epic', 200], ['rare', 150], [undefined, 100]])
    expect(shipped.map((e) => 'rarity' in e)).toEqual([false, true, true, true, false])
    expect(state.bin).toEqual([
      { item: 'dewbulb', count: 4 },
      { item: 'dewbulb', count: 4, rarity: 'epic' },
      { item: 'dewbulb', count: 2, rarity: 'rare' },
    ])
    expect(binValue(state)).toBe(750)
    const ended = eventsOfType(night(state), 'dayEnded')[0]
    expect(ended?.breakdown).toEqual([
      { item: 'dewbulb', count: 4, gold: 200 },
      { item: 'dewbulb', count: 4, rarity: 'epic', gold: 400 },
      { item: 'dewbulb', count: 2, rarity: 'rare', gold: 150 },
    ])
    expect([ended?.earnings, state.gold]).toEqual([750, 150 + 750])
  })
})

describe('orders (rule 15.8)', () => {
  /** Seed 1, spring: order 1 is 7 dewbulb for 525 gold. */
  function atBoard(day = 1): FarmState {
    const state = makeState({ day })
    addPlayer(state, 'p1', { tile: { x: BOARD_TILE.x, y: BOARD_TILE.y + 1 } })
    return state
  }
  const deliver = (slot: number, count: number): Intent => ({ type: 'deliver', t: 0, playerId: 'p1', order: 1, slot, count })

  it('AL-AC-42 one epic dewbulb counts as one and pays 50 gold at once', () => {
    const state = atBoard()
    setSlot(state, 'p1', BAG, { item: 'dewbulb', count: 3, rarity: 'epic' })
    expect(run(state, deliver(BAG, 1))).toEqual([
      { type: 'delivered', t: 0, playerId: 'p1', order: 1, item: 'dewbulb', count: 1, rarity: 'epic', value: 100 },
    ])
    expect([state.orders.progress[1], state.gold]).toEqual([1, 150 + 50])
  })

  it('pays the difference only for what the order takes, then the common reward', () => {
    const state = atBoard()
    state.orders.progress[1] = 5
    setSlot(state, 'p1', BAG, { item: 'dewbulb', count: 9, rarity: 'mythic' })
    const events = run(state, deliver(BAG, 9))
    expect(eventsOfType(events, 'delivered')[0]).toMatchObject({ count: 2, value: 700 })
    expect(eventsOfType(events, 'orderDone')[0]?.reward).toBe(525)
    expect(state.gold).toBe(150 + 2 * 300 + 525)
    expect(playerOf(state, 'p1').inventory[BAG]).toEqual({ item: 'dewbulb', count: 7, rarity: 'mythic' })
  })

  it('the season end pays back common prices', () => {
    const state = atBoard(7)
    setSlot(state, 'p1', BAG, { item: 'dewbulb', count: 2, rarity: 'legendary' })
    run(state, deliver(BAG, 2))
    expect(state.gold).toBe(150 + 2 * 125)
    expect(eventsOfType(night(state), 'dayEnded')[0]?.paidBack).toBe(100)
    expect(state.gold).toBe(150 + 2 * 175)
  })

  it('deliverStacks takes the lowest rarity first, then the slot order, and only what is left', () => {
    const state = atBoard()
    const stacks: ItemStack[] = [
      { item: 'dewbulb', count: 2, rarity: 'mythic' },
      { item: 'dewbulb', count: 2, rarity: 'epic' },
      { item: 'dewbulb', count: 3 },
      { item: 'sunpod', count: 9 },
      { item: 'dewbulb', count: 3 },
    ]
    stacks.forEach((stack, i) => setSlot(state, 'p1', BAG + i, stack))
    expect(deliverStacks(state, 'p1', 1)).toEqual([
      { slot: 5, count: 3, rarity: 'common' },
      { slot: 7, count: 3, rarity: 'common' },
      { slot: 4, count: 1, rarity: 'epic' },
    ])
    expect(deliverStacks(state, 'p1', 3)).toEqual([])
    expect(deliverStacks(state, 'ghost', 1)).toEqual([])
    state.orders.progress[1] = 7
    expect(deliverStacks(state, 'p1', 1)).toEqual([])
  })
})

describe('a random farm (rules 15.1 to 15.9)', () => {
  /** Prices worked out here, not with sellPrice. */
  const priceOf = (crop: ProduceId, rarity: Rarity): number => Math.trunc((CROPS[crop as CropId].sellPrice * RARITY_PRICE_PERCENT[rarity]) / 100)
  const keyOf = (thing: { item: string; rarity?: Rarity }): string => `${thing.item} ${rarityOf(thing)}`

  const FREE_FROM = 21
  const TOOLS: readonly ItemId[] = ['tanglehook', 'rubblemaul']

  /** Plays `steps` random steps and checks the farm against a ledger kept from the events alone. */
  function play(seed: number, steps: number, seen: Set<string>): void {
    const state = makeState({ seed, settings: { rarity: 'lucky' } })
    const ids = ['p1', 'p2']
    const free = 24 - FREE_FROM
    // Tools fill most of each bag, so it is often full. Both clearing tools are there, so no night adds one (clearing.md rule 4.3).
    for (const id of ids) addPlayer(state, id, { inventory: Array.from({ length: 24 }, (_, i) => (i < FREE_FROM ? { item: TOOLS[i] ?? 'hoe', count: 1 } : null)) })
    const dice = { rng: seed * 7919 }
    const roll = (n: number): number => nextInt(dice, n)

    let gold = state.gold
    let draws = 0
    const goods = new Map<string, number>()
    const add = (key: string, n: number): void => void goods.set(key, (goods.get(key) ?? 0) + n)
    let bin = 0
    let delivered = [0, 0, 0]
    const standAt = (id: string, tile: TileXY): void => void Object.assign(playerOf(state, id), centreOf(tile))

    for (let step = 0; step < steps; step++) {
      const id = ids[roll(ids.length)] as string
      const field: TileXY = { x: 9 + roll(3), y: 9 + roll(3) }
      const tile = field.y * MAP_W + field.x
      const slot = FREE_FROM + roll(free)
      const stack = playerOf(state, id).inventory[slot] ?? null
      const count = 1 + roll(stack?.count ?? 1)
      const ripeBefore = cropAt(state, tile)
      let events: GameEvent[] = []
      switch (roll(6)) {
        case 0: {
          const kinds = CROP_IDS.filter((c) => growsIn(c, state.season))
          const kind = kinds[roll(kinds.length)] as CropId
          const crop = cropAt(state, tile)
          if (crop === null || crop.withered) setCrop(state, field.x, field.y, { kind, days: CROPS[kind].growthDays - 1 - roll(2) })
          break
        }
        case 1:
          standAt(id, HOME)
          playerOf(state, id).energy = 100
          events = run(state, harvest(field.x, field.y, id))
          break
        case 2:
          events = run(state, { type: 'moveItem', t: 0, playerId: id, from: slot, to: FREE_FROM + roll(free) })
          break
        case 3:
          standAt(id, { x: BIN_TILE.x, y: BIN_TILE.y + 1 })
          events = run(state, { type: 'ship', t: 0, playerId: id, slot, count })
          break
        case 4:
          standAt(id, { x: BOARD_TILE.x, y: BOARD_TILE.y + 1 })
          events = run(state, { type: 'deliver', t: 0, playerId: id, order: roll(3) as OrderIndex, slot, count })
          break
        default: {
          for (const key of sortedKeys(state.plots)) if (roll(4) > 0) setPlot(state, Number(key) % MAP_W, Math.floor(Number(key) / MAP_W), { watered: true, crop: cropAt(state, Number(key)) })
          const board = currentBoard(state)
          const before = new Map(sortedKeys(state.plots).map((key) => [key, cropAt(state, Number(key))?.rarity]))
          const ripe = new Set([...before.keys()].filter((key) => (cropAt(state, Number(key))?.days ?? -1) === CROPS[cropAt(state, Number(key))?.kind ?? 'dewbulb'].growthDays))
          events = night(state)
          const ended = eventsOfType(events, 'dayEnded')[0]
          expect(ended?.earnings).toBe(bin)
          let owed = 0
          if (eventsOfType(events, 'seasonChanged').length > 0) {
            board.forEach((order, i) => {
              const n = delivered[i] ?? 0
              if (order.kind === 'deliver' && n < order.amount) owed += n * priceOf(order.crop, 'common')
            })
            delivered = [0, 0, 0]
          }
          expect(ended?.paidBack).toBe(owed)
          gold += bin + owed
          bin = 0
          for (const key of ripe) {
            const crop = cropAt(state, Number(key))
            expect(crop?.rarity).toBe(crop?.withered === true ? undefined : before.get(key))
          }
        }
      }
      for (const e of events) {
        seen.add(e.type === 'rejected' ? e.reason : e.type)
        if (e.type === 'harvested') {
          draws++
          seen.add(rarityOf(e))
          expect(rarityOf(e)).toBe(rarityOf(ripeBefore ?? {}))
          add(keyOf({ ...e, item: e.crop }), e.count)
          if (e.seedBack) add(keyOf({ item: seedOf(e.crop) }), 1) // a wild crop often gives its seed back (clearing.md rule 16.7)
        } else if (e.type === 'shipped') {
          add(keyOf(e), -e.count)
          bin += e.count * priceOf(e.item, rarityOf(e))
        } else if (e.type === 'delivered') {
          add(keyOf(e), -e.count)
          delivered[e.order] = (delivered[e.order] ?? 0) + e.count
          gold += e.count * (priceOf(e.item, rarityOf(e)) - priceOf(e.item, 'common'))
        } else if (e.type === 'orderDone') gold += e.reward
      }

      const held = new Map<string, number>()
      for (const id2 of ids) {
        for (const s of playerOf(state, id2).inventory) if (s !== null && !isToolId(s.item)) held.set(keyOf(s), (held.get(keyOf(s)) ?? 0) + s.count)
      }
      expect(Object.fromEntries(held)).toEqual(Object.fromEntries([...goods].filter(([, n]) => n !== 0)))
      expect(binValue(state)).toBe(bin)
      expect(state.gold).toBe(gold)
      expectSaves(state)
    }
    // One draw per harvest, and no other.
    const bonus = { rng: seed }
    for (let i = 0; i < draws; i++) nextInt(bonus, 100)
    expect(state.rng).toBe(bonus.rng)
  }

  it('goods and gold add up after every step, and every state survives the save round trip', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 8; seed++) play(seed, 250, seen)
    const wanted = ['harvested', 'shipped', 'delivered', 'orderDone', 'seasonChanged', 'withered', 'inventoryFull', 'common', 'rare', 'epic', 'legendary']
    for (const name of wanted) expect([...seen]).toContain(name)
  }, 20000) // about 2 s alone, but more than the default 5 s on a busy computer

  it('rule 15.10 a harvest is worth about 1.35 times a common one', () => {
    const worth = RARITIES.reduce((sum, r) => sum + RARITY_PER_MILLE[r] * { common: 100, rare: 150, epic: 400, legendary: 700, mythic: 2100 }[r], 0)
    expect(Math.round(worth / 1000)).toBe(135)
  })
})
