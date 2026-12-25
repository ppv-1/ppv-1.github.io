// The Skills chapter of the farm ledger, and what a perk says and does on this farm (specs/farm/ledger.md rules 1, 2 and 8.2). Pure; every number
// comes from the engine.
import {
  CLEARING_TOOLS_ON,
  FISHING_ON,
  MACHINES_ON,
  settingsLuck,
  SKILL_ENERGY,
  SKILL_LEVELS,
  SKILL_LINES,
  SKILL_MACHINE_PERCENT,
  SKILL_PERKS,
  SKILL_RARE_PER_MILLE,
  skillLevel,
  STOCK_ORDERS_ON,
  WORK,
} from '../../engine/index.ts'
import type { CropId, FarmState, SkillLine, SkillPerk, Tally, WorldSettings } from '../../engine/index.ts'

export const SKILL_NAMES: Readonly<Record<SkillLine, string>> = { field: 'Field', stock: 'Stock', water: 'Water', workshop: 'Workshop' }

/** The crop that grows in each line's planted row (rule 8.2). */
const ROW_CROPS: Readonly<Record<SkillLine, CropId>> = { field: 'flarecurl', stock: 'brindlehusk', water: 'mistcup', workshop: 'duskgourd' }
/** The soil under every bed of a planted row. */
export const BED_FRAME = 'soil.tilled.dry'
const RIPE = 3

const PERCENT = 100
const PER_MILLE_PER_PERCENT = 10

type WorkField = Exclude<keyof Tally, 'earned'>

/** `gerund` for "... feed this line.", `one` for the XP of one count. */
const WORK_WORDS: Readonly<Record<WorkField, { gerund: string; one: string }>> = {
  tilled: { gerund: 'tilling', one: 'till a tile' },
  planted: { gerund: 'planting', one: 'plant a seed' },
  watered: { gerund: 'watering', one: 'water a crop' },
  harvested: { gerund: 'harvesting', one: 'harvest an item' },
  cleared: { gerund: 'clearing land', one: 'clear an object' },
  tended: { gerund: 'tending animals', one: 'tend an animal' },
  collected: { gerund: 'collecting from pens and trees', one: 'collect a product' },
  fished: { gerund: 'fishing', one: 'land a fish' },
  made: { gerund: 'making goods', one: 'take out goods' },
}

/** Work that this build can count: the older features have switches of their own. */
const COUNTED: Readonly<Record<WorkField, boolean>> = {
  tilled: true,
  planted: true,
  watered: true,
  harvested: true,
  cleared: CLEARING_TOOLS_ON,
  tended: STOCK_ORDERS_ON,
  collected: STOCK_ORDERS_ON,
  fished: FISHING_ON,
  made: MACHINES_ON,
}
export const WORK_FIELDS = (Object.keys(WORK_WORDS) as WorkField[]).filter((field) => COUNTED[field])

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
export const andList = (words: readonly string[]): string => words.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** "till a tile", with the line it feeds and the XP it gives, for each kind of work that feeds one. */
export function workFacts(): { work: string; gerund: string; line: SkillLine; xp: number }[] {
  return WORK_FIELDS.flatMap((field) => {
    const { line, xp } = WORK[field]
    return line === null ? [] : [{ work: WORK_WORDS[field].one, gerund: WORK_WORDS[field].gerund, line, xp }]
  })
}

const RARE_WHAT: Readonly<Record<SkillLine, string>> = { field: 'crop', stock: 'animal product or fruit', water: 'fish', workshop: 'product' }

/** What one perk gives, without a full stop. */
export function perkText(line: SkillLine, perk: SkillPerk): string {
  switch (perk) {
    case 'energy':
      return `+${SKILL_ENERGY} energy every morning`
    case 'rare':
      return `${SKILL_RARE_PER_MILLE / PER_MILLE_PER_PERCENT} more rare ${RARE_WHAT[line]} in every ${PERCENT}`
    case 'speed':
      return 'Everyone walks a little faster'
    case 'machines':
      return `Machines finish ${SKILL_MACHINE_PERCENT} % sooner`
  }
}

