// The collection log (specs/farm/ledger.md rule 3), booked through the engine with LOG_ON on. Owner: LG2.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MATERIAL_IDS } from './common.ts'
import { CROPS, FISH, ITEM_NAMES, LOG_CATEGORIES, MACHINES, MAX_LOG_COUNT, MS_PER_DAY, PRODUCTS, RARITIES, SPECIES, TICK_MS, TREES } from './constants.ts'
import { sellPrice } from './crops.ts'
import { advance, createFarm } from './farm.ts'
import { starterRecord } from './inventory.ts'
import { logItems, logProgress } from './log.ts'
import { BIN_TILE, BOARD_TILE } from './map.ts'
import { currentBoard } from './orders.ts'
import { withRarity } from './rarity.ts'
import { replay } from './replay.ts'
import { addPlayer, eventsOfType, makeState, playerOf, setSlot, slotsWith } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, ItemId, ItemStack, LogCategoryId, OrderIndex, ProduceId, TileXY } from './types.ts'

const switches = vi.hoisted(() => ({ log: true }))
vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  get LOG_ON() {
    return switches.log
  },
}))
beforeEach(() => {
  switches.log = true
})

const SLOT = 0
const ITEMS = Object.keys(ITEM_NAMES) as ItemId[]
const PRODUCTS_IN_ALL = [CROPS, SPECIES, TREES, FISH, PRODUCTS].reduce((sum, table) => sum + Object.keys(table).length, 0)

const below = ({ x, y }: TileXY): TileXY => ({ x, y: y + 1 })

function farmAt(tile: TileXY, settings: Parameters<typeof makeState>[0] = {}): FarmState {
  const state = makeState(settings)
  addPlayer(state, 'p1', { tile: below(tile), inventory: slotsWith({}) })
  return state
}

function ship(state: FarmState, stack: ItemStack): GameEvent[] {
  setSlot(state, 'p1', SLOT, stack)
  return advance(state, [{ type: 'ship', t: state.time, playerId: 'p1', slot: SLOT, count: stack.count }], state.time + TICK_MS)
}

/** Ends the day by force; the player is put back at the bin afterwards. */
function night(state: FarmState): void {
  state.clockMs = MS_PER_DAY - TICK_MS
  const { x, y } = playerOf(state, 'p1')
  expect(eventsOfType(advance(state, [], state.time + TICK_MS), 'dayEnded')).toHaveLength(1)
  Object.assign(playerOf(state, 'p1'), { x, y })
}

/** A farm by the board with an open delivery, and that order. */
function farmWithOrder() {
  const state = farmAt(BOARD_TILE)
  const index = currentBoard(state).findIndex((order) => order.kind === 'deliver') as OrderIndex
  const order = currentBoard(state)[index]
  if (order?.kind !== 'deliver') throw new Error('test fixture: no delivery on the board')
  const deliver = (stack: ItemStack): GameEvent[] => {
    setSlot(state, 'p1', SLOT, stack)
    return advance(state, [{ type: 'deliver', t: state.time, playerId: 'p1', order: index, slot: SLOT, count: stack.count }], state.time + TICK_MS)
  }
  return { state, order, deliver }
}

describe('the categories (rule 3.2)', () => {
  it('LG-AC-11 every item with a sell price is in exactly one category, and no other item is in any', () => {
    const listed = LOG_CATEGORIES.flatMap(({ id }) => logItems(id))
    expect(new Set(listed).size).toBe(listed.length)
    expect([...listed].sort()).toEqual(ITEMS.filter((item) => sellPrice(item) !== null).sort())
    expect(listed).toHaveLength(PRODUCTS_IN_ALL)
  })

  it('has the numbers of rule 3.3 with the tables of today', () => {
    expect(LOG_CATEGORIES.map(({ id }) => logItems(id).length)).toEqual([16, 3, 3, 10, 51])
    expect(logProgress(makeState())).toEqual({ found: 0, products: 83, entries: 0, maxEntries: 415 })
  })

  it('pantry goes machine by machine', () => {
    const machines = logItems('pantry').map((item) => PRODUCTS[item as keyof typeof PRODUCTS].machine)
    expect([...new Set(machines)]).toEqual(Object.keys(MACHINES))
    expect(machines).toEqual(Object.keys(MACHINES).flatMap((machine) => machines.filter((m) => m === machine)))
  })
})

