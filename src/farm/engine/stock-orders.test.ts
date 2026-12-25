// stock.md rules 9.6 and 10 (SK-AC-21 to 23) with the Stock orders on; board.test.ts and orders.test.ts cover the switch off.
import { describe, expect, it, vi } from 'vitest'
import { boardOf } from './board.ts'
import { DEFAULT_SETTINGS, MAX_PENS, PEN_ANIMALS, SEASONS, TICK_MS } from './constants.ts'
import { sellPrice } from './crops.ts'
import { endDay } from './day-end.ts'
import { advance } from './farm.ts'
import { fnv1a, hashState } from './hash.ts'
import { tileIndex } from './map.ts'
import { checkDeliver, countCollected, countTend, currentBoard } from './orders.ts'
import { toSave } from './save.ts'
import { stockOrder } from './stock-orders.ts'
import { sealTallies } from './tallies.ts'
import { addAbsent, addPlayer, clockMsAt, eventsOfType, eventTypes, makeState, playerOf, setCrop } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, Rarity, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), PENS_ON: true, STOCK_ORDERS_ON: true }))

const S = DEFAULT_SETTINGS
const MOST_ANIMALS = MAX_PENS * PEN_ANIMALS
const LEVELS = ['easy', 'normal', 'hard'] as const
const LENGTHS = [7, 14] as const
const HOME = { x: 10, y: 10 }
/** A tile of the pen in reach of HOME. */
const PEN = { tx: 11, ty: 10 }
/** The kinds of seed 1, year 1 (rule 10.5). */
const TEND_SEASON = 'spring'
const COLLECT_SEASON = 'winter'

/** A farm whose season began with the animals of its one pen, and `p1` beside it. */
function penFarm(products: (Rarity | null)[], options: StateOptions = {}): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1', { tile: HOME })
  setPen(state, products)
  state.orders = { size: 1, progress: [0, 0, 0, 0, 0, 0], animals: products.length, extras: { catch: false, make: false } }
  return state
}

function setPen(state: FarmState, products: (Rarity | null)[]): void {
  state.pens[String(tileIndex(11, 9))] = { species: 'quibbin', trough: 15, animals: products.map((product) => ({ happiness: 50, tended: false, product })) }
}

function run(state: FarmState, ...intents: Intent[]): GameEvent[] {
  return advance(state, intents.map((i) => ({ ...i, t: state.time })), state.time + TICK_MS)
}

function night(state: FarmState): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, true, events)
  return events
}

const tend = (playerId = 'p1'): Intent => ({ type: 'tend', t: 0, playerId, ...PEN })
const collect = (playerId = 'p1'): Intent => ({ type: 'harvest', t: 0, playerId, ...PEN })

