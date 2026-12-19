// Clock reading, calendar step and shop hours (specs/farm/game.md rules 3 and 11.2). Owner: Group A, task FE4.
// Depends on: constants.
import {
  DAY_START_MINUTE,
  DAYS_PER_SEASON,
  HOURS_PER_DAY,
  MAX_YEAR,
  MINUTES_PER_HOUR,
  MS_PER_GAME_MINUTE,
  SEASONS,
  SHOP_CLOSE_MINUTE,
  SHOP_OPEN_MINUTE,
} from './constants.ts'
import type { Clock, FarmState, Season } from './types.ts'

/** The calendar part of FarmState. Not in types.ts (frozen); FarmState satisfies it structurally. */
export interface FarmDate {
  /** Year, >= FIRST_YEAR. */ year: number
  /** Season. */ season: Season
  /** Day of season, 1..DAYS_PER_SEASON. */ day: number
}

/** Definitions: `DAY_START_MINUTE + floor(clockMs / MS_PER_GAME_MINUTE)`, 360..1559. Pure. */
export function dayMinuteOf(clockMs: number): number {
  return DAY_START_MINUTE + Math.floor(clockMs / MS_PER_GAME_MINUTE)
}

/**
 * Rule 3.1: `{ hour: floor(dayMinute / 60) % 24, minute: dayMinute % 60, dayMinute }` from `state.clockMs`.
 * 0 is 06:00, 400 is 06:01, 144000 is 12:00, 432000 is 00:00, 479600 is 01:59. Reads only.
 */
export function clockOf(state: FarmState): Clock {
  const dayMinute = dayMinuteOf(state.clockMs)
  return {
    hour: Math.floor(dayMinute / MINUTES_PER_HOUR) % HOURS_PER_DAY,
    minute: dayMinute % MINUTES_PER_HOUR,
    dayMinute,
  }
}

/** `state.season`. Reads only. */
export function seasonOf(state: FarmState): Season {
  return state.season
}

/** Rule 11.2: `SHOP_OPEN_MINUTE <= dayMinute < SHOP_CLOSE_MINUTE`. Reads only. */
export function isShopOpen(state: FarmState): boolean {
  const dayMinute = dayMinuteOf(state.clockMs)
  return dayMinute >= SHOP_OPEN_MINUTE && dayMinute < SHOP_CLOSE_MINUTE
}

/**
 * Rule 3.2: the date after `date`, as a new object: day + 1; after day DAYS_PER_SEASON comes day 1 of the next
 * season in SEASONS order; after winter comes spring and year + 1, saturating at MAX_YEAR (rule 17.6b). Pure (does not mutate `date`).
 */
export function nextDate(date: FarmDate): FarmDate {
  if (date.day < DAYS_PER_SEASON) return { year: date.year, season: date.season, day: date.day + 1 }
  const next = SEASONS.indexOf(date.season) + 1
  const wraps = next >= SEASONS.length
  const season = SEASONS[wraps ? 0 : next] ?? date.season
  return { year: wraps ? Math.min(MAX_YEAR, date.year + 1) : date.year, season, day: 1 }
}
