// pantry.md rule 8 (PP-AC-18 to 20) with the Pantry orders on; pantry-contract.test.ts covers the switch off.
import { describe, expect, it, vi } from 'vitest'
import { boardOf } from './board.ts'
import { DEFAULT_SETTINGS, ORDER_MAKE_MACHINES, SEASONS, TICK_MS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance } from './farm.ts'
import { fnv1a, hashState } from './hash.ts'
import { tileIndex } from './map.ts'
import { checkDeliver, countBigDay, countFished, countMade, currentBoard } from './orders.ts'
import { pantryExtras, pantryOrders } from './pantry-orders.ts'
import { fromSave, toSave } from './save.ts'
import { sealTallies } from './tallies.ts'
import { addAbsent, addPlayer, clockMsAt, eventsOfType, eventTypes, makeState, playerOf } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { FarmState, GameEvent, MachineId, OrdersState, Tally } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), PENS_ON: true, STOCK_ORDERS_ON: true, PANTRY_ORDERS_ON: true }))

type Extras = OrdersState['extras']

const S = DEFAULT_SETTINGS
const NONE: Extras = { catch: false, make: false }
const BOTH: Extras = { catch: true, make: true }
const EVERY_EXTRAS: Extras[] = [NONE, { catch: true, make: false }, { catch: false, make: true }, BOTH]
const LEVELS = ['easy', 'normal', 'hard'] as const
const KINDS: MachineId[] = ['pulpPress', 'sunRack', 'paddleChurn', 'emberBox']
const ZERO: Tally = { earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }

/** A farm with `p1` whose season began with these extras (and animals, for the sixth order). */
function pantryFarm(extras: Extras, animals = 0, options: StateOptions = {}): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1')
  state.orders = { size: 1, progress: [], animals, extras }
  state.orders.progress = currentBoard(state).map(() => 0)
  return state
}

/** Empty machines of mixed kinds, out of everybody's way. */
function placeMachines(state: FarmState, count: number): void {
  for (let i = 0; i < count; i++) state.machines[String(tileIndex(50 + 2 * i, 48))] = { kind: KINDS[i % KINDS.length] ?? 'pulpPress', load: null }
}

function night(state: FarmState): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, true, events)
  return events
}

const progressAt = (state: FarmState, kind: 'catch' | 'make'): number | undefined =>
  state.orders.progress[currentBoard(state).findIndex((order) => order.kind === kind)]

describe('the two orders (rules 8.1, 8.3 to 8.5)', () => {
  it('PP-AC-18 the first orders are the ones from before, over 1,000 seeds, with and without animals and extras', () => {
    const five: string[] = []
    for (let seed = 0; seed < 1000; seed++) {
      const settings = { orders: LEVELS[seed % 3] ?? 'normal', seasonDays: seed % 2 === 0 ? 7 : 14 } as const
      for (const season of SEASONS) {
        const board = (animals: number, extras?: Extras) => boardOf(seed, 1 + (seed % 7), season, 1 + (seed % 4), settings, animals, extras)
        five.push(JSON.stringify(board(0)))
        const added = board(0, BOTH).slice(5)
        if (added.map((o) => o.kind).join() !== 'catch,make') throw new Error(`seed ${seed}: ${JSON.stringify(added)}`)
        for (const animals of [0, 3]) {
          const old = board(animals)
          for (const extras of EVERY_EXTRAS) {
            const want = [...old, ...added.filter((o) => (o.kind === 'catch' ? extras.catch : extras.make))]
            if (JSON.stringify(board(animals, extras)) !== JSON.stringify(want)) throw new Error(`seed ${seed} ${season}, ${animals} animals`)
          }
        }
      }
    }
    // The hash of stock-orders.test.ts, computed with the board.ts of the commit before the Stock update.
    expect(fnv1a(five.join(''))).toBe('5fa30064')
  }, 60_000)

  it('PP-AC-18 stand at positions 6 and 7 on a board of eight', () => {
    expect(boardOf(1, 1, 'spring', 1, S, 3, BOTH).map((o) => o.kind)).toEqual(['deliver', 'deliver', 'deliver', 'harvest', 'bigDay', 'tend', 'catch', 'make'])
  })

  it('PP-AC-18 always makes both draws, and each amount is its base and spread, with its reward', () => {
    const seen = { catch: new Set<number>(), make: new Set<number>() }
    for (let start = 0; start < 200; start++) {
      const after = EVERY_EXTRAS.map((extras) => {
        const rng = { rng: start }
        for (const order of pantryOrders(rng, extras, 1, (base) => base)) {
          if (order.kind !== 'catch' && order.kind !== 'make') throw new Error(order.kind)
          seen[order.kind].add(order.amount)
          expect(order.reward).toBe(order.amount * (order.kind === 'catch' ? 15 : 40))
        }
        return rng.rng
      })
      expect(new Set(after)).toEqual(new Set([(start + 2 * 0x6d2b79f5) >>> 0])) // two mulberry32 steps
    }
    expect([...seen.catch].sort((a, b) => a - b)).toEqual([8, 9, 10, 11])
    expect([...seen.make].sort((a, b) => a - b)).toEqual([6, 7, 8])
  })

  it('PP-AC-18 catch grows with the players, make never does', () => {
    const amounts = (kind: 'catch' | 'make', size: number) =>
      Array.from({ length: 50 }, (_, seed) => boardOf(seed, 1, 'spring', size, S, 0, BOTH).find((o) => o.kind === kind)?.amount ?? 0)
    const alone = amounts('catch', 1)
    for (const size of [2, 3, 4]) {
      expect(amounts('catch', size)).toEqual(alone.map((n) => Math.ceil((n * (size + 1)) / 2)))
      expect(amounts('make', size)).toEqual(amounts('make', 1))
    }
  })

  it('rule 8.5: the largest make order is 36 in 7 days', () => {
    let largest = 0
    for (let seed = 0; seed < 100; seed++) {
      for (const year of [5, 9]) {
        for (const order of boardOf(seed, year, 'summer', 4, { orders: 'hard', seasonDays: 7 }, 0, BOTH)) if (order.kind === 'make') largest = Math.max(largest, order.amount)
      }
    }
    expect(largest).toBe(36)
  })

  it('orders off: no order at all', () => {
    expect(boardOf(1, 1, 'spring', 1, { ...S, orders: 'off' }, 3, BOTH)).toEqual([])
  })
})