describe('the sixth order (rules 10.1 to 10.5)', () => {
  it.each([0, MOST_ANIMALS])('SK-AC-21 with %i animals orders 0 to 4 are the ones from before the Stock update, over 1,000 seeds', (animals) => {
    const parts: string[] = []
    for (let seed = 0; seed < 1000; seed++) {
      const settings = { orders: LEVELS[seed % 3] ?? 'normal', seasonDays: seed % 2 === 0 ? 7 : 14 } as const
      for (const season of SEASONS) {
        const board = boardOf(seed, 1 + (seed % 7), season, 1 + (seed % 4), settings, animals)
        if (board.length !== (animals > 0 ? 6 : 5)) throw new Error(`${board.length} orders for seed ${seed}`)
        parts.push(JSON.stringify(board.slice(0, 5)))
      }
    }
    // Computed with the board.ts of the commit before the Stock update.
    expect(fnv1a(parts.join(''))).toBe('5fa30064')
  })

  it('SK-AC-21 the vector of rule 10.5', () => {
    expect(SEASONS.map((season) => boardOf(1, 1, season, 1, S, 3)[5])).toEqual([
      { kind: 'tend', amount: 15, reward: 75 },
      { kind: 'tend', amount: 15, reward: 75 },
      { kind: 'tend', amount: 15, reward: 75 },
      { kind: 'collect', amount: 15, reward: 150 },
    ])
  })

  it('SK-AC-21 the amount follows the setting and the season length, and can always be reached', () => {
    const amount = (animals: number, orders: WorldSettings['orders'], seasonDays: WorldSettings['seasonDays']) =>
      boardOf(1, 1, 'spring', 1, { orders, seasonDays }, animals)[5]?.amount
    expect(LEVELS.map((level) => amount(3, level, 7))).toEqual([11, 15, 19])
    expect(LEVELS.map((level) => amount(3, level, 14))).toEqual([21, 30, 38])
    for (const level of LEVELS) {
      for (const days of LENGTHS) {
        for (let animals = 1; animals <= MOST_ANIMALS; animals++) expect(amount(animals, level, days)).toBeLessThanOrEqual(animals * days)
      }
    }
  })

  it('does not grow with players or years', () => {
    for (const size of [1, 4]) for (const year of [1, 9]) expect(boardOf(1, year, 'spring', size, S, 3)[5]?.amount).toBe(15)
  })

  it('always makes exactly one draw, so later draws are the same for every farm', () => {
    const after = [0, 1, MOST_ANIMALS].map((animals) => {
      const rng = { rng: 7 }
      expect(stockOrder(rng, animals, S) === null).toBe(animals === 0)
      return rng.rng
    })
    expect(new Set(after).size).toBe(1)
    expect(after[0]).toBe((7 + 0x6d2b79f5) >>> 0) // one mulberry32 step
  })

  it('orders off: no order at all, whatever the animals', () => {
    expect(boardOf(1, 1, 'spring', 1, { ...S, orders: 'off' }, MOST_ANIMALS)).toEqual([])
  })
})

