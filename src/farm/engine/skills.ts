// The four skill lines and their perks (specs/farm/ledger.md rules 1 and 2). Owner: LG1.
// Every perk goes through `perkCount`, which is 0 while SKILLS_ON is off, so energy, speed, rarity and machine times are then as before.
// Depends on: constants only. settings.ts imports this file, so it must not import settings.ts or anything that does.
import { MACHINES, SKILL_ENERGY, SKILL_LEVELS, SKILL_LINES, SKILL_MACHINE_PERCENT, SKILL_PERKS, SKILL_RARE_PER_MILLE, SKILLS_ON, UPGRADE_ENERGY, UPGRADE_ENERGY_CAP, WORK } from './constants.ts'
import type { SkillPerk } from './constants.ts'
import type { FarmState, MachineId, SkillLevel, SkillLine, SkillUp, Tally } from './types.ts'

const PERCENT = 100
/** Rule 1.1: XP stops here. */
const MAX_XP = SKILL_LEVELS.at(-1) ?? 0

/** Rule 1.1: the level that this much XP gives. Pure. */
export function skillLevel(xp: number): SkillLevel {
  return SKILL_LEVELS.filter((needed) => needed <= xp).length as SkillLevel
}

/** Rule 2.1: the owned perks of one kind, over all lines or in one `line`. Reads only. */
export function perkCount({ skills }: Pick<FarmState, 'skills'>, perk: SkillPerk, line?: SkillLine): number {
  if (!SKILLS_ON) return 0
  const lines = line === undefined ? SKILL_LINES : [line]
  return lines.reduce((sum, l) => sum + SKILL_PERKS[l].slice(0, skillLevel(skills[l])).filter((p) => p === perk).length, 0)
}

/** The last answer of `speedPerks` and the XP it came from. Never state: the four XP values are all that the count depends on. */
let speedOf: FarmState['skills'] = { field: 0, stock: 0, water: 0, workshop: 0 }
let speedCount = 0

/** `perkCount(state, 'speed')`, counted again only when an XP value differs: every tick of a walk asks for it, and XP changes once a night. */
export function speedPerks(skills: Readonly<FarmState['skills']>): number {
  if (!SKILLS_ON) return 0
  if (skills.field !== speedOf.field || skills.stock !== speedOf.stock || skills.water !== speedOf.water || skills.workshop !== speedOf.workshop) {
    speedOf = { ...skills }
    speedCount = perkCount({ skills }, 'speed')
  }
  return speedCount
}

/** almanac.md rule 4.7: the setting plus the bought upgrades, before skills. Reads only. */
export function baseEnergy({ settings, upgrades }: Pick<FarmState, 'settings' | 'upgrades'>): number {
  return Math.min(UPGRADE_ENERGY_CAP, settings.energy + UPGRADE_ENERGY * (upgrades.energy - 1))
}

/** Rule 2.2a: the morning maximum. Use it wherever `settings.energy` was the limit. Reads only. */
export function maxEnergy(state: Pick<FarmState, 'settings' | 'skills' | 'upgrades'>): number {
  return baseEnergy(state) + SKILL_ENERGY * perkCount(state, 'energy')
}

/** Rule 2.3a: the `extra` of `rollRarity` and `rarityAt` for what this line makes. Reads only. */
export function rareExtra(state: Pick<FarmState, 'skills'>, line: SkillLine): number {
  return SKILL_RARE_PER_MILLE * perkCount(state, 'rare', line)
}

/** Rule 2.5: game minutes that a load put in now needs. A running load keeps its own `readyAt`. Reads only. */
export function machineMinutes(state: Pick<FarmState, 'skills'>, kind: MachineId): number {
  return Math.ceil((MACHINES[kind].minutes * (PERCENT - SKILL_MACHINE_PERCENT * perkCount(state, 'machines'))) / PERCENT)
}

/**
 * Rules 1.2 and 1.7: the work of the day that ends, of every record, present or absent, becomes XP; a line stops at the last entry of SKILL_LEVELS.
 * Call it once a night, before the tallies are reset. Returns the levels gained: line order, then rising. MUTATES `state.skills`.
 */
export function addDayXp(state: FarmState): SkillUp[] {
  const { skills } = state
  const records = [...Object.values(state.players), ...Object.values(state.absent)]
  const fields = Object.keys(WORK) as (keyof Tally)[]
  return SKILL_LINES.flatMap((line) => {
    const before = skillLevel(skills[line])
    const gained = fields.filter((field) => WORK[field].line === line).reduce((sum, field) => sum + WORK[field].xp * records.reduce((n, { today }) => n + today[field], 0), 0)
    skills[line] = Math.min(MAX_XP, skills[line] + gained)
    return Array.from({ length: skillLevel(skills[line]) - before }, (_, i) => ({ line, level: (before + i + 1) as SkillLevel }))
  })
}
