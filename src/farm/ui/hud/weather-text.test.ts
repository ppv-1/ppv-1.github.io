import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../engine/index.ts'
import { makeState } from '../../engine/test-helpers.ts'
import { hasFrame } from '../panels/icon-frame.ts'
import { weatherNote, weatherOf, weatherView } from './weather-text.ts'

// Seed 1 starts clear, storm, rain, rain, clear (almanac.md rule 2.4).
const words = (state: Parameters<typeof weatherOf>[0]) => {
  const view = weatherOf(state)
  return view === null ? null : [view.today.word, view.tomorrow.word]
}

describe('weatherOf', () => {
  it('gives the words of today and tomorrow, and the forecast is the next day', () => {
    expect(words(makeState({ seed: 1, day: 1 }))).toEqual(['Clear', 'Storm'])
    expect(words(makeState({ seed: 1, day: 2 }))).toEqual(['Storm', 'Rain'])
    expect(words(makeState({ seed: 1, day: 3 }))).toEqual(['Rain', 'Rain'])
  })

  it('names the forecast by the season of tomorrow', () => {
    // Seed 296: rain on day index 21, which is winter 1.
    expect(words(makeState({ seed: 296, season: 'autumn', day: 7 }))?.[1]).toBe('Snow')
    expect(words(makeState({ seed: 296, season: 'winter', day: 1 }))?.[0]).toBe('Snow')
  })

  it('is null with weather off', () => {
    expect(weatherOf(makeState({ seed: 1, day: 2, settings: { ...DEFAULT_SETTINGS, weather: 'off' } }))).toBeNull()
  })
})

describe('weatherView and weatherNote', () => {
  it('has a sheet icon for each kind', () => {
    for (const kind of ['clear', 'rain', 'storm', 'bright', 'frost'] as const) expect(hasFrame(weatherView(kind, 'spring').icon)).toBe(true)
    expect(weatherView('rain', 'winter')).toEqual({ kind: 'rain', word: 'Snow', icon: 'icon.weather.snow' })
    expect(hasFrame('icon.weather.snow')).toBe(true)
  })

  it('says what the day does, with the engine numbers', () => {
    expect(weatherNote('clear', 'spring')).toBe('Clear today. Dry plots need the Watering can.')
    expect(weatherNote('rain', 'spring')).toBe('Rain today. Every plot is watered.')
    expect(weatherNote('rain', 'winter')).toBe('Snow today. Every plot is watered.')
    expect(weatherNote('storm', 'summer')).toBe('Storm today. Every plot is watered, and crops grow 2 days tonight.')
    expect(weatherNote('bright', 'summer')).toBe('Bright today. Each harvest has a 30 % chance of one extra item.')
    expect(weatherNote('frost', 'winter')).toBe('Frost today. Channels are frozen and water nothing. Dry plots need the Watering can.')
  })
})
