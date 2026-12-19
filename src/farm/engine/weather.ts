// Weather as a pure function of seed and date (specs/farm/almanac.md rules 2 and 14.2).
import { SEASONS, WEATHER_CHANCES, WEATHER_SALT, WEATHERS } from './constants.ts'
import type { FarmDate } from './clock.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { FarmState, Weather, WorldSettings } from './types.ts'

const PERCENT = 100

/** Definitions: `(year - 1) * 4 + position of the season`. */
export function seasonIndexOf(date: FarmDate): number {
  return (date.year - 1) * SEASONS.length + SEASONS.indexOf(date.season)
}

/** Definitions: `seasonIndex * seasonDays + day - 1`. Spring 1 of year 1 is 0. */
export function dayIndexOf(date: FarmDate, settings: Pick<WorldSettings, 'seasonDays'>): number {
  return seasonIndexOf(date) * settings.seasonDays + date.day - 1
}

/** Rule 2.1 and 14.2: day index 0 is clear; `off` is always clear; `gentle` turns frost into clear. */
export function weatherOn(seed: number, dayIndex: number, settings: Pick<WorldSettings, 'seasonDays' | 'weather'>): Weather {
  if (dayIndex === 0 || settings.weather === 'off') return 'clear'
  const season = SEASONS[Math.floor(dayIndex / settings.seasonDays) % SEASONS.length] ?? 'spring'
  const r = nextInt(stream(seed, dayIndex, WEATHER_SALT), PERCENT)
  const chances = WEATHER_CHANCES[season]
  let total = 0
  let kind: Weather = 'clear'
  for (let i = 0; i < WEATHERS.length; i++) {
    total += chances[i] ?? 0
    if (total > r) {
      kind = WEATHERS[i] ?? 'clear'
      break
    }
  }
  return kind === 'frost' && settings.weather === 'gentle' ? 'clear' : kind
}

/** Rain (snow in winter) and storm: every plot is watered in the morning and new plots start watered. */
export const isWet = (weather: Weather): boolean => weather === 'rain' || weather === 'storm'

/** Weather of the farm's current day. */
export function weatherToday(state: FarmState): Weather {
  return weatherOn(state.seed, dayIndexOf(state, state.settings), state.settings)
}

/** Rule 2.3: the forecast, always right. */
export function weatherTomorrow(state: FarmState): Weather {
  return weatherOn(state.seed, dayIndexOf(state, state.settings) + 1, state.settings)
}
