// ledger.md rules 4 and 5 (LG-AC-14 to 17) with the year goals on; the last block turns the switch off again.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHOP_CROP_IDS } from './common.ts'
import { DEFAULT_SETTINGS, GOALS_PER_YEAR, MAX_STAMPS, MAX_YEAR, MS_PER_DAY, SEASONS, TICK_MS, WORK } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance } from './farm.ts'
import { hashState } from './hash.ts'
import { bookItem } from './ledger.ts'
import { logItems } from './log.ts'
import { currentBoard } from './orders.ts'
import { replay } from './replay.ts'
import { addAbsent, addPlayer, cloneState, eventsOfType, eventTypes, makeState, slotsWith } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, YearGoal } from './types.ts'
import { countBooked, countWork, currentGoals, endYearGoals, yearGoalsOf } from './year-goals.ts'

const flags = vi.hoisted(() => ({ goals: true }))
vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  get YEAR_GOALS_ON() {
    return flags.goals
  },
}))
afterEach(() => {
  flags.goals = true
})

const S = DEFAULT_SETTINGS
const AT_BOARD = { x: 15, y: 5 }
const LAST_DAY: StateOptions = { season: 'winter', day: 7 }
const amounts = (goals: YearGoal[]): number[] => goals.map((goal) => goal.amount)

function night(state: FarmState): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, true, events)
  return events
}

/** Seed 1, year 1: ship 12 flarecurl, 19 animal products, 83 fine items, tend 40, earn 25000. */
function farm(options: StateOptions = {}): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1')
  return state
}

describe('yearGoalsOf (rules 4.1 to 4.5, 4.10)', () => {
  it('LG-AC-14 gives the vector of rule 4.10', () => {
    expect([1, 2, 3].map((year) => yearGoalsOf(1, year, 1, S))).toEqual([
      [
        { kind: 'ship', item: 'flarecurl', amount: 12 },
        { kind: 'category', category: 'animals', amount: 19 },
        { kind: 'fine', amount: 83 },
        { kind: 'work', field: 'tended', amount: 40 },
        { kind: 'earn', amount: 25_000 },
      ],
      [
        { kind: 'ship', item: 'snowknot', amount: 57 },
        { kind: 'category', category: 'fish', amount: 33 },
        { kind: 'fine', amount: 147 },
        { kind: 'work', field: 'made', amount: 101 },
        { kind: 'earn', amount: 37_500 },
      ],
      [
        { kind: 'ship', item: 'flarecurl', amount: 22 },
        { kind: 'category', category: 'animals', amount: 38 },
        { kind: 'fine', amount: 190 },
        { kind: 'work', field: 'tended', amount: 80 },
        { kind: 'earn', amount: 50_000 },
      ],
    ])
  })

  it('LG-AC-14 over 1,000 seeds: legal goals only, and every choice comes up', () => {
    const seen = new Set<string>()
    for (let seed = 0; seed < 1000; seed++) {
      const goals = yearGoalsOf(seed, 1, 1, S)
      expect(goals.map((goal) => goal.kind)).toEqual(['ship', 'category', 'fine', 'work', 'earn'])
      expect(amounts(goals).every((n) => Number.isInteger(n) && n >= 1)).toBe(true)
      for (const goal of goals) {
        if (goal.kind === 'ship') seen.add(goal.item)
        if (goal.kind === 'category') seen.add(goal.category)
        if (goal.kind === 'work') seen.add(goal.field)
      }
    }
    const fields = Object.entries(WORK).filter(([, work]) => work.repeats).map(([field]) => field)
    expect([...seen].sort()).toEqual([...SHOP_CROP_IDS, 'animals', 'orchard', 'fish', 'pantry', ...fields].sort())
  })

  it('LG-AC-15 size 4 in year 5 asks 7.5 times the base, and 3 times for goal 1 and for the work that belongs to the farm', () => {
    const fields = new Set<string>()
    for (let seed = 0; seed < 100; seed++) {
      // The draws depend on the year, so year 5 at size 1 (3 times the base) is the reference.
      const one = yearGoalsOf(seed, 5, 1, S)
      const four = yearGoalsOf(seed, 5, 4, S)
      one.forEach((goal, i) => {
        const farmWide = goal.kind === 'category' || (goal.kind === 'work' && ['tended', 'collected', 'made'].includes(goal.field))
        if (goal.kind === 'work') fields.add(goal.field)
        expect(goal.amount % 3).toBe(0)
        expect(four[i]).toEqual({ ...goal, amount: farmWide ? goal.amount : Math.ceil((goal.amount / 3) * 7.5) })
      })
    }
    expect(fields.size).toBe(7)
    expect(yearGoalsOf(1, 5, 4, S)[4]?.amount).toBe(187_500)
  })

  it('LG-AC-15 14-day seasons ask twice as many, `rarity` off 5 times as many for goal 2 only, `orders` off nothing', () => {
    const base = amounts(yearGoalsOf(1, 1, 1, S))
    expect(amounts(yearGoalsOf(1, 1, 1, { ...S, seasonDays: 14 }))).toEqual(base.map((n) => 2 * n))
    expect(amounts(yearGoalsOf(1, 1, 1, { ...S, rarity: 'off' }))).toEqual(base.map((n, i) => (i === 2 ? 5 * n : n)))
    expect(yearGoalsOf(1, 1, 1, { ...S, orders: 'off' })).toEqual([])
  })
})

