import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SEASONS, WEATHER_CHANCES, WEATHERS } from './constants.ts'
import type { FarmState, Weather, WorldSettings } from './types.ts'
import { dayIndexOf, seasonIndexOf, weatherOn, weatherToday, weatherTomorrow } from './weather.ts'

const S = DEFAULT_SETTINGS

describe('weather', () => {
  it('gives the vector of rule 2.4', () => {
    const got = Array.from({ length: 14 }, (_, i) => weatherOn(1, i, S))
    expect(got).toEqual(['clear', 'storm', 'rain', 'rain', 'clear', 'rain', 'clear', 'rain', 'bright', 'clear', 'bright', 'bright', 'clear', 'storm'])
  })
  it('day 0 is clear for 100 seeds and chances add up to 100', () => {
    for (let s = 0; s < 100; s++) expect(weatherOn(s, 0, S)).toBe('clear')
    for (const season of SEASONS) expect(WEATHER_CHANCES[season].reduce((a, b) => a + b, 0)).toBe(100)
  })
  it('off is always clear; gentle differs only on frost days', () => {
    const off: WorldSettings = { ...S, weather: 'off' }
    const gentle: WorldSettings = { ...S, weather: 'gentle' }
    let frosts = 0
    for (let d = 0; d < 400; d++) {
      expect(weatherOn(3, d, off)).toBe('clear')
      const full = weatherOn(3, d, S)
      const g = weatherOn(3, d, gentle)
      if (full === 'frost') { frosts++; expect(g).toBe('clear') } else expect(g).toBe(full)
    }
    expect(frosts).toBeGreaterThan(0)
  })
  it('never draws frost in spring and uses the season of the day index', () => {
    const seen = new Set<Weather>()
    for (let d = 0; d < 7; d++) seen.add(weatherOn(5, d, S))
    expect(seen.has('frost')).toBe(false)
    expect(WEATHERS).toContain('frost')
  })
  it('indexes days by season length', () => {
    expect(seasonIndexOf({ year: 2, season: 'summer', day: 1 })).toBe(5)
    expect(dayIndexOf({ year: 1, season: 'spring', day: 1 }, S)).toBe(0)
    expect(dayIndexOf({ year: 1, season: 'summer', day: 3 }, S)).toBe(9)
    expect(dayIndexOf({ year: 1, season: 'summer', day: 3 }, { ...S, seasonDays: 14 })).toBe(16)
  })
  it('today and tomorrow read the state', () => {
    const st = { seed: 1, year: 1, season: 'spring', day: 2, settings: S } as unknown as FarmState
    expect(weatherToday(st)).toBe('storm')
    expect(weatherTomorrow(st)).toBe('rain')
  })
})
