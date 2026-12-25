// Year goals and stamps (specs/farm/ledger.md rules 4 and 5). Owner: LG3. ledger.ts, day-end.ts and orders.ts reach this file, so it must not import
// them. The functions that change something are called only while YEAR_GOALS_ON.
import { sortedKeys } from './common.ts'
import { GOALS_PER_YEAR } from './constants.ts'
import type { FarmState, GameEvent, ProduceId, Rarity, WorldSettings, YearEnd, YearGoal } from './types.ts'

/**
 * TODO(LG3). Rules 4.1 to 4.5: the five goals of a year in the order of rule 4.3, or [] with `orders` off. The draws come from
 * `stream(seed, year - 1, YEAR_SALT)`, in the order of rule 4.3, so they disturb no other draw. Amounts go through `scale` of board.ts with its own
 * percent and `k`, which board.ts must export for it; WORK[field].scales says whether goal 3 uses `size` or 1, goal 1 always uses 1. Pure.
 */
export function yearGoalsOf(seed: number, year: number, size: number, settings: Pick<WorldSettings, 'orders' | 'seasonDays' | 'rarity'>): YearGoal[] {
  void [seed, year, size, settings]
  return []
}

/** The goals of the running year. Reads only. */
export function currentGoals(state: Pick<FarmState, 'seed' | 'year' | 'goals' | 'settings'>): YearGoal[] {
  return yearGoalsOf(state.seed, state.year, state.goals.size, state.settings)
}

/**
 * TODO(LG3). Rules 4.3, 4.6 and 4.7: `count` items were booked, so goals 0, 1 and 2 may rise, in that order. Progress never passes the amount; the one
 * that reaches it gives a stamp (at most MAX_STAMPS) and appends `goalDone` with time `t`, once. MUTATES `state`.
 */
export function countBooked(state: FarmState, item: ProduceId, rarity: Rarity, count: number, t: number, events: GameEvent[]): void {
  void [state, item, rarity, count, t, events]
}

/** TODO(LG3). Rule 5, step 2: raises goal 3, then goal 4, from `today` of every record, present or absent; otherwise as `countBooked`. MUTATES `state`. */
export function countWork(state: FarmState, t: number, events: GameEvent[]): void {
  void [state, t, events]
}

/** Rule 5, when winter becomes spring, before the date changes: starts the next year's goals for the players present and returns the ended ones. MUTATES `state.goals`. */
export function endYearGoals(state: FarmState): Omit<YearEnd, 'tallies'> {
  const ended = { year: state.year, ...state.goals }
  // An empty farm still needs a legal size.
  state.goals = { size: Math.max(1, sortedKeys(state.players).length), progress: Array.from({ length: GOALS_PER_YEAR }, () => 0) }
  return ended
}
