// Where the Ledger features meet the older rules (specs/farm/ledger.md rules 3.1 and 5): booking, the night step and the starting values.
// Closed to every lane: the features are in skills.ts, log.ts and year-goals.ts, and this file checks their switches.
import { GOALS_PER_YEAR, LOG_ON, SKILLS_ON, YEAR_GOALS_ON } from './constants.ts'
import { writeLog } from './log.ts'
import { rarityOf } from './rarity.ts'
import { addDayXp } from './skills.ts'
import type { FarmState, GameEvent, ProduceId, Rarity, ShipLine, SkillUp } from './types.ts'
import { countBooked, countWork } from './year-goals.ts'

/** The Ledger fields of a new farm. */
export function emptyLedger(): Pick<FarmState, 'skills' | 'log' | 'goals' | 'stamps' | 'house'> {
  return {
    skills: { field: 0, stock: 0, water: 0, workshop: 0 },
    log: [],
    goals: { size: 1, progress: Array.from({ length: GOALS_PER_YEAR }, () => 0) },
    stamps: 0,
    house: 'plain',
  }
}

/** The bin paid for `count` items, or an order took them: into the log, then to goals 0 to 2. MUTATES `state`. */
export function bookItem(state: FarmState, item: ProduceId, rarity: Rarity, count: number, t: number, events: GameEvent[]): void {
  if (LOG_ON) writeLog(state, item, rarity, count)
  if (YEAR_GOALS_ON) countBooked(state, item, rarity, count, t, events)
}

/** Rule 5: the night step, after everything has grown and rolled, and before energy comes back. Returns the levels gained. MUTATES `state`. */
export function endDayLedger(state: FarmState, breakdown: readonly ShipLine[], t: number, events: GameEvent[]): SkillUp[] {
  for (const line of breakdown) bookItem(state, line.item, rarityOf(line), line.count, t, events)
  if (YEAR_GOALS_ON) countWork(state, t, events)
  return SKILLS_ON ? addDayXp(state) : []
}
