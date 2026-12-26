// Year goals and stamps (specs/farm/ledger.md rules 4 and 5). Owner: LG3. ledger.ts, day-end.ts and orders.ts reach this file, so it must not import
// them. The functions that change something are called only while YEAR_GOALS_ON.
import { scale, seasonFactor } from './board.ts'
import { SHOP_CROP_IDS, sortedKeys } from './common.ts'
import {
  GOALS_PER_YEAR,
  LOG_CATEGORIES,
  MAX_STAMPS,
  ORDER_PERCENT,
  RARITIES,
  WORK,
  YEAR_EARN,
  YEAR_FINE,
  YEAR_FINE_OFF_FACTOR,
  YEAR_FINE_SPREAD,
  YEAR_SALT,
  YEAR_SECOND_VALUE,
  YEAR_SHIP_VALUE,
  YEAR_VALUE_SPREAD,
  YEAR_VALUE_STEP,
  YEAR_WORK_XP,
} from './constants.ts'
import { sellPrice } from './crops.ts'
import { logItems } from './log.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { FarmState, GameEvent, LogCategoryId, ProduceId, Rarity, Tally, WorldSettings, YearEnd, YearGoal } from './types.ts'

/** Rule 4.3: what goal 1 may ask for. */
const GOAL_CATEGORIES: readonly LogCategoryId[] = LOG_CATEGORIES.map(({ id }) => id).filter((id) => id !== 'crops' && logItems(id).length > 0)
/** Rule 1.2: what goal 3 may ask for, in `Tally` order. */
const GOAL_FIELDS: readonly (keyof Tally)[] = (Object.keys(WORK) as (keyof Tally)[]).filter((field) => WORK[field].repeats)

/** The mean common price of some products, rounded down. */
function meanPrice(items: readonly ProduceId[]): number {
  return Math.floor(items.reduce((sum, item) => sum + (sellPrice(item) ?? 0), 0) / items.length)
}

/**
 * Rules 4.1 to 4.5: the five goals of a year in the order of rule 4.3, or [] with `orders` off. The draws have their own stream and the order of
 * rule 4.3, so they disturb no other draw. Pure.
 */
export function yearGoalsOf(seed: number, year: number, size: number, settings: Pick<WorldSettings, 'orders' | 'seasonDays' | 'rarity'>): YearGoal[] {
  const percent = ORDER_PERCENT[settings.orders]
  if (percent === null) return []
  const rng = stream(seed, year - 1, YEAR_SALT)
  const pick = <T>(list: readonly T[]): T => list[nextInt(rng, list.length)] as T
  const value = (base: number): number => base + YEAR_VALUE_STEP * nextInt(rng, YEAR_VALUE_SPREAD)
  const amount = (base: number, forSize: number): number => scale(base, year, forSize, percent, seasonFactor(settings))

  const item = pick(SHOP_CROP_IDS)
  const shipBase = Math.ceil(value(YEAR_SHIP_VALUE) / meanPrice([item]))
  const fineBase = (YEAR_FINE + nextInt(rng, YEAR_FINE_SPREAD)) * (settings.rarity === 'off' ? YEAR_FINE_OFF_FACTOR : 1)
  const category = pick(GOAL_CATEGORIES)
  const categoryBase = Math.ceil(value(YEAR_SECOND_VALUE) / meanPrice(logItems(category)))
  const field = pick(GOAL_FIELDS)
  return [
    { kind: 'ship', item, amount: amount(shipBase, size) },
    { kind: 'category', category, amount: amount(categoryBase, 1) },
    { kind: 'fine', amount: amount(fineBase, size) },
    { kind: 'work', field, amount: amount(Math.ceil(YEAR_WORK_XP / WORK[field].xp), WORK[field].scales ? size : 1) },
    { kind: 'earn', amount: amount(YEAR_EARN, size) },
  ]
}

/** The goals of the running year. Reads only. */
export function currentGoals(state: Pick<FarmState, 'seed' | 'year' | 'goals' | 'settings'>): YearGoal[] {
  return yearGoalsOf(state.seed, state.year, state.goals.size, state.settings)
}

/**
 * Rules 4.6 and 4.7: `gain(goal)` is what each goal rises by, in goal order. Progress never passes the amount; the goal that reaches it gives one stamp
 * and appends `goalDone`, once. MUTATES `state`.
 */
function raiseGoals(state: FarmState, gain: (goal: YearGoal) => number, t: number, events: GameEvent[]): void {
  currentGoals(state).forEach((goal, index) => {
    const before = state.goals.progress[index] ?? 0
    const by = gain(goal)
    if (by <= 0 || before >= goal.amount) return
    state.goals.progress[index] = Math.min(goal.amount, before + by)
    if (before + by < goal.amount) return
    state.stamps = Math.min(MAX_STAMPS, state.stamps + 1)
    events.push({ type: 'goalDone', t, goal: index, stamps: state.stamps })
  })
}

/** Rules 4.3 and 4.6: `count` items were booked, so goals 0, 1 and 2 may rise, in that order. MUTATES `state`. */
export function countBooked(state: FarmState, item: ProduceId, rarity: Rarity, count: number, t: number, events: GameEvent[]): void {
  const fine = state.settings.rarity === 'off' || RARITIES.indexOf(rarity) >= RARITIES.indexOf('rare')
  const counts = (goal: YearGoal): boolean =>
    (goal.kind === 'ship' && goal.item === item) || (goal.kind === 'category' && logItems(goal.category).includes(item)) || (goal.kind === 'fine' && fine)
  raiseGoals(state, (goal) => (counts(goal) ? count : 0), t, events)
}

/** Rule 5, step 2: raises goal 3, then goal 4, from `today` of every record, present or absent. MUTATES `state`. */
export function countWork(state: FarmState, t: number, events: GameEvent[]): void {
  const records = [...Object.values(state.players), ...Object.values(state.absent)]
  const total = (field: keyof Tally): number => records.reduce((sum, record) => sum + record.today[field], 0)
  raiseGoals(state, (goal) => (goal.kind === 'work' ? total(goal.field) : goal.kind === 'earn' ? total('earned') : 0), t, events)
}

/** Rule 5, when winter becomes spring, before the date changes: starts the next year's goals for the players present and returns the ended ones. MUTATES `state.goals`. */
export function endYearGoals(state: FarmState): Omit<YearEnd, 'tallies'> {
  const ended = { year: state.year, ...state.goals }
  // An empty farm still needs a legal size.
  state.goals = { size: Math.max(1, sortedKeys(state.players).length), progress: Array.from({ length: GOALS_PER_YEAR }, () => 0) }
  return ended
}
