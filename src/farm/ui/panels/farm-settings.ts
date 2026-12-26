// The choices of the World settings sheet and their texts (specs/farm/almanac.md rule 14). Pure. Numbers come from the
// engine, so a text cannot drift from the rule it describes.
import { DEFAULT_SETTINGS, moveSpeedUnits, OVERGROWTH_ON, SEASONS, SETTING_VALUES, STARTING_GOLD, STARTING_GOLD_CHOICES, TICK_MS, UNITS_PER_TILE, YEAR_GOALS_ON } from '../../engine/index.ts'
import type { WorldSettings } from '../../engine/index.ts'

const MS_PER_SECOND = 1000

/** What a new farm is made with. */
export interface NewFarmChoice {
  settings: WorldSettings
  startingGold: number
}

export const DEFAULT_CHOICE: Readonly<NewFarmChoice> = { settings: DEFAULT_SETTINGS, startingGold: STARTING_GOLD }

export type PresetId = 'standard' | 'relaxed' | 'challenge'

interface Preset {
  id: PresetId
  label: string
  help: string
  /** All but the recap, which presets leave alone (rule 14.8b). */ settings: Omit<WorldSettings, 'recap'>
  startingGold: number
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'standard',
    label: 'Standard',
    help: 'The usual pace.',
    settings: DEFAULT_SETTINGS,
    startingGold: STARTING_GOLD,
  },
  {
    id: 'relaxed',
    label: 'Relaxed',
    help: 'Longer days and seasons, easier orders, more energy and gold.',
    settings: { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'easy', energy: 150, moveSpeed: 'brisk', rarity: 'lucky', overgrowth: 'light' },
    startingGold: 500,
  },
  {
    id: 'challenge',
    label: 'Challenge',
    help: 'Shorter days and harder orders.',
    settings: { dayMinutes: 6, seasonDays: 7, weather: 'full', orders: 'hard', energy: 100, moveSpeed: 'normal', rarity: 'normal', overgrowth: 'wild' },
    startingGold: 150,
  },
]
export const CUSTOM_HELP = 'Custom: your own mix of the choices below.'

export function applyPreset(choice: NewFarmChoice, id: PresetId): NewFarmChoice {
  const preset = PRESETS.find((p) => p.id === id)
  if (preset === undefined) return choice
  return { settings: { ...preset.settings, recap: choice.settings.recap }, startingGold: preset.startingGold }
}

export function presetOf(choice: NewFarmChoice): PresetId | 'custom' {
  const match = PRESETS.find((p) => {
    const made = applyPreset(choice, p.id)
    return made.startingGold === choice.startingGold && SETTING_KEYS.every((key) => made.settings[key] === choice.settings[key])
  })
  return match?.id ?? 'custom'
}

export type ChoiceKey = keyof WorldSettings | 'startingGold'

const SETTING_KEYS = Object.keys(SETTING_VALUES) as (keyof WorldSettings)[]

const LABELS: Readonly<Record<ChoiceKey, string>> = {
  dayMinutes: 'Day length',
  seasonDays: 'Season length',
  weather: 'Weather',
  orders: 'Season orders',
  energy: 'Energy',
  recap: 'Co-op recap',
  moveSpeed: 'Move speed',
  rarity: 'Rare crops',
  overgrowth: 'Overgrowth',
  startingGold: 'Starting gold',
}

const WEATHER_HELP: Readonly<Record<WorldSettings['weather'], string>> = {
  off: 'Every day is clear, with no forecast.',
  gentle: 'Rain, storms and bright days, but no frost.',
  full: 'Rain, storms, bright days and frost.',
}
const ORDERS_HELP: Readonly<Record<WorldSettings['orders'], string>> = {
  off: `The quest board stays empty.${YEAR_GOALS_ON ? ' No year goals either, so this farm never earns a house colour or a farmer coat.' : ''}`,
  easy: 'Half the usual amounts, for smaller rewards.',
  normal: 'Five goals each season, sized for your farm.',
  hard: 'Bigger orders. One player may not finish the first spring.',
}
const RECAP_HELP: Readonly<Record<WorldSettings['recap'], string>> = {
  off: 'Mornings do not compare the players.',
  topOnly: 'Mornings name the top earner, but not the lowest.',
  full: 'Mornings name who earned the most and the least.',
}
const RARITY_HELP: Readonly<Record<WorldSettings['rarity'], string>> = {
  off: 'Every crop is common.',
  normal: 'Some crops ripen rare and sell for more.',
  lucky: 'Rare crops come up more often.',
}
const OVERGROWTH_HELP: Readonly<Record<WorldSettings['overgrowth'], string>> = {
  off: 'Open land. Only seed mounds to find.',
  light: 'A few weeds at home, and new land to clear.',
  wild: 'Thick growth, and weeds return faster.',
}

