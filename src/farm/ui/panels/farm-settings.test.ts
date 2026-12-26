import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, isWorldSettings, SETTING_VALUES, STARTING_GOLD_CHOICES } from '../../engine/index.ts'
import { applyPreset, choiceRows, DEFAULT_CHOICE, PRESETS, presetOf, setChoice, settingFacts } from './farm-settings.ts'
import type { NewFarmChoice, PresetId } from './farm-settings.ts'

/** Almanac.md rule 14.8b, without the recap. */
const EXPECTED: Record<PresetId, object> = {
  standard: { dayMinutes: 8, seasonDays: 7, weather: 'full', orders: 'normal', energy: 150, moveSpeed: 'normal', rarity: 'normal', overgrowth: 'light' },
  relaxed: { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'easy', energy: 150, moveSpeed: 'brisk', rarity: 'lucky', overgrowth: 'light' },
  challenge: { dayMinutes: 6, seasonDays: 7, weather: 'full', orders: 'hard', energy: 100, moveSpeed: 'normal', rarity: 'normal', overgrowth: 'wild' },
}
const GOLD: Record<PresetId, number> = { standard: 150, relaxed: 500, challenge: 150 }
const IDS: PresetId[] = ['standard', 'relaxed', 'challenge']

describe('presets (AL-AC-37)', () => {
  it('starts on the defaults, which are Standard', () => {
    expect(DEFAULT_CHOICE).toEqual({ settings: DEFAULT_SETTINGS, startingGold: 150 })
    expect(presetOf(DEFAULT_CHOICE)).toBe('standard')
  })

  it('fills every row and the gold, and leaves the recap alone', () => {
    const quiet: NewFarmChoice = setChoice(DEFAULT_CHOICE, 'recap', 'off')
    for (const id of IDS) {
      const made = applyPreset(quiet, id)
      expect(made).toEqual({ settings: { ...EXPECTED[id], recap: 'off' }, startingGold: GOLD[id] })
      expect(presetOf(made)).toBe(id)
      expect(isWorldSettings(made.settings)).toBe(true)
    }
    expect(PRESETS.map((p) => p.label)).toEqual(['Standard', 'Relaxed', 'Challenge'])
    expect(quiet.settings.dayMinutes).toBe(8)
  })

  it('a changed row or gold is custom, a changed recap is not, and changing back names the preset again', () => {
    for (const row of choiceRows(DEFAULT_CHOICE, true)) {
      const other = row.options.find((o) => !o.checked)
      if (other === undefined) throw new Error(row.key)
      const changed = setChoice(DEFAULT_CHOICE, row.key, other.value)
      expect(presetOf(changed), row.key).toBe(row.key === 'recap' ? 'standard' : 'custom')
      const before = row.options.find((o) => o.checked)
      expect(setChoice(changed, row.key, before?.value ?? '')).toEqual(DEFAULT_CHOICE)
    }
  })
})

describe('choiceRows', () => {
  it('has one row per setting in the order of rule 14.1, then the gold; the recap only when asked', () => {
    const rows = choiceRows(DEFAULT_CHOICE, true)
    expect(rows.map((r) => r.label)).toEqual(['Day length', 'Season length', 'Weather', 'Season orders', 'Energy', 'Co-op recap', 'Move speed', 'Rare crops', 'Starting gold'])
    expect(choiceRows(DEFAULT_CHOICE, false).map((r) => r.key)).toEqual(rows.map((r) => r.key).filter((k) => k !== 'recap'))
  })

  it('offers every listed value once, with exactly one checked', () => {
    for (const row of choiceRows(applyPreset(DEFAULT_CHOICE, 'relaxed'), true)) {
      const values = row.key === 'startingGold' ? STARTING_GOLD_CHOICES : SETTING_VALUES[row.key]
      expect(row.options.map((o) => o.value)).toEqual(values.map(String))
      expect(row.options.filter((o) => o.checked)).toHaveLength(1)
    }
  })

  it('says what each choice does, with numbers from the engine', () => {
    const help = (choice: NewFarmChoice, key: string) => choiceRows(choice, true).find((r) => r.key === key)?.help
    const speeds = SETTING_VALUES.moveSpeed.map((v) => help(setChoice(DEFAULT_CHOICE, 'moveSpeed', v), 'moveSpeed'))
    expect(speeds.map((t) => /[\d.]+/.exec(t ?? '')?.[0])).toEqual(['2.5', '4', '5', '7.7'])
    expect(help(DEFAULT_CHOICE, 'energy')).toContain('150')
    expect(help(setChoice(DEFAULT_CHOICE, 'orders', 'hard'), 'orders')).toMatch(/one player/i)
    for (const preset of IDS) {
      for (const row of choiceRows(applyPreset(DEFAULT_CHOICE, preset), true)) expect(row.help).not.toMatch(/[!\u2014]|undefined/)
    }
  })
})

describe('settingFacts (rule 14.9)', () => {
  it('lists the nine settings as words, without the starting gold', () => {
    const { settings } = applyPreset(DEFAULT_CHOICE, 'relaxed')
    expect(settingFacts(settings)).toEqual([
      { label: 'Day length', value: '12 min' },
      { label: 'Season length', value: '14 days' },
      { label: 'Weather', value: 'Gentle' },
      { label: 'Season orders', value: 'Easy' },
      { label: 'Energy', value: '150' },
      { label: 'Co-op recap', value: 'Full' },
      { label: 'Move speed', value: 'Brisk' },
      { label: 'Rare crops', value: 'Lucky' },
      { label: 'Overgrowth', value: 'Light' }, // clearing.md rule 10.7
    ])
  })
})