describe('shipping (rules 3.1a and 3.3)', () => {
  it('LG-AC-12 makes entries at the day end and none before; a later night adds to them', () => {
    const state = farmAt(BIN_TILE)
    ship(state, { item: 'dewbulb', count: 3, rarity: 'rare' })
    ship(state, { item: 'dewbulb', count: 2 })
    expect(state.log).toEqual([])
    night(state)
    const first = [{ item: 'dewbulb', count: 3, rarity: 'rare' }, { item: 'dewbulb', count: 2 }]
    expect(state.log).toStrictEqual(first) // no `rarity` key for common
    ship(state, { item: 'sunpod', count: 1 })
    ship(state, { item: 'dewbulb', count: 4, rarity: 'rare' })
    night(state)
    expect(state.log).toStrictEqual([{ ...first[0], count: 7 }, first[1], { item: 'sunpod', count: 1 }])
  })

  it('bags, chests and the night itself add nothing', () => {
    const state = farmAt(BIN_TILE)
    setSlot(state, 'p1', SLOT, { item: 'dewbulb', count: 5 })
    state.chests['5000'] = slotsWith({ 0: { item: 'sunpod', count: 5 } })
    night(state)
    expect(state.log).toEqual([])
  })

  it.each(LOG_CATEGORIES.map(({ id }) => id))('fills %s with every product at every rarity, and only that category', (id: LogCategoryId) => {
    const state = farmAt(BIN_TILE)
    const stacks = logItems(id).flatMap((item) => RARITIES.map((rarity) => withRarity({ item, count: 1 }, rarity)))
    for (const stack of stacks) expect(eventsOfType(ship(state, stack), 'shipped')).toHaveLength(1)
    night(state)
    expect(state.log).toStrictEqual(stacks)
    const products = logItems(id).length
    const full = { found: products, products, entries: stacks.length, maxEntries: stacks.length }
    expect(logProgress(state, id)).toEqual(full)
    expect(logProgress(state)).toEqual({ ...full, products: PRODUCTS_IN_ALL, maxEntries: PRODUCTS_IN_ALL * RARITIES.length })
    for (const other of LOG_CATEGORIES) if (other.id !== id) expect(logProgress(state, other.id)).toMatchObject({ found: 0, entries: 0 })
  })

  it('materials never appear: the bin refuses them', () => {
    const state = farmAt(BIN_TILE)
    for (const item of MATERIAL_IDS) expect(eventsOfType(ship(state, { item, count: 1 }), 'rejected')).toMatchObject([{ reason: 'cannotShip' }])
    night(state)
    expect(state.log).toEqual([])
  })

  it('a count stops at MAX_LOG_COUNT', () => {
    const state = farmAt(BIN_TILE)
    state.log = [{ item: 'dewbulb', count: MAX_LOG_COUNT - 1 }]
    ship(state, { item: 'dewbulb', count: 5 })
    night(state)
    expect(state.log).toEqual([{ item: 'dewbulb', count: MAX_LOG_COUNT }])
  })
})

describe('delivering (rule 3.1b)', () => {
  it('LG-AC-12 books what the order took at once, and the night does not book it again', () => {
    const { state, order, deliver } = farmWithOrder()
    deliver({ item: order.crop, count: 2, rarity: 'epic' })
    expect(state.log).toStrictEqual([{ item: order.crop, count: 2, rarity: 'epic' }])
    deliver({ item: order.crop, count: order.amount })
    const both = [{ item: order.crop, count: 2, rarity: 'epic' }, { item: order.crop, count: order.amount - 2 }]
    expect(state.log).toStrictEqual(both)
    night(state)
    expect(state.log).toStrictEqual(both)
  })

  it('a refused delivery books nothing', () => {
    const { state, deliver } = farmWithOrder()
    expect(eventsOfType(deliver({ item: 'wood', count: 1 }), 'rejected')).toHaveLength(1)
    expect(state.log).toEqual([])
  })
})

describe('completion (rule 3.5)', () => {
  const log: ItemStack[] = [
    { item: 'dewbulb', count: 9 },
    { item: 'dewbulb', count: 1, rarity: 'mythic' },
    { item: 'siltwink', count: 1, rarity: 'rare' },
  ]

  it('LG-AC-13 counts a product once and its entries by rarity, per category and for all', () => {
    const state = Object.assign(makeState(), { log })
    expect(logProgress(state, 'crops')).toEqual({ found: 1, products: 16, entries: 2, maxEntries: 80 })
    expect(logProgress(state, 'fish')).toEqual({ found: 1, products: 10, entries: 1, maxEntries: 50 })
    expect(logProgress(state, 'orchard')).toEqual({ found: 0, products: 3, entries: 0, maxEntries: 15 })
    expect(logProgress(state)).toEqual({ found: 2, products: 83, entries: 3, maxEntries: 415 })
  })

  it('LG-AC-13 a farm with rarity off has one entry for each product', () => {
    const state = Object.assign(makeState({ settings: { rarity: 'off' } }), { log: log.slice(0, 1) })
    expect(logProgress(state, 'crops')).toEqual({ found: 1, products: 16, entries: 1, maxEntries: 16 })
    expect(logProgress(state)).toEqual({ found: 1, products: 83, entries: 1, maxEntries: 83 })
  })
})