describe('progress and ribbon (rules 10.2 and 10.4)', () => {
  it('SK-AC-22 each tend that worked counts one, and the order pays once', () => {
    const state = penFarm([null, null, null], { gold: 0, season: TEND_SEASON })
    state.orders.progress[5] = 13
    expect(eventTypes(run(state, tend()))).toEqual(['tended'])
    expect(state.orders.progress[5]).toBe(14)
    const events = run(state, tend())
    expect(eventTypes(events)).toEqual(['tended', 'orderDone'])
    expect(events[1]).toMatchObject({ order: 5, reward: 75, ribbon: false })
    expect(eventTypes(run(state, tend()))).toEqual(['tended'])
    expect(eventTypes(run(state, tend()))).toEqual(['rejected'])
    expect([state.orders.progress[5], state.gold]).toEqual([15, 75])
    expect(playerOf(state, 'p1').today.tended).toBe(3)
  })

  it('SK-AC-22 collect counts the items of a pen by their yield, never fruit, and pays once', () => {
    const state = penFarm(['common', 'legendary', null], { gold: 0, season: COLLECT_SEASON })
    const events = run(state, collect())
    const items = eventsOfType(events, 'collected').reduce((sum, e) => sum + e.count, 0)
    expect(items).toBeGreaterThan(2)
    expect(state.orders.progress[5]).toBe(items)
    const player = playerOf(state, 'p1')
    countCollected(state, player, 3, 'tree', [])
    expect(state.orders.progress[5]).toBe(items)
    expect(player.today.collected).toBe(items + 3)
    const done: GameEvent[] = []
    countCollected(state, player, 99, 'pen', done)
    countCollected(state, player, 1, 'pen', done)
    expect(done).toEqual([{ type: 'orderDone', t: state.time, order: 5, reward: 150, ribbon: false }])
    expect([state.orders.progress[5], state.gold]).toEqual([15, 150])
  })

  it('SK-AC-22 a tend order counts no products and a collect order no tending', () => {
    const spring = penFarm(['common'], { season: TEND_SEASON })
    run(spring, collect())
    const winter = penFarm([null], { season: COLLECT_SEASON })
    run(winter, tend())
    expect([spring.orders.progress[5], winter.orders.progress[5]]).toEqual([0, 0])
    expect([playerOf(spring, 'p1').today.collected, playerOf(winter, 'p1').today.tended]).toEqual([1, 1])
  })

  it('SK-AC-22 five of six give no ribbon and the sixth gives one, in either order', () => {
    const state = penFarm([null], { season: TEND_SEASON })
    const amounts = currentBoard(state).map((o) => o.amount)
    state.orders.progress = [...amounts.slice(0, 4), 0, (amounts[5] ?? 0) - 1]
    state.bin = [{ item: 'dewbulb', count: 20 }]
    expect(eventsOfType(night(state), 'orderDone')).toMatchObject([{ order: 4, ribbon: false }])
    expect(state.ribbons.spring).toBe(0)
    playerOf(state, 'p1').x = HOME.x * 1000 + 500 // the night put the player at the house
    playerOf(state, 'p1').y = HOME.y * 1000 + 500
    expect(eventsOfType(run(state, tend()), 'orderDone')).toMatchObject([{ order: 5, ribbon: true }])
    expect(state.ribbons.spring).toBe(1)

    const last = penFarm([null], { season: TEND_SEASON })
    last.orders.progress = [...amounts.slice(0, 4), 0, amounts[5] ?? 0]
    last.bin = [{ item: 'dewbulb', count: 20 }]
    expect(eventsOfType(night(last), 'orderDone')).toMatchObject([{ order: 4, ribbon: true }])
  })

  it('cannot be delivered to', () => {
    const state = penFarm([null])
    addPlayer(state, 'p1', { tile: { x: 15, y: 5 } })
    expect(checkDeliver(state, { type: 'deliver', t: 0, playerId: 'p1', order: 5, slot: 0, count: 1 })).toBe('wrongItem')
  })
})

describe('the season change (rule 9.6)', () => {
  it('SK-AC-22 animals bought in mid-season change the board only at the next season', () => {
    const state = makeState({ day: 6 })
    addPlayer(state, 'p1', { tile: HOME })
    setPen(state, [null, null])
    const five = currentBoard(state)
    expect(five).toHaveLength(5)
    run(state, tend())
    expect(state.orders.progress).toEqual([0, 0, 0, 0, 0])
    night(state)
    expect(currentBoard(state)).toEqual(five)
    night(state)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0, 0], animals: 2, extras: { catch: false, make: false } })
    expect(currentBoard(state)[5]).toEqual({ kind: 'tend', amount: 10, reward: 50 })
  })

  it('a farm without animals keeps five orders, and one that gave them up goes back to five', () => {
    const state = penFarm([], { day: 7 })
    state.orders.animals = 3
    expect(currentBoard(state)).toHaveLength(6)
    night(state)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } })
    expect(currentBoard(state)).toHaveLength(5)
  })

  it('SK-AC-24 the last tend of a season still counts for the old board', () => {
    const state = penFarm([null], { day: 7, clockMs: clockMsAt(1, 59), season: TEND_SEASON })
    state.orders.progress[5] = 4 // of ceil(7 * 70 %) = 5
    expect(eventsOfType(run(state, tend()), 'orderDone')).toHaveLength(1)
    night(state)
    expect(state.orders.progress).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('orders off: the season changes, animals are kept, only the tallies count', () => {
    const state = penFarm([null], { day: 7, settings: { orders: 'off' } })
    state.orders.progress = [0, 0, 0, 0, 0]
    run(state, tend())
    expect([state.orders.progress, playerOf(state, 'p1').today.tended]).toEqual([[0, 0, 0, 0, 0], 1])
    night(state)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 1, extras: { catch: false, make: false } })
  })
})

