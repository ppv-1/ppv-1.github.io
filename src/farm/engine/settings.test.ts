import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MS_PER_DAY, MS_PER_GAME_MINUTE, SETTING_VALUES } from './constants.ts'
import { copySettings, isWorldSettings, moveSpeedUnits, msPerDay, msPerGameMinute } from './settings.ts'

describe('world settings (almanac.md rule 14)', () => {
  it('AL-AC-31 isWorldSettings accepts every listed value', () => {
    for (const [key, values] of Object.entries(SETTING_VALUES)) {
      for (const value of values) expect(isWorldSettings({ ...DEFAULT_SETTINGS, [key]: value })).toBe(true)
    }
  })

  it('AL-AC-31 isWorldSettings refuses any other value, a missing field, an inherited field and a non-object', () => {
    for (const key of Object.keys(SETTING_VALUES)) {
      for (const value of [undefined, null, '', 'constructor', 0, 7.5, Number.NaN, [], '8', true]) {
        expect(isWorldSettings({ ...DEFAULT_SETTINGS, [key]: value })).toBe(false)
      }
      expect(isWorldSettings(Object.fromEntries(Object.entries(DEFAULT_SETTINGS).filter(([k]) => k !== key)))).toBe(false)
    }
    for (const value of [undefined, null, 8, 'full', [], Object.create(DEFAULT_SETTINGS)]) expect(isWorldSettings(value)).toBe(false)
  })

  it('overgrowth is off, light or wild, and light by default (clearing.md rule 3.12)', () => {
    expect(SETTING_VALUES.overgrowth).toEqual(['off', 'light', 'wild'])
    expect(DEFAULT_SETTINGS.overgrowth).toBe('light')
    expect(copySettings({ ...DEFAULT_SETTINGS, overgrowth: 'wild' }).overgrowth).toBe('wild')
  })

  it('AL-AC-31 copySettings gives a new object without unknown fields', () => {
    const copy = copySettings({ ...DEFAULT_SETTINGS, extra: 1 } as typeof DEFAULT_SETTINGS)
    expect(copy).toEqual(DEFAULT_SETTINGS)
    expect(copy).not.toBe(DEFAULT_SETTINGS)
  })

  it('gives the rule-14.4 and 14.13 numbers; the defaults equal the old constants', () => {
    const minutes = SETTING_VALUES.dayMinutes.map((dayMinutes) => msPerGameMinute({ ...DEFAULT_SETTINGS, dayMinutes }))
    expect(minutes).toEqual([300, 400, 600, 800])
    expect(msPerGameMinute(DEFAULT_SETTINGS)).toBe(MS_PER_GAME_MINUTE)
    expect(msPerDay(DEFAULT_SETTINGS)).toBe(MS_PER_DAY)
    expect(moveSpeedUnits(DEFAULT_SETTINGS)).toBe(40)
    expect(SETTING_VALUES.moveSpeed.map((moveSpeed) => moveSpeedUnits({ ...DEFAULT_SETTINGS, moveSpeed }))).toEqual([25, 40, 50, 80])
  })
})