describe('the season change (rule 8.2)', () => {
  it.each([
    { fished: 0, machines: 0, extras: NONE },
    { fished: 1, machines: 0, extras: { catch: true, make: false } },
    { fished: 0, machines: ORDER_MAKE_MACHINES - 1, extras: NONE },
    { fished: 0, machines: ORDER_MAKE_MACHINES, extras: { catch: false, make: true } },
    { fished: 2, machines: ORDER_MAKE_MACHINES, extras: BOTH },
  ])('PP-AC-19 $fished fish and $machines machines', ({ fished, machines, extras }) => {
    const state = pantryFarm(NONE, 0, { day: 7 })
    playerOf(state, 'p1').thisSeason.fished = fished
    placeMachines(state, machines)
    night(state)
    const length = 5 + Number(extras.catch) + Number(extras.make)
    expect(state.orders).toEqual({ size: 1, progress: Array.from({ length }, () => 0), animals: 0, extras })
    expect(currentBoard(state)).toHaveLength(length)
  })

  it('PP-AC-19 the catch of an absent player counts, a catch of an earlier season does not', () => {
    const state = pantryFarm(NONE, 0, { day: 7 })
    addAbsent(state, 'p2', { thisSeason: { ...ZERO, fished: 1 } })
    expect(pantryExtras(state)).toEqual({ catch: true, make: false })
    night(state)
    expect(state.orders.extras).toEqual({ catch: true, make: false })
    state.day = 7
    night(state)
    expect(state.orders.extras).toEqual(NONE)
  })

  it('PP-AC-19 nothing done in mid-season changes the board', () => {
    const state = pantryFarm(NONE, 0, { day: 5 })
    const before = currentBoard(state)
    countFished(state, playerOf(state, 'p1'), [])
    placeMachines(state, ORDER_MAKE_MACHINES)
    night(state)
    expect([currentBoard(state), state.orders.progress, state.orders.extras]).toEqual([before, [0, 0, 0, 0, 0], NONE])

    const eight = pantryFarm(BOTH, 3, { day: 5 }) // no fish, no machines, no animals any more
    const long = currentBoard(eight)
    night(eight)
    expect(long).toHaveLength(8)
    expect(currentBoard(eight)).toEqual(long)
  })

  it('rule 8.6: unfinished catch and make orders pay nothing back', () => {
    const state = pantryFarm(BOTH, 0, { day: 7, gold: 0 })
    state.orders.progress = [0, 0, 0, 0, 0, 3, 3]
    expect(eventsOfType(night(state), 'dayEnded')[0]?.paidBack).toBe(0)
    expect(state.gold).toBe(0)
  })

  it('orders off: the extras are kept, the progress stays at five', () => {
    const state = pantryFarm(NONE, 0, { day: 7, settings: { orders: 'off' } })
    state.orders.progress = [0, 0, 0, 0, 0]
    countFished(state, playerOf(state, 'p1'), [])
    night(state)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: true, make: false } })
  })

  it('a board of eight survives a save', () => {
    const state = pantryFarm(BOTH, 3)
    state.orders.progress = [0, 0, 0, 0, 0, 1, 2, 3]
    expect(fromSave(toSave(state))?.orders).toEqual(state.orders)
  })
})