describe('progress and stamps (rules 4.6, 4.7)', () => {
  it('LG-AC-16 goals 0 to 2 count what is booked, each by its own rule', () => {
    const state = farm()
    const events: GameEvent[] = []
    const book = (item: Parameters<typeof countBooked>[1], rarity: Parameters<typeof countBooked>[2], count: number) => {
      countBooked(state, item, rarity, count, 10, events)
      return [...state.goals.progress]
    }
    const [product] = logItems('animals')
    if (product === undefined) throw new Error('animals have products')
    expect(book('flarecurl', 'common', 3)).toEqual([3, 0, 0, 0, 0])
    expect(book('dewbulb', 'common', 3)).toEqual([3, 0, 0, 0, 0])
    expect(book('dewbulb', 'rare', 2)).toEqual([3, 0, 2, 0, 0])
    expect(book(product, 'epic', 4)).toEqual([3, 4, 6, 0, 0])
    expect(book('flarecurl', 'mythic', 1)).toEqual([4, 4, 7, 0, 0])
    expect([events, state.stamps]).toEqual([[], 0])
  })

  it('goal 2 counts every item on a farm with `rarity` off (rule 4.3c)', () => {
    const state = farm({ settings: { rarity: 'off' } })
    countBooked(state, 'dewbulb', 'common', 9, 0, [])
    expect(state.goals.progress).toEqual([0, 0, 9, 0, 0])
  })

  it('LG-AC-16 one booking may finish several goals, in order; each stops at its amount, pays no gold and never pays again', () => {
    const state = farm()
    const gold = state.gold
    const events: GameEvent[] = []
    countBooked(state, 'flarecurl', 'rare', 99, 10, events)
    countBooked(state, 'flarecurl', 'rare', 99, 20, events)
    expect(state.goals.progress).toEqual([12, 0, 83, 0, 0])
    expect(events).toEqual([{ type: 'goalDone', t: 10, goal: 0, stamps: 1 }, { type: 'goalDone', t: 10, goal: 2, stamps: 2 }])
    expect([state.stamps, state.gold]).toEqual([2, gold])
  })

  it('the exact amount finishes a goal, one less does not, and progress above a lowered amount stands', () => {
    const state = farm()
    const events: GameEvent[] = []
    countBooked(state, 'flarecurl', 'common', 11, 0, events)
    expect(events).toEqual([])
    countBooked(state, 'flarecurl', 'common', 1, 0, events)
    expect(events).toHaveLength(1)
    state.goals.progress[0] = 50
    countBooked(state, 'flarecurl', 'common', 1, 0, events)
    expect([state.goals.progress[0], events.length]).toEqual([50, 1])
  })

  it('stamps stop at MAX_STAMPS', () => {
    const state = Object.assign(farm(), { stamps: MAX_STAMPS })
    const events: GameEvent[] = []
    countBooked(state, 'flarecurl', 'common', 12, 0, events)
    expect([state.stamps, eventsOfType(events, 'goalDone')[0]?.stamps]).toEqual([MAX_STAMPS, MAX_STAMPS])
  })

  it("goals 3 and 4 add up everybody's day, absent players too, over several nights", () => {
    const state = farm()
    addPlayer(state, 'p2', { today: { tended: 7, earned: 1500 } })
    const away = addAbsent(state, 'p3')
    away.today.tended = 3
    away.today.watered = 50
    expect(eventsOfType(night(state), 'goalDone')).toEqual([])
    expect(state.goals.progress).toEqual([0, 0, 0, 10, 1500])
    night(state)
    expect(state.goals.progress).toEqual([0, 0, 0, 10, 1500])
    state.players.p1!.today.tended = 20
    state.players.p2!.today.tended = 20
    state.players.p2!.today.earned = 23_500
    expect(eventsOfType(night(state), 'goalDone').map(({ goal, stamps }) => [goal, stamps])).toEqual([[3, 1], [4, 2]])
    expect(state.goals.progress).toEqual([0, 0, 0, 40, 25_000])
  })

  it('the bin counts at night, before the summary', () => {
    const state = farm()
    state.bin = [{ item: 'dewbulb', count: 2, rarity: 'rare' }, { item: 'flarecurl', count: 16 }]
    const events = night(state)
    expect(state.goals.progress.slice(0, 3)).toEqual([12, 0, 2])
    expect(eventTypes(events)).toEqual(['orderDone', 'goalDone', 'dayEnded'])
    expect(eventsOfType(events, 'goalDone')[0]?.t).toBe(state.time + TICK_MS)
  })

  it('a delivery counts at once, after the events of the order', () => {
    // A farm whose first order asks for the crop of goal 0.
    const seed = Array.from({ length: 200 }, (_, i) => i).find((s) => {
      const [order, goal] = [currentBoard(makeState({ seed: s }))[0], yearGoalsOf(s, 1, 1, S)[0]]
      return order?.kind === 'deliver' && goal?.kind === 'ship' && order.crop === goal.item
    })
    const state = makeState({ seed })
    const [order, goal] = [currentBoard(state)[0], currentGoals(state)[0]]
    if (order?.kind !== 'deliver' || goal === undefined) throw new Error('no such seed')
    state.goals.progress[0] = goal.amount - 1
    addPlayer(state, 'p1', { tile: AT_BOARD, inventory: slotsWith({ 0: { item: order.crop, count: 99 } }) })
    const events = advance(state, [{ type: 'deliver', t: 0, playerId: 'p1', order: 0, slot: 0, count: 99 }], TICK_MS)
    expect(eventTypes(events)).toEqual(['delivered', 'orderDone', 'goalDone'])
    expect([state.goals.progress[0], state.stamps]).toEqual([goal.amount, 1])
  })

  it('a farm with `orders` off never earns anything (rule 4.5)', () => {
    const state = farm({ ...LAST_DAY, settings: { orders: 'off' } })
    state.players.p1!.today = { ...state.players.p1!.today, tended: 9999, earned: 99_999 }
    state.bin = [{ item: 'flarecurl', count: 999, rarity: 'legendary' }]
    const events = night(state)
    expect([eventsOfType(events, 'goalDone'), state.goals.progress, state.stamps]).toEqual([[], [0, 0, 0, 0, 0], 0])
    expect(eventsOfType(events, 'dayEnded')[0]?.yearEnd?.progress).toEqual([0, 0, 0, 0, 0])
  })
})

