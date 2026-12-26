import { describe, expect, it } from 'vitest'
import { currentGoals, DEFAULT_SETTINGS, MAP_W, yearGoalsOf } from '../../engine/index.ts'
import type { DayEndedEvent, GameEvent, OrderDoneEvent, Season, YearGoal } from '../../engine/index.ts'
import { addAbsent, addPlayer, makeState, setCrop } from '../../engine/test-helpers.ts'
import { summarize } from './summarize.ts'

const label = (season: Season, day: number, year: number): string => `${season} ${day} y${year}`
const T = 480000

function dayEnded(over: Partial<DayEndedEvent> = {}): DayEndedEvent {
  return { type: 'dayEnded', t: T, earnings: 0, breakdown: [], passedOut: [], forced: false, year: 1, season: 'spring', day: 2, weather: 'clear', paidBack: 0, tallies: [], seasonTallies: null, unfed: 0, skillUps: [], yearEnd: null, ...over }
}

describe('summarize (FU-AC-35)', () => {
  it('names the rarity of a line, so two lines of one item stay apart (almanac.md rule 15.11)', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    const events: GameEvent[] = [dayEnded({ earnings: 250, breakdown: [{ item: 'dewbulb', count: 1, gold: 50 }, { item: 'dewbulb', count: 1, gold: 200, rarity: 'epic' }] })]
    const lines = summarize(events, state, 'p1', label)?.lines
    expect(lines?.map((l) => [l.name, l.rarity])).toEqual([['Dewbulb', 'common'], ['Epic Dewbulb', 'epic']])
  })

  it('says first how many animals went hungry (stock.md rule 15.7)', () => {
    const hungry = (unfed: number) => summarize([dayEnded({ unfed })], makeState(), 'p1', label)?.hungryText
    expect([0, 1, 2].map(hungry)).toEqual([null, '1 animal went hungry. Fill the trough.', '2 animals went hungry. Fill the trough.'])
  })

  it('names the year goals finished that night, also those of the year that just ended (ledger.md rule 8.6)', () => {
    const state = makeState({ year: 2 })
    const lines = (ended: Partial<DayEndedEvent>, t = T) => summarize([{ type: 'goalDone', t, goal: 4, stamps: 1 }, dayEnded(ended)], state, 'p1', label)?.goalLines
    const earn = (goals: YearGoal[]) => `Year goal done: earn ${goals[4]?.amount} gold.`
    expect(lines({})).toEqual([earn(currentGoals(state))])
    expect(lines({ yearEnd: { year: 1, size: 3, progress: [0, 0, 0, 0, 0], tallies: [] } })).toEqual([earn(yearGoalsOf(state.seed, 1, 3, state.settings))])
    // One finished during the day had its own notice.
    expect(lines({}, T - 10)).toEqual([])
  })

  it('builds the breakdown, total, date label and button', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    const events: GameEvent[] = [
      { type: 'slept', t: T - 10, playerId: 'p1' },
      dayEnded({ earnings: 170, breakdown: [{ item: 'dewbulb', count: 2, gold: 100 }, { item: 'brindlehusk', count: 1, gold: 70 }], day: 3 }),
    ]
    expect(summarize(events, state, 'p1', label)).toEqual({
      hungryText: null,
      machinesText: null,
      lines: [
        { item: 'dewbulb', rarity: 'common', name: 'Dewbulb', count: 2, gold: 100 },
        { item: 'brindlehusk', rarity: 'common', name: 'Brindlehusk', count: 1, gold: 70 },
      ],
      total: 170,
      forced: false,
      passedOut: [],
      dateLabel: 'spring 3 y1',
      seasonNote: null,
      lastDayNote: null,
      weatherNote: 'Clear today. Dry plots need the Watering can.',
      witheredCount: 0,
      day: 3,
      orderLines: [],
      recap: null,
      seasonRecap: null,
      paidBack: 0,
      goalLines: [],
      skillUps: [],
      yearEnd: null,
      buttonText: 'Start Spring 3',
    })
  })

  it('lists who passed out, the local player first', () => {
    const state = makeState()
    addPlayer(state, 'a', { name: 'Ada' })
    addPlayer(state, 'me', { name: 'Me' })
    addAbsent(state, 'z', { name: 'Zed' })
    const summary = summarize([dayEnded({ forced: true, passedOut: ['a', 'me', 'z'] })], state, 'me', label)
    expect(summary?.passedOut).toEqual(['You passed out. You start with 50 energy.', 'Ada passed out.', 'Zed passed out.'])
    expect(summary?.forced).toBe(true)
  })

  it("gives half of the farm's own energy after passing out", () => {
    const state = makeState({ settings: { energy: 150 } })
    addPlayer(state, 'me')
    expect(summarize([dayEnded({ forced: true, passedOut: ['me'] })], state, 'me', label)?.passedOut).toEqual(['You passed out. You start with 75 energy.'])
  })

  it('adds the season note with the withered count', () => {
    const state = makeState({ season: 'summer' })
    setCrop(state, 10, 6, { kind: 'dewbulb', withered: true })
    setCrop(state, 11, 6, { kind: 'dewbulb', withered: true })
    setCrop(state, 12, 6, { kind: 'sunpod', withered: true })
    const tiles = [6 * MAP_W + 10, 6 * MAP_W + 11, 6 * MAP_W + 12]
    const events: GameEvent[] = [
      dayEnded({ season: 'summer', day: 1 }),
      { type: 'seasonChanged', t: T, season: 'summer', year: 1 },
      { type: 'withered', t: T, tiles },
    ]
    const summary = summarize(events, state, 'p1', label)
    expect(summary?.seasonNote).toBe('Summer begins. 3 crops withered: Dewbulb, Sunpod.')
    expect(summary?.witheredCount).toBe(3)
    expect(summary?.dateLabel).toBe('summer 1 y1')
    expect(summary?.buttonText).toBe('Start Summer 1')
    expect(summarize(events.slice(0, 2), state, 'p1', label)?.seasonNote).toBe('Summer begins.')
    const one: GameEvent[] = [events[0] as GameEvent, events[1] as GameEvent, { type: 'withered', t: T, tiles: [6 * MAP_W + 12] }]
    expect(summarize(one, state, 'p1', label)?.seasonNote).toBe('Summer begins. 1 crop withered: Sunpod.')
  })

  it('uses the last dayEnded and ignores later-tick events; null without one', () => {
    const state = makeState()
    const events: GameEvent[] = [
      dayEnded({ day: 2 }),
      dayEnded({ t: T * 2, day: 3 }),
      { type: 'withered', t: T * 2 + 10, tiles: [1] },
    ]
    const summary = summarize(events, state, 'p1', label)
    expect(summary?.day).toBe(3)
    expect(summary?.witheredCount).toBe(0)
    expect(summarize([], state, 'p1', label)).toBeNull()
  })
})