describe('the two tallies (rule 10.6)', () => {
  it('SK-AC-23 count for the player who did it, and reset with the day and the season', () => {
    const state = penFarm(['common', null, null], { day: 6 })
    addPlayer(state, 'p2', { tile: { x: 10, y: 11 } })
    addAbsent(state, 'p3', { today: { ...playerOf(state, 'p1').today, collected: 2 } })
    run(state, tend(), tend('p2'), tend('p2'), collect())
    expect(eventsOfType(night(state), 'dayEnded')[0]?.tallies).toMatchObject([
      { playerId: 'p1', tended: 1, collected: 1 },
      { playerId: 'p2', tended: 2, collected: 0 },
      { playerId: 'p3', tended: 0, collected: 2 },
    ])
    expect(playerOf(state, 'p2')).toMatchObject({ today: { tended: 0 }, thisSeason: { tended: 2 } })
    countTend(state, playerOf(state, 'p2'), [])
    expect(sealTallies(toSave(state)).players.find((p) => p.id === 'p2')?.thisSeason.tended).toBe(2)
    const ended = eventsOfType(night(state), 'dayEnded')[0]
    expect(ended?.tallies[1]).toMatchObject({ playerId: 'p2', tended: 1 })
    expect(ended?.seasonTallies).toMatchObject([{ tended: 1, collected: 1 }, { tended: 3, collected: 0 }])
    expect(playerOf(state, 'p2').thisSeason.tended).toBe(0)
  })

  it('SK-AC-23 products and fruit leave `harvested` and the harvest order alone, and crops leave `collected` alone', () => {
    const state = penFarm(['common'])
    run(state, collect())
    const player = playerOf(state, 'p1')
    countCollected(state, player, 1, 'tree', [])
    expect([player.today.harvested, state.orders.progress[3]]).toEqual([0, 0])
    setCrop(state, 10, 11, { kind: 'dewbulb', days: 3 })
    run(state, { type: 'harvest', t: 0, playerId: 'p1', tx: 10, ty: 11 })
    expect(player.today.collected).toBe(2)
    expect(player.today.harvested).toBeGreaterThan(0)
    expect(state.orders.progress[3]).toBe(player.today.harvested)
  })

  it('SK-AC-23 both sell from the bin with their rarity, and count for bigDay', () => {
    const state = penFarm([null], { gold: 0 })
    state.bin = [{ item: 'quibbinEgg', count: 2, rarity: 'rare' }, { item: 'veilpear', count: 1 }]
    const worth = 2 * (sellPrice('quibbinEgg', 'rare') ?? 0) + (sellPrice('veilpear') ?? 0)
    expect(worth).toBeGreaterThan(2 * (sellPrice('quibbinEgg') ?? 0) + (sellPrice('veilpear') ?? 0))
    expect(eventsOfType(night(state), 'dayEnded')[0]?.earnings).toBe(worth)
    expect([state.gold, state.orders.progress[4]]).toEqual([worth, worth])
  })
})

it('determinism: the same log from the same farm gives the same state, tick by tick or in one go, across a season end', () => {
  const start = penFarm(['common', 'rare', null], { day: 7, clockMs: clockMsAt(1, 50) })
  const log: Intent[] = [tend(), collect(), tend(), tend()].map((intent, i) => ({ ...intent, t: i * 2 * TICK_MS }))
  const until = 20_000
  const whole = structuredClone(start)
  const events = advance(whole, log, until)
  expect(eventTypes(events)).toContain('seasonChanged')
  expect(whole.orders.animals).toBe(3)
  const steps = structuredClone(start)
  const stepped: GameEvent[] = []
  for (let t = 0; t < until; t += TICK_MS) stepped.push(...advance(steps, log.filter((i) => i.t === t), t + TICK_MS))
  expect(stepped).toEqual(events)
  expect(hashState(steps)).toBe(hashState(whole))
})
