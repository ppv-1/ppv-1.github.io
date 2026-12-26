// Clock reading, calendar step and shop hours (specs/farm/game.md rules 3 and 11.2). Owner: Group A, task FE4.
// Depends on: constants, settings (msPerGameMinute), weather (dayIndexOf).
import {
  DAY_START_MINUTE,
  HOURS_PER_DAY,
  MAX_YEAR,
  MINUTES_PER_HOUR,
  SEASONS,
  SHOP_CLOSE_MINUTE,
  SHOP_OPEN_MINUTE,
} from './constants.ts'
import { msPerGameMinute } from './settings.ts'
import type { Clock, FarmState, Season, WorldSettings } from './types.ts'
import { dayIndexOf } from './weather.ts'

/** The calendar part of FarmState. Not in types.ts (frozen); FarmState satisfies it structurally. */
export interface FarmDate {
  /** Year, >= FIRST_YEAR. */ year: number
  /** Season. */ season: Season
  /** Day of season, 1..`settings.seasonDays`. */ day: number
}

/** Definitions: `DAY_START_MINUTE + floor(clockMs / msPerGameMinute(settings))`, 360..1559. Pure. */
export function dayMinuteOf(clockMs: number, settings: WorldSettings): number {
  return DAY_START_MINUTE + Math.floor(clockMs / msPerGameMinute(settings))
}

/**
 * Rule 3.1: `{ hour: floor(dayMinute / 60) % 24, minute: dayMinute % 60, dayMinute }` from `state.clockMs`.
 * On default settings 0 is 06:00, 400 is 06:01, 144000 is 12:00, 432000 is 00:00, 479600 is 01:59. Reads only.
 */
export function clockOf(state: FarmState): Clock {
  const dayMinute = dayMinuteOf(state.clockMs, state.settings)
  return {
    hour: Math.floor(dayMinute / MINUTES_PER_HOUR) % HOURS_PER_DAY,
    minute: dayMinute % MINUTES_PER_HOUR,
    dayMinute,
  }
}

/** pantry.md rule 5.1: game minutes since 06:00 of the first day, nights included, so each morning is 1440 after the one before. Reads only. */
export function farmMinute(state: Pick<FarmState, 'year' | 'season' | 'day' | 'clockMs' | 'settings'>): number {
  return dayIndexOf(state, state.settings) * MINUTES_PER_HOUR * HOURS_PER_DAY + Math.floor(state.clockMs / msPerGameMinute(state.settings))
}

/** Rule 11.2: `SHOP_OPEN_MINUTE <= dayMinute < SHOP_CLOSE_MINUTE`. Reads only. */
export function isShopOpen(state: FarmState): boolean {
  const dayMinute = dayMinuteOf(state.clockMs, state.settings)
  return dayMinute >= SHOP_OPEN_MINUTE && dayMinute < SHOP_CLOSE_MINUTE
}

/**
 * Rule 3.2: the date after `date`, as a new object: day + 1; after day `settings.seasonDays` comes day 1 of the next
 * season in SEASONS order; after winter comes spring and year + 1, saturating at MAX_YEAR (rule 17.6b). Pure (does not mutate `date`).
 */
export function nextDate(date: FarmDate, settings: WorldSettings): FarmDate {
  if (date.day < settings.seasonDays) return { year: date.year, season: date.season, day: date.day + 1 }
  const next = SEASONS.indexOf(date.season) + 1
  const wraps = next >= SEASONS.length
  const season = SEASONS[wraps ? 0 : next] ?? date.season
  return { year: wraps ? Math.min(MAX_YEAR, date.year + 1) : date.year, season, day: 1 }
}
