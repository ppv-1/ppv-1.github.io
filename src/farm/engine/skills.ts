// The four skill lines and their perks (specs/farm/ledger.md rules 1 and 2). Owner: LG1.
// Every perk goes through `perkCount`, which is 0 while SKILLS_ON is off, so energy, speed, rarity and machine times are then as before.
// Depends on: constants only. settings.ts imports this file, so it must not import settings.ts or anything that does.
import { MACHINES, SKILL_ENERGY, SKILL_LEVELS, SKILL_LINES, SKILL_MACHINE_PERCENT, SKILL_PERKS, SKILL_RARE_PER_MILLE, SKILLS_ON } from './constants.ts'
import type { SkillPerk } from './constants.ts'
import type { FarmState, MachineId, SkillLevel, SkillLine, SkillUp } from './types.ts'

const PERCENT = 100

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

/** Rule 2.2a: the morning maximum. Use it wherever `settings.energy` was the limit. Reads only. */
export function maxEnergy(state: Pick<FarmState, 'settings' | 'skills'>): number {
  return state.settings.energy + SKILL_ENERGY * perkCount(state, 'energy')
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
 * TODO(LG1). Rules 1.2 and 1.7, the last part of `endDayLedger`, called only while SKILLS_ON and before the tallies are reset: for every record,
 * present or absent, each field of `today` gives `count * WORK[field].xp` to its line; a line stops at the last entry of SKILL_LEVELS. Returns the
 * levels gained, in SKILL_LINES order, then rising: a jump over two levels lists both. MUTATES `state.skills`.
 */
export function addDayXp(state: FarmState): SkillUp[] {
  void state
  return []
}