/** A step ends on a tick, so `fast` is 7.7 tiles a second and not 8 (rule 14.13). */
function tilesPerSecond(settings: WorldSettings): number {
  const msPerTile = Math.ceil(UNITS_PER_TILE / moveSpeedUnits(settings)) * TICK_MS
  return Math.round((MS_PER_SECOND / msPerTile) * 10) / 10
}

function helpOf({ settings, startingGold }: NewFarmChoice, key: ChoiceKey): string {
  switch (key) {
    case 'dayMinutes':
      return `A farm day takes ${settings.dayMinutes} real minutes.`
    case 'seasonDays':
      return `A year is ${settings.seasonDays * SEASONS.length} days. Crops grow at the same pace.`
    case 'weather':
      return WEATHER_HELP[settings.weather]
    case 'orders':
      return ORDERS_HELP[settings.orders]
    case 'energy':
      return `You wake with ${settings.energy} energy to work with.`
    case 'recap':
      return RECAP_HELP[settings.recap]
    case 'moveSpeed':
      return `Everyone walks ${tilesPerSecond(settings)} tiles a second.`
    case 'rarity':
      return RARITY_HELP[settings.rarity]
    case 'overgrowth':
      return OVERGROWTH_HELP[settings.overgrowth]
    case 'startingGold':
      return `The farm starts with ${startingGold} gold.`
  }
}

function valueLabel(key: ChoiceKey, value: string | number): string {
  if (key === 'dayMinutes') return `${value} min`
  if (key === 'seasonDays') return `${value} days`
  if (value === 'topOnly') return 'Top only'
  const text = String(value)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export interface ChoiceRow {
  key: ChoiceKey
  label: string
  /** What the checked choice does. */ help: string
  options: { value: string; label: string; checked: boolean }[]
}

/** One row per setting in the order of rule 14.1, then the starting gold. Overgrowth stands apart (`overgrowthChoices`). */
export function choiceRows(choice: NewFarmChoice, withRecap: boolean): ChoiceRow[] {
  const keys: ChoiceKey[] = [...SETTING_KEYS.filter((key) => key !== 'overgrowth' && (withRecap || key !== 'recap')), 'startingGold']
  return keys.map((key) => {
    const current = key === 'startingGold' ? choice.startingGold : choice.settings[key]
    return {
      key,
      label: LABELS[key],
      help: helpOf(choice, key),
      options: valuesOf(key).map((value) => ({ value: String(value), label: valueLabel(key, value), checked: value === current })),
    }
  })
}

export interface OvergrowthChoice {
  value: WorldSettings['overgrowth']
  label: string
  text: string
  checked: boolean
}

/** The three pictures on the ticket (clearing.md rule 10.7b); null until overgrowth is released. Change it with `setChoice`. */
export function overgrowthChoices({ settings }: NewFarmChoice): OvergrowthChoice[] | null {
  if (!OVERGROWTH_ON) return null
  return SETTING_VALUES.overgrowth.map((value) => ({
    value,
    label: valueLabel('overgrowth', value),
    text: OVERGROWTH_HELP[value],
    checked: value === settings.overgrowth,
  }))
}

function valuesOf(key: ChoiceKey): readonly (string | number)[] {
  return key === 'startingGold' ? STARTING_GOLD_CHOICES : SETTING_VALUES[key]
}

/** `value` is an option value of `choiceRows`; one that is not on the list changes nothing. */
export function setChoice(choice: NewFarmChoice, key: ChoiceKey, value: string): NewFarmChoice {
  const picked = valuesOf(key).find((v) => String(v) === value)
  if (picked === undefined) return choice
  if (key === 'startingGold') return { ...choice, startingGold: Number(picked) }
  return { ...choice, settings: { ...choice.settings, [key]: picked } }
}

/** Rule 14.9: the farm's settings as words for the pause sheet. */
export function settingFacts(settings: WorldSettings): { label: string; value: string }[] {
  return SETTING_KEYS.filter((key) => OVERGROWTH_ON || key !== 'overgrowth').map((key) => ({ label: LABELS[key], value: valueLabel(key, settings[key]) }))
}
