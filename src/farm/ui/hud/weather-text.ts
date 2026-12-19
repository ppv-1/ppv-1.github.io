// What the interface says about the weather (specs/farm/almanac.md rules 2, 9.3, 9.5d, 14.2). Pure.
import { BRIGHT_BONUS_PERCENT, ITEM_NAMES, SEASONS, STORM_GROWTH_DAYS, weatherToday, weatherTomorrow } from '../../engine/index.ts'
import type { FarmState, Season, Weather } from '../../engine/index.ts'

export interface WeatherView {
  kind: Weather
  /** "Rain"; rain in winter is "Snow". */ word: string
  /** Atlas frame id. */ icon: string
}

export interface FarmWeather {
  today: WeatherView
  /** The forecast, always right. */ tomorrow: WeatherView
}

export function weatherView(kind: Weather, season: Season): WeatherView {
  const name = kind === 'rain' && season === 'winter' ? 'snow' : kind
  return { kind, word: name.charAt(0).toUpperCase() + name.slice(1), icon: `icon.weather.${name}` }
}

let cachedKey = ''
let cached: FarmWeather | null = null

/** Today and tomorrow; null when the farm has weather off. Cached by date, because the HUD asks each frame. */
export function weatherOf(state: FarmState): FarmWeather | null {
  const { seed, year, season, day, settings } = state
  const key = `${seed}/${year}/${season}/${day}/${settings.seasonDays}/${settings.weather}`
  if (key !== cachedKey) {
    const next = day < settings.seasonDays ? season : (SEASONS[(SEASONS.indexOf(season) + 1) % SEASONS.length] ?? season)
    cached = settings.weather === 'off' ? null : { today: weatherView(weatherToday(state), season), tomorrow: weatherView(weatherTomorrow(state), next) }
    cachedKey = key
  }
  return cached
}

/** Rain, snow and storm water every plot in the morning. */
export const isWet = (kind: Weather): boolean => kind === 'rain' || kind === 'storm'

/** The day summary's last line: the new day's weather and what it does. */
export function weatherNote(kind: Weather, season: Season): string {
  const today = `${weatherView(kind, season).word} today.`
  switch (kind) {
    case 'rain':
      return `${today} Every plot is watered.`
    case 'storm':
      return `${today} Every plot is watered, and crops grow ${STORM_GROWTH_DAYS} days tonight.`
    case 'bright':
      return `${today} Each harvest has a ${BRIGHT_BONUS_PERCENT} % chance of one extra item.`
    case 'clear':
    case 'frost':
      return `${today} Dry plots need the ${ITEM_NAMES.wateringCan}.`
  }
}