describe('the end of the year (rule 5)', () => {
  it("LG-AC-17 winter's last night counts for the old year; then everything starts again for the players present", () => {
    const state = farm(LAST_DAY)
    state.goals = { size: 1, progress: [11, 3, 2, 39, 0] }
    state.stamps = 4
    state.bin = [{ item: 'flarecurl', count: 5 }]
    Object.assign(state.players.p1!, { today: { ...state.players.p1!.today, tended: 1 }, thisYear: { ...state.players.p1!.thisYear, tended: 39 } })
    addPlayer(state, 'p2')
    addAbsent(state, 'p3', { thisYear: { ...state.players.p2!.thisYear, planted: 8 } })
    addAbsent(state, 'idle')
    const events = night(state)
    expect(eventTypes(events)).toEqual(['goalDone', 'goalDone', 'dayEnded', 'seasonChanged'])
    const yearEnd = eventsOfType(events, 'dayEnded')[0]?.yearEnd
    expect(yearEnd).toMatchObject({ year: 1, size: 1, progress: [12, 3, 2, 40, 0] })
    expect(yearEnd?.tallies.map((row) => [row.playerId, row.tended, row.planted])).toEqual([['p1', 39, 0], ['p2', 0, 0], ['p3', 0, 8]])
    expect([state.year, state.goals, state.stamps]).toEqual([2, { size: 2, progress: [0, 0, 0, 0, 0] }, 6])
    const records = [...Object.values(state.players), ...Object.values(state.absent)]
    expect(records.flatMap((r) => Object.values(r.thisYear)).every((n) => n === 0)).toBe(true)
    expect(currentGoals(state)).toEqual(yearGoalsOf(1, 2, 2, S))
  })

  it('LG-AC-17 `yearEnd` is null and progress stays on every other night, season changes too', () => {
    for (const season of SEASONS) {
      for (const day of season === 'winter' ? [1, 6] : [1, 7]) {
        const state = farm({ season, day })
        state.goals.progress = [1, 2, 3, 4, 5]
        expect(eventsOfType(night(state), 'dayEnded')[0]?.yearEnd).toBeNull()
        expect(state.goals).toEqual({ size: 1, progress: [1, 2, 3, 4, 5] })
      }
    }
  })

  it('an empty farm gets size 1, and the last year repeats with its goals (rule 4.9)', () => {
    const empty = makeState(LAST_DAY)
    expect([endYearGoals(empty), empty.goals.size]).toEqual([{ year: 1, size: 1, progress: [0, 0, 0, 0, 0] }, 1])
    const state = farm({ ...LAST_DAY, year: MAX_YEAR })
    const goals = currentGoals(state)
    state.goals.progress = amounts(goals)
    night(state)
    expect([state.year, state.goals.progress, currentGoals(state)]).toEqual([MAX_YEAR, [0, 0, 0, 0, 0], goals])
  })
})

