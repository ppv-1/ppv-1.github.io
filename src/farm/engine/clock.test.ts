import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SETTING_VALUES, TICK_MS } from './constants.ts'
import { clockOf, dayMinuteOf, farmMinute, isShopOpen, nextDate } from './clock.ts'
import type { FarmDate } from './clock.ts'
import { advance } from './farm.ts'
import { msPerDay, msPerGameMinute } from './settings.ts'
import { addPlayer, clockMsAt, makeState } from './test-helpers.ts'

describe('clock and calendar (rules 3 and 11.2)', () => {
  it('G-AC-3 clockOf gives 06:00, 06:01, 12:00, 00:00 and 01:59', () => {
    const at = (clockMs: number) => clockOf(makeState({ clockMs }))
    expect(at(0)).toEqual({ hour: 6, minute: 0, dayMinute: 360 })
    expect(at(400)).toEqual({ hour: 6, minute: 1, dayMinute: 361 })
    expect(at(144000)).toEqual({ hour: 12, minute: 0, dayMinute: 720 })
    expect(at(432000)).toEqual({ hour: 0, minute: 0, dayMinute: 1440 })
    expect(at(479600)).toEqual({ hour: 1, minute: 59, dayMinute: 1559 })
    expect(at(399)).toEqual({ hour: 6, minute: 0, dayMinute: 360 })
  })

  it('dayMinuteOf floors to the game minute', () => {
    expect(dayMinuteOf(0, DEFAULT_SETTINGS)).toBe(360)
    expect(dayMinuteOf(790, DEFAULT_SETTINGS)).toBe(361)
    expect(dayMinuteOf(479990, DEFAULT_SETTINGS)).toBe(1559)
  })

  it('isShopOpen: closed at 06:59 and 18:00, open at 07:00 and 17:59', () => {
    const open = (h: number, m: number) => isShopOpen(makeState({ clockMs: clockMsAt(h, m) }))
    expect(open(6, 59)).toBe(false)
    expect(open(7, 0)).toBe(true)
    expect(open(17, 59)).toBe(true)
    expect(open(18, 0)).toBe(false)
    expect(open(6, 0)).toBe(false)
    expect(open(1, 0)).toBe(false)
    expect(isShopOpen(makeState({ clockMs: clockMsAt(7, 0) - 10 }))).toBe(false)
  })

  it('G-AC-5 nextDate: day + 1, day 7 into the next season, winter day 7 into spring of the next year', () => {
    expect(nextDate({ year: 1, season: 'spring', day: 1 }, DEFAULT_SETTINGS)).toEqual({ year: 1, season: 'spring', day: 2 })
    expect(nextDate({ year: 1, season: 'spring', day: 7 }, DEFAULT_SETTINGS)).toEqual({ year: 1, season: 'summer', day: 1 })
    expect(nextDate({ year: 1, season: 'summer', day: 7 }, DEFAULT_SETTINGS)).toEqual({ year: 1, season: 'autumn', day: 1 })
    expect(nextDate({ year: 1, season: 'autumn', day: 7 }, DEFAULT_SETTINGS)).toEqual({ year: 1, season: 'winter', day: 1 })
    expect(nextDate({ year: 1, season: 'winter', day: 7 }, DEFAULT_SETTINGS)).toEqual({ year: 2, season: 'spring', day: 1 })
  })

  it('nextDate does not mutate its input, and accepts a FarmState', () => {
    const d: FarmDate = { year: 3, season: 'winter', day: 7 }
    const n = nextDate(d, DEFAULT_SETTINGS)
    expect(d).toEqual({ year: 3, season: 'winter', day: 7 })
    expect(n).not.toBe(d)
    const s = makeState({ day: 4 })
    expect(nextDate(s, s.settings)).toEqual({ year: 1, season: 'spring', day: 5 })
    expect(s.day).toBe(4)
  })

  it('28 steps from year 1 spring day 1 reach year 2 spring day 1', () => {
    let d: FarmDate = { year: 1, season: 'spring', day: 1 }
    for (let i = 0; i < 28; i++) d = nextDate(d, DEFAULT_SETTINGS)
    expect(d).toEqual({ year: 2, season: 'spring', day: 1 })
  })

  it('AL-AC-32 14-day seasons: day 7 goes on to day 8, day 14 into the next season', () => {
    const long = { ...DEFAULT_SETTINGS, seasonDays: 14 } as const
    expect(nextDate({ year: 1, season: 'spring', day: 7 }, long)).toEqual({ year: 1, season: 'spring', day: 8 })
    expect(nextDate({ year: 1, season: 'winter', day: 14 }, long)).toEqual({ year: 2, season: 'spring', day: 1 })
  })
})

describe('farmMinute (pantry.md rules 5.1 and 5.6, PP-AC-10)', () => {
  it.each(SETTING_VALUES.dayMinutes)('a day of %i minutes: 0 at the start, 1 a game minute, and 1440 a morning after an early sleep and a forced end', (dayMinutes) => {
    const state = makeState({ settings: { dayMinutes } })
    const player = addPlayer(state, 'p1')
    expect(farmMinute(state)).toBe(0)
    advance(state, [], msPerGameMinute(state.settings) - TICK_MS)
    expect(farmMinute(state)).toBe(0)
    advance(state, [], state.time + TICK_MS)
    expect(farmMinute(state)).toBe(1)
    player.asleep = true
    advance(state, [], state.time + TICK_MS)
    expect([state.day, state.clockMs, farmMinute(state)]).toEqual([2, 0, 1440])
    state.clockMs = msPerDay(state.settings) - TICK_MS
    expect(farmMinute(state)).toBe(1440 + 1199)
    advance(state, [], state.time + TICK_MS)
    expect([state.day, state.clockMs, farmMinute(state)]).toEqual([3, 0, 2880])
  })

  it('counts seasons and years by the season length, and holds the example', () => {
    expect(farmMinute(makeState({ day: 4, clockMs: clockMsAt(20, 0) }))).toBe(5160)
    for (const seasonDays of [7, 14] as const) {
      expect(farmMinute(makeState({ season: 'summer', settings: { seasonDays } }))).toBe(seasonDays * 1440)
      expect(farmMinute(makeState({ year: 2, settings: { seasonDays } }))).toBe(4 * seasonDays * 1440)
    }
  })
})