describe('season orders of the night (AL-AC-25)', () => {
  const done = (over: Partial<OrderDoneEvent> = {}): OrderDoneEvent => ({ type: 'orderDone', t: T, order: 4, reward: 100, ribbon: false, ...over })

  it('lists the order of that night, not one finished by day', () => {
    const events: GameEvent[] = [done({ t: T - 10, order: 3, reward: 150 }), done(), dayEnded()]
    expect(summarize(events, makeState(), 'p1', label)?.orderLines).toEqual([{ text: 'Order done: big shipping day', gold: 100 }])
  })

  it('adds the ribbon of the season that ended, then the gold paid back', () => {
    const summer: GameEvent[] = [dayEnded({ season: 'summer', day: 1, paidBack: 250 }), { type: 'seasonChanged', t: T, season: 'summer', year: 1 }]
    const state = makeState({ season: 'summer' })
    expect(summarize([done({ ribbon: true }), ...summer], state, 'p1', label)?.orderLines).toEqual([
      { text: 'Order done: big shipping day', gold: 100 },
      { text: 'All orders done. Spring ribbon earned.', gold: null },
    ])
    expect(summarize([done({ ribbon: true }), dayEnded({ day: 4 })], makeState(), 'p1', label)?.orderLines[1]?.text).toBe('All orders done. Spring ribbon earned.')
  })
})