describe('determinism (LG-AC-22 for this feature)', () => {
  const BEDTIME = 1000
  const DAYS = 29

  /** Two players till, plant and water on some days and sleep, over a year's end. */
  function yearLog(): { log: Intent[]; until: number } {
    const log: Intent[] = [
      { type: 'join', t: 0, playerId: 'ana', name: 'Ana', record: null },
      { type: 'join', t: 0, playerId: 'bo', name: 'Bo', record: null },
    ]
    for (let day = 0; day < DAYS; day++) {
      const start = day * (BEDTIME + TICK_MS)
      for (const [playerId, tx] of [['ana', 4], ['bo', 6]] as const) {
        ;[0, 2, 1].forEach((slot, i) => {
          log.push({ type: 'selectSlot', t: start + 10 + 200 * i, playerId, slot }, { type: 'useItem', t: start + 10 + 200 * i, playerId, tx, ty: 6 })
        })
        log.push({ type: 'sleep', t: start + BEDTIME, playerId })
        if (day === DAYS - 1) log.push({ type: 'wearCoat', t: start + 20, playerId, colour: 'own' }, { type: 'paintHouse', t: start + 20, playerId, colour: 'plain' })
      }
    }
    return { log: log.sort((a, b) => a.t - b.t), until: DAYS * (BEDTIME + TICK_MS) }
  }

  it("the same log gives the same farm and events over a year's end, and both players' work counts into one goal", () => {
    const seed = Array.from({ length: 200 }, (_, i) => i).find((s) => {
      const goal = yearGoalsOf(s, 1, 1, S)[3]
      return goal?.kind === 'work' && goal.field === 'watered'
    })
    if (seed === undefined) throw new Error('no such seed')
    const { log, until } = yearLog()
    const [a, b] = [replay(seed, log, until), replay(seed, log, until)]
    expect([hashState(b.state), b.events]).toEqual([hashState(a.state), a.events])
    expect([a.state.year, a.state.goals.size]).toEqual([2, 2])
    const [ended] = eventsOfType(a.events, 'dayEnded').flatMap(({ yearEnd }) => (yearEnd === null ? [] : [yearEnd]))
    const watered = ended?.tallies.map((row) => row.watered) ?? []
    expect(watered.every((n) => n > 0)).toBe(true)
    expect(ended?.progress[3]).toBe(watered[0]! + watered[1]!)
    expect(eventTypes(a.events).filter((type) => type === 'housePainted')).toHaveLength(2)
  })

  it('one long step and many short ones agree on a night that finishes goals and the year', () => {
    const state = farm({ ...LAST_DAY, clockMs: MS_PER_DAY - 1000 })
    addPlayer(state, 'p2')
    state.stamps = 2
    state.goals.progress = [11, 0, 0, 0, 0]
    state.bin = [{ item: 'flarecurl', count: 3 }]
    const log: Intent[] = [{ type: 'paintHouse', t: 500, playerId: 'p2', colour: 'meadow' }, { type: 'wearCoat', t: 1500, playerId: 'p2', colour: 'rust' }]
    const other = cloneState(state)
    const once = advance(state, log, 2000)
    const steps: GameEvent[] = []
    for (let t = 100; t <= 2000; t += 100) steps.push(...advance(other, log.filter((i) => i.t >= t - 100 && i.t < t), t))
    expect([steps, hashState(other)]).toEqual([once, hashState(state)])
    expect([state.stamps, state.house, state.players.p1?.coat, state.players.p2?.coat]).toEqual([3, 'meadow', 'own', 'rust'])
  })
})

