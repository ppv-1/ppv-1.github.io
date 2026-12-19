import { describe, expect, it } from 'vitest'
import type { DayEndedEvent, GameEvent, Season } from '../../engine/index.ts'
import { addAbsent, addPlayer, makeState } from '../../engine/test-helpers.ts'
import { summarize } from './summarize.ts'

const label = (season: Season, day: number, year: number): string => `${season} ${day} y${year}`
const T = 480000

function dayEnded(over: Partial<DayEndedEvent> = {}): DayEndedEvent {
  return { type: 'dayEnded', t: T, earnings: 0, breakdown: [], passedOut: [], forced: false, year: 1, season: 'spring', day: 2, ...over }
}

describe('summarize (FU-AC-35)', () => {
  it('builds the breakdown, total, date label and button', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    const events: GameEvent[] = [
      { type: 'slept', t: T - 10, playerId: 'p1' },
      dayEnded({ earnings: 170, breakdown: [{ item: 'dewbulb', count: 2, gold: 100 }, { item: 'brindlehusk', count: 1, gold: 70 }], day: 3 }),
    ]
    expect(summarize(events, state, 'p1', label)).toEqual({
      lines: [
        { item: 'dewbulb', name: 'Dewbulb', count: 2, gold: 100 },
        { item: 'brindlehusk', name: 'Brindlehusk', count: 1, gold: 70 },
      ],
      total: 170,
      forced: false,
      passedOut: [],
      dateLabel: 'spring 3 y1',
      seasonNote: null,
      witheredCount: 0,
      day: 3,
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

  it('adds the season note with the withered count', () => {
    const state = makeState({ season: 'summer' })
    const events: GameEvent[] = [
      dayEnded({ season: 'summer', day: 1 }),
      { type: 'seasonChanged', t: T, season: 'summer', year: 1 },
      { type: 'withered', t: T, tiles: [250, 251, 300] },
    ]
    const summary = summarize(events, state, 'p1', label)
    expect(summary?.seasonNote).toBe('Summer begins. 3 crops withered.')
    expect(summary?.witheredCount).toBe(3)
    expect(summary?.dateLabel).toBe('summer 1 y1')
    expect(summary?.buttonText).toBe('Start Summer 1')
    expect(summarize(events.slice(0, 2), state, 'p1', label)?.seasonNote).toBe('Summer begins.')
    const one: GameEvent[] = [events[0] as GameEvent, events[1] as GameEvent, { type: 'withered', t: T, tiles: [9] }]
    expect(summarize(one, state, 'p1', label)?.seasonNote).toBe('Summer begins. 1 crop withered.')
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