describe('weatherNote (almanac.md rule 9.5d)', () => {
  it('reads the new day from the event, as snow in winter, and is null with weather off', () => {
    const note = (over: Partial<DayEndedEvent>, state = makeState()) => summarize([dayEnded(over)], state, 'p1', label)?.weatherNote
    expect(note({ weather: 'rain' })).toBe('Rain today. Every plot is watered.')
    expect(note({ weather: 'rain', season: 'winter' })).toBe('Snow today. Every plot is watered.')
    expect(note({ weather: 'clear' }, makeState({ settings: { ...DEFAULT_SETTINGS, weather: 'off' } }))).toBeNull()
  })
})

describe('lastDayNote (FU-AC-60)', () => {
  it('AL-AC-25 has the day and season recaps in co-op only, as the setting allows', () => {
    const row = (playerId: string, earned: number) => ({ playerId, name: playerId, earned, tilled: 0, planted: 0, watered: 1, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 })
    const idle = { playerId: 'c', name: 'c', earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }
    const events = [dayEnded({ season: 'summer', day: 1, paidBack: 40, tallies: [row('a', 10), row('b', 30)], seasonTallies: [row('a', 90), row('b', 30), idle] }), { type: 'seasonChanged', t: T, season: 'summer', year: 1 }] satisfies GameEvent[]
    const full = summarize(events, makeState({ season: 'summer' }), 'a', label, true)
    expect(full?.recap?.lines.map((l) => [l.name, l.title])).toEqual([['b', 'top'], ['a', 'lightest']])
    expect(full?.seasonRecap?.heading).toBe('Spring recap')
    expect(full?.seasonRecap?.recap.lines.map((l) => [l.name, l.title])).toEqual([['a', 'top'], ['b', 'lightest'], ['c', null]])
    expect(full?.seasonRecap?.recap.lines[2]?.note).toBe('Took the season off')
    expect(full?.paidBack).toBe(40)
    expect(summarize(events, makeState({ season: 'summer' }), 'a', label)).toMatchObject({ recap: null, seasonRecap: null, paidBack: 40 })
    expect(summarize(events, makeState({ season: 'summer', settings: { recap: 'off' } }), 'a', label, true)).toMatchObject({ recap: null, seasonRecap: null })
    expect(summarize(events, makeState({ season: 'summer', settings: { recap: 'topOnly' } }), 'a', label, true)?.recap?.lines.map((l) => l.title)).toEqual(['top', null])
  })

  it('is null before the last day of the season', () => {
    expect(summarize([dayEnded({ day: 6 })], makeState(), 'p1', label)?.lastDayNote).toBeNull()
  })

  it('comes on day 14 and not on day 7 of a 14-day season', () => {
    const long = makeState({ settings: { seasonDays: 14 } })
    expect(summarize([dayEnded({ day: 7 })], long, 'p1', label)?.lastDayNote).toBeNull()
    expect(summarize([dayEnded({ day: 14 })], long, 'p1', label)?.lastDayNote).toContain('Last day of spring.')
  })

  it('warns on the last day and names planted crops that do not grow next season', () => {
    const state = makeState()
    setCrop(state, 10, 6, { kind: 'dewbulb' })
    setCrop(state, 11, 6, { kind: 'sunpod' })
    setCrop(state, 12, 6, { kind: 'dewbulb', withered: true })
    expect(summarize([dayEnded({ day: 7 })], state, 'p1', label)?.lastDayNote).toBe(
      'Last day of spring. Crops that do not grow in summer wither tonight. At risk: Dewbulb.',
    )
    expect(summarize([dayEnded({ day: 7 })], makeState(), 'p1', label)?.lastDayNote).toBe(
      'Last day of spring. Crops that do not grow in summer wither tonight.',
    )
  })
})
