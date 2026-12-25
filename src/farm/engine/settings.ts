// World settings: the shape check, the copy and the numbers that follow from them (specs/farm/almanac.md rule 14).
// Depends on: constants, skills (perkCount).
import { DAY_LENGTH_MINUTES, MOVE_SPEED_UNITS, RUN_SPEED_UNITS, SETTING_VALUES, SKILL_SPEED } from './constants.ts'
import { perkCount } from './skills.ts'
import type { FarmState, WorldSettings } from './types.ts'

const MS_PER_REAL_MINUTE = 60000

/** Rule 14.10: an object whose nine own fields all hold a listed value. Extra fields are allowed; `copySettings` drops them. */
export function isWorldSettings(value: unknown): value is WorldSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const fields = value as Record<string, unknown>
  return Object.entries(SETTING_VALUES).every(
    ([key, allowed]) => Object.hasOwn(fields, key) && (allowed as readonly unknown[]).includes(fields[key]),
  )
}

/** A new object with the nine fields only. Pure. */
export function copySettings(settings: Readonly<WorldSettings>): WorldSettings {
  const { dayMinutes, seasonDays, weather, orders, energy, recap, moveSpeed, rarity, overgrowth } = settings
  return { dayMinutes, seasonDays, weather, orders, energy, recap, moveSpeed, rarity, overgrowth }
}

/** Rule 14.4: 360000, 480000, 720000 or 960000; a multiple of TICK_MS. Pure. */
export function msPerDay(settings: Readonly<WorldSettings>): number {
  return settings.dayMinutes * MS_PER_REAL_MINUTE
}

/** Rule 14.4: 300, 400, 600 or 800. Pure. */
export function msPerGameMinute(settings: Readonly<WorldSettings>): number {
  return msPerDay(settings) / DAY_LENGTH_MINUTES
}

/**
 * Rule 14.13: units per tick, walking or running. ledger.md rule 2.4: with the speed perks of `skills`, never above `fast`. Leave `skills` out only
 * for a farm that does not exist yet. Pure.
 */
export function moveSpeedUnits(settings: Readonly<WorldSettings>, run = false, skills?: FarmState['skills']): number {
  const base = (run ? RUN_SPEED_UNITS : MOVE_SPEED_UNITS)[settings.moveSpeed]
  return skills === undefined ? base : Math.min(base + SKILL_SPEED * perkCount({ skills }, 'speed'), MOVE_SPEED_UNITS.fast)
}