describe('progress, ribbon and tallies (rules 8.1, 8.3 and 8.7)', () => {
  it.each([0, 3])('PP-AC-20 a fish and a product each raise their own order and tally by 1, with %i animals', (animals) => {
    const state = pantryFarm(BOTH, animals, { season: 'winter' }) // the animal order of seed 1 is `collect` in winter
    const player = playerOf(state, 'p1')
    countFished(state, player, [])
    expect([progressAt(state, 'catch'), progressAt(state, 'make')]).toEqual([1, 0])
    countMade(state, player, [])
    countMade(state, player, [])
    expect([progressAt(state, 'catch'), progressAt(state, 'make')]).toEqual([1, 2])
    expect(state.orders.progress.slice(0, -2).every((n) => n === 0)).toBe(true)
    expect(player.today).toEqual({ ...ZERO, fished: 1, made: 2 })
    expect(player.thisSeason).toEqual(player.today)
  })

  it('PP-AC-20 without the orders only the tallies count', () => {
    const state = pantryFarm(NONE)
    countFished(state, playerOf(state, 'p1'), [])
    countMade(state, playerOf(state, 'p1'), [])
    expect(state.orders.progress).toEqual([0, 0, 0, 0, 0])
    expect(playerOf(state, 'p1').today).toMatchObject({ fished: 1, made: 1 })
  })

  it('PP-AC-20 the tallies are in the day and season rows, absent players too, and reset on time', () => {
    const state = pantryFarm(BOTH, 0, { day: 6 })
    addAbsent(state, 'p2', { today: { ...ZERO, fished: 2 }, thisSeason: { ...ZERO, fished: 2 } })
    const player = playerOf(state, 'p1')
    countMade(state, player, [])
    expect(eventsOfType(night(state), 'dayEnded')[0]).toMatchObject({
      tallies: [{ playerId: 'p1', fished: 0, made: 1 }, { playerId: 'p2', fished: 2, made: 0 }],
      seasonTallies: null,
    })
    expect([player.today, player.thisSeason, state.absent.p2?.thisSeason.fished]).toEqual([ZERO, { ...ZERO, made: 1 }, 2])
    countFished(state, player, [])
    expect(sealTallies(toSave(state)).players[0]).toMatchObject({ today: ZERO, thisSeason: { ...ZERO, made: 1 } })
    const ended = eventsOfType(night(state), 'dayEnded')[0]
    expect(ended?.tallies).toMatchObject([{ playerId: 'p1', fished: 1, made: 0 }])
    expect(ended?.seasonTallies).toMatchObject([{ playerId: 'p1', fished: 1, made: 1 }, { playerId: 'p2', fished: 2, made: 0 }])
    expect([player.thisSeason, state.absent.p2?.thisSeason]).toEqual([ZERO, ZERO])
  })

  it.each(['catch', 'make', 'bigDay'] as const)('PP-AC-19 the ribbon waits for all eight orders, %s last, and each order pays once', (last) => {
    const state = pantryFarm(BOTH, 3, { gold: 0 })
    const player = playerOf(state, 'p1')
    const board = currentBoard(state)
    const open = ['bigDay', 'catch', 'make']
    state.orders.progress = board.map((o) => (o.kind === 'bigDay' ? 0 : open.includes(o.kind) ? o.amount - 1 : o.amount))
    const finish = (kind: string): GameEvent[] => {
      const events: GameEvent[] = []
      if (kind === 'catch') countFished(state, player, events)
      else if (kind === 'make') countMade(state, player, events)
      else countBigDay(state, board[4]?.amount ?? 0, state.time, events)
      return events
    }
    for (const kind of [...open.filter((k) => k !== last), last]) {
      const order = board.findIndex((o) => o.kind === kind)
      expect(finish(kind)).toEqual([{ type: 'orderDone', t: state.time, order, reward: board[order]?.reward, ribbon: kind === last }])
      expect(state.ribbons[state.season]).toBe(kind === last ? 1 : 0)
    }
    const { gold } = state
    expect(gold).toBe(board.filter((o) => open.includes(o.kind)).reduce((sum, o) => sum + o.reward, 0))
    expect([...finish('catch'), ...finish('make')]).toEqual([])
    expect([state.gold, state.orders.progress]).toEqual([gold, board.map((o) => o.amount)])
  })

  it('cannot be delivered to', () => {
    const state = pantryFarm(BOTH, 3)
    addPlayer(state, 'p1', { tile: { x: 15, y: 5 } })
    for (const order of [6, 7] as const) expect(checkDeliver(state, { type: 'deliver', t: 0, playerId: 'p1', order, slot: 0, count: 1 })).toBe('wrongItem')
  })
})

it('determinism: a season end that turns both orders on gives the same state, tick by tick or in one go', () => {
  const start = pantryFarm(NONE, 0, { day: 7, clockMs: clockMsAt(1, 50) })
  countFished(start, playerOf(start, 'p1'), [])
  placeMachines(start, ORDER_MAKE_MACHINES)
  const until = 20_000
  const whole = structuredClone(start)
  const events = advance(whole, [], until)
  expect(eventTypes(events)).toContain('seasonChanged')
  expect(whole.orders.extras).toEqual(BOTH)
  const steps = structuredClone(start)
  const stepped: GameEvent[] = []
  for (let t = 0; t < until; t += TICK_MS) stepped.push(...advance(steps, [], t + TICK_MS))
  expect(stepped).toEqual(events)
  expect(hashState(steps)).toBe(hashState(whole))
})