describe('replay and the switch', () => {
  const SEED = 3
  const MS_PER_TILE = 250
  const SPAWN_X = 4

  /** Ana walks along row 5 from her spawn to the board, delivers, walks on to the bin, ships two stacks and stays up until the day ends by force. */
  function session(): { log: Intent[]; until: number; crop: ProduceId } {
    const board = currentBoard(createFarm(SEED))
    const order = board.findIndex(({ kind }) => kind === 'deliver') as OrderIndex
    const wanted = board[order]
    if (wanted?.kind !== 'deliver') throw new Error('test fixture: no delivery on the board')
    const record = { ...starterRecord('ana', 'Ana', 100), inventory: slotsWith({ 0: { item: wanted.crop, count: 1 }, 1: { item: 'siltwink', count: 2, rarity: 'rare' }, 2: { item: wanted.crop, count: 3 } }) }
    const log: Intent[] = [{ type: 'join', t: 0, playerId: 'ana', name: 'Ana', record }]
    let t = 10
    const walk = (tiles: number): void => {
      for (const dt of [0, 10]) log.push({ type: 'move', t: t + dt, playerId: 'ana', dx: 1, dy: 0, run: false })
      log.push({ type: 'move', t: t + tiles * MS_PER_TILE - 60, playerId: 'ana', dx: 0, dy: 0, run: false })
      t += (tiles + 1) * MS_PER_TILE
    }
    walk(BOARD_TILE.x - SPAWN_X)
    log.push({ type: 'deliver', t, playerId: 'ana', order, slot: 0, count: 1 })
    walk(BIN_TILE.x - BOARD_TILE.x)
    for (const slot of [1, 2]) log.push({ type: 'ship', t, playerId: 'ana', slot, count: 2 })
    return { log, until: MS_PER_DAY, crop: wanted.crop }
  }

  it('a replay gives the same log, in one call or in chunks', () => {
    const { log, until, crop } = session()
    const { state } = replay(SEED, log, until)
    expect(state.log).toStrictEqual([{ item: crop, count: 3 }, { item: 'siltwink', count: 2, rarity: 'rare' }])
    expect(replay(SEED, log, until).state).toEqual(state)

    const chunked = createFarm(SEED)
    const CHUNK = 370
    for (let from = 0; from < until; from += CHUNK) {
      const to = Math.min(until, from + CHUNK)
      advance(chunked, log.filter((intent) => intent.t >= from && intent.t < to), to)
    }
    expect(chunked).toEqual(state)
  })

  it('with LOG_ON off nothing is booked, and nothing else differs', () => {
    const { log, until } = session()
    const on = replay(SEED, log, until)
    switches.log = false
    const off = replay(SEED, log, until)
    expect(off.state.log).toEqual([])
    expect(off).toEqual({ ...on, state: { ...on.state, log: [] } })
  })
})

describe('a crop added later (LG-AC-38, the engine part)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('is on the Crops page and is counted, with no other change', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', async (original) => {
      const real = await original<{ CROPS: typeof CROPS }>()
      return { ...real, LOG_ON: true, CROPS: { ...real.CROPS, laterling: { ...real.CROPS.dewbulb, id: 'laterling', name: 'Laterling', seedPrice: null } } }
    })
    const later = await import('./log.ts')
    const engine = await import('./farm.ts')
    const item = 'laterling' as ProduceId
    expect(later.logItems('crops').at(-1)).toBe(item)
    const state = farmAt(BIN_TILE)
    setSlot(state, 'p1', SLOT, { item, count: 2 })
    engine.advance(state, [{ type: 'ship', t: 0, playerId: 'p1', slot: SLOT, count: 2 }], TICK_MS)
    state.clockMs = MS_PER_DAY - TICK_MS
    engine.advance(state, [], state.time + TICK_MS)
    expect(state.log).toEqual([{ item, count: 2 }])
    expect(later.logProgress(state, 'crops')).toMatchObject({ found: 1, products: logItems('crops').length + 1 })
  })
})