describe('with YEAR_GOALS_ON off', () => {
  it('nothing counts, nothing is announced and the goals stay as they are', () => {
    flags.goals = false
    const state = farm(LAST_DAY)
    state.goals = { size: 2, progress: Array.from({ length: GOALS_PER_YEAR }, () => 1) }
    state.players.p1!.today = { ...state.players.p1!.today, tended: 99, earned: 99_999 }
    state.bin = [{ item: 'flarecurl', count: 99, rarity: 'rare' }]
    const events: GameEvent[] = []
    bookItem(state, 'flarecurl', 'rare', 99, 0, events)
    events.push(...night(state))
    expect([state.goals, state.stamps]).toEqual([{ size: 2, progress: [1, 1, 1, 1, 1] }, 0])
    expect(eventTypes(events)).toEqual(['orderDone', 'dayEnded', 'seasonChanged'])
    expect(eventsOfType(events, 'dayEnded')[0]?.yearEnd).toBeNull()
  })

  it('the goals draw from their own stream: neither the board nor `state.rng` notices', () => {
    const state = farm()
    const before = [hashState(state), JSON.stringify(currentBoard(state))]
    currentGoals(state)
    countWork(state, 0, [])
    expect([hashState(state), JSON.stringify(currentBoard(state))]).toEqual(before)
  })
})
