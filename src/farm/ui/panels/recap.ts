// The co-op recap (specs/farm/almanac.md rules 6.5, 9.5 and 14.7, pantry.md rule 8.7): tally rows in, ready text out. Pure.
import { PANTRY_ORDERS_ON } from '../../engine/index.ts'
import type { TallyRow, WorldSettings } from '../../engine/index.ts'

type WorkField = Exclude<keyof TallyRow, 'playerId' | 'name' | 'earned'>
/** The last two are counted before their lines are released. */
const WORK_FIELDS: readonly WorkField[] = ['tilled', 'planted', 'watered', 'harvested', 'cleared', 'tended', 'collected', ...(PANTRY_ORDERS_ON ? (['fished', 'made'] as const) : [])]

/** Head of the first column of the day's recap; the season's has the heading of its section. */
export const RECAP_HEADING = "Today's recap"

const BEST_AT: Readonly<Record<WorkField, (percent: number) => string>> = {
  tilled: (p) => `Tilled ${p} % of the soil`,
  planted: (p) => `Planted ${p} % of the seeds`,
  watered: (p) => `Watered ${p} % of the crops`,
  harvested: (p) => `Harvested ${p} % of the produce`,
  cleared: (p) => `Cleared ${p} % of the overgrowth`,
  tended: (p) => `Tended ${p} % of the animals`,
  collected: (p) => `Collected ${p} % of the stock and fruit`,
  fished: (p) => `Caught ${p} % of the fish`,
  made: (p) => `Made ${p} % of the goods`,
}

export interface RecapLine {
  playerId: string
  name: string
  earned: number
  title: 'top' | 'lightest' | null
  /** "Watered 62 % of the crops", "Took the day off", or null for a player who only shipped or delivered. */ note: string | null
}

export interface Recap {
  /** Highest earned first, then by id. */ lines: RecapLine[]
  /** Everyone who worked earned the same, so nobody has a title. */ allEqual: boolean
}

/** The field with the player's largest share of the farm's total; a tie goes to the first field. */
function bestAt(row: TallyRow, rows: readonly TallyRow[]): string | null {
  let best: string | null = null
  let bestShare = 0
  for (const field of WORK_FIELDS) {
    if (row[field] === 0) continue
    const share = row[field] / rows.reduce((sum, r) => sum + r[field], 0)
    if (share > bestShare) {
      bestShare = share
      best = BEST_AT[field](Math.max(1, Math.round(share * 100)))
    }
  }
  return best
}

const isIdle = (row: TallyRow): boolean => row.earned === 0 && WORK_FIELDS.every((field) => row[field] === 0)

/** Rule 6.5. `idleText` is the line of a player with only zeros. */
export function recap(rows: readonly TallyRow[], idleText = 'Took the day off'): Recap {
  const earned = rows.filter((row) => !isIdle(row)).map((row) => row.earned)
  const high = Math.max(...earned)
  const low = Math.min(...earned)
  const titled = earned.length >= 2 && high > low
  const titleOf = (row: TallyRow): RecapLine['title'] => {
    if (!titled || isIdle(row)) return null
    return row.earned === high ? 'top' : row.earned === low ? 'lightest' : null
  }
  return {
    lines: [...rows]
      .sort((a, b) => b.earned - a.earned || (a.playerId < b.playerId ? -1 : 1))
      .map((row) => ({ playerId: row.playerId, name: row.name, earned: row.earned, title: titleOf(row), note: isIdle(row) ? idleText : bestAt(row, rows) })),
    allEqual: earned.length >= 2 && high === low,
  }
}

/** The recap a farm shows: null when its setting is off or fewer than two rows exist; `topOnly` drops the lightest purse. */
export function shownRecap(rows: readonly TallyRow[], setting: WorldSettings['recap'], idleText?: string): Recap | null {
  if (setting === 'off' || rows.length < 2) return null
  const full = recap(rows, idleText)
  if (setting === 'full') return full
  return { ...full, lines: full.lines.map((line) => (line.title === 'lightest' ? { ...line, title: null } : line)) }
}

/** Rule 7.4: who wears the pennant after a day with these rows. */
export function pennantHolders(rows: readonly TallyRow[], setting: WorldSettings['recap']): ReadonlySet<string> {
  return new Set(shownRecap(rows, setting)?.lines.filter((line) => line.title === 'top').map((line) => line.playerId))
}