/** Rule 8.2b: why a perk does nothing on this farm, else null. One for work the farm does not do only waits (rule 2.6). */
export function perkReason(settings: Pick<WorldSettings, 'rarity' | 'moveSpeed'>, line: SkillLine, perk: SkillPerk): string | null {
  if (perk === 'rare' && settingsLuck(settings) === 0) return `No effect here: every ${RARE_WHAT[line]} is common on this farm.`
  if (perk === 'speed' && settings.moveSpeed === 'fast') return 'No effect here: everyone is as fast as can be on this farm.'
  return null
}

/** XP of this level and of the next; both the same at the highest. */
function span(level: number): { from: number; to: number } {
  const from = level === 0 ? 0 : (SKILL_LEVELS[level - 1] ?? 0)
  return { from, to: SKILL_LEVELS[level] ?? from }
}

/** Rule 8.2: the crop frame of each bed: ripe for an owned level, growing in the next one, null for bare soil. */
export function plantedRow(line: SkillLine, level: number, xp: number): (string | null)[] {
  const { from, to } = span(level)
  return SKILL_LEVELS.map((_, bed) => {
    if (bed > level) return null
    const stage = bed < level ? RIPE : Math.min(RIPE - 1, Math.floor((RIPE * (xp - from)) / (to - from)))
    return `crop.${ROW_CROPS[line]}.${stage}`
  })
}

export const skillIcon = (line: SkillLine): string => `icon.skill.${line}`
export const levelText = (level: number): string => `Level ${level} of ${SKILL_LEVELS.length}`

export interface SkillCard {
  line: SkillLine
  name: string
  icon: string
  /** "Level 2 of 5". */ levelText: string
  /** One for each level: the crop frame over `BED_FRAME`, null for bare soil. */ beds: (string | null)[]
}

export function skillCards({ skills }: Pick<FarmState, 'skills'>): SkillCard[] {
  return SKILL_LINES.map((line) => {
    const level = skillLevel(skills[line])
    return { line, name: SKILL_NAMES[line], icon: skillIcon(line), levelText: levelText(level), beds: plantedRow(line, level, skills[line]) }
  })
}

export interface PerkRow {
  level: number
  text: string
  owned: boolean
  /** "Owned", or "1500 XP": what it needs. */ note: string
  /** Why it does nothing on this farm, or null. */ reason: string | null
}

export interface SkillPage {
  /** "Water, level 3". */ title: string
  /** 0..100, rounded down: a full bar means the highest level. */ percent: number
  /** "1120 of 1500 XP", "Best there is". */ progressText: string
  /** "Watering and fishing feed this line." */ feedsText: string
  /** "XP each: water a crop 1, land a fish 6." */ xpText: string
  perks: PerkRow[]
}

export function skillPage({ skills, settings }: Pick<FarmState, 'skills' | 'settings'>, line: SkillLine): SkillPage {
  const xp = skills[line]
  const level = skillLevel(xp)
  const best = level === SKILL_LEVELS.length
  const { to } = span(level)
  const work = workFacts().filter((fact) => fact.line === line)
  return {
    title: `${SKILL_NAMES[line]}, level ${level}`,
    percent: best ? PERCENT : Math.floor((xp * PERCENT) / to),
    progressText: best ? 'Best there is' : `${xp} of ${to} XP`,
    feedsText: work.length === 0 ? 'Nothing feeds this line yet.' : `${capital(andList(work.map(({ gerund }) => gerund)))} ${work.length === 1 ? 'feeds' : 'feed'} this line.`,
    xpText: work.length === 0 ? '' : `XP each: ${work.map((fact) => `${fact.work} ${fact.xp}`).join(', ')}.`,
    perks: SKILL_PERKS[line].map((perk, i) => ({
      level: i + 1,
      text: perkText(line, perk),
      owned: i < level,
      note: i < level ? 'Owned' : `${SKILL_LEVELS[i] ?? 0} XP`,
      reason: perkReason(settings, line, perk),
    })),
  }
}
