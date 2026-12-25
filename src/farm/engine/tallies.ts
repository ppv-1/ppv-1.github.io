// Day, season and year tally rows (specs/farm/almanac.md rule 6.3, ledger.md rule 5). The counting itself is `addTally` in common.ts.
import { sortedKeys, zeroTally } from './common.ts'
import type { FarmSave, FarmState, PlayerRecord, Tally, TallyRow } from './types.ts'

function isIdle(tally: Tally): boolean {
  return Object.values(tally).every((n) => n === 0)
}

/** One row per present player, plus each absent record that did something, ascending id. */
function rowsOf(records: PlayerRecord[], pick: (record: PlayerRecord) => Tally, present: Set<string>): TallyRow[] {
  return records
    .filter((r) => present.has(r.id) || !isIdle(pick(r)))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((r) => ({ playerId: r.id, name: r.name, ...pick(r) }))
}

/**
 * Rule 6.3: the rows of `dayEnded.tallies`, and on a season change of `seasonTallies` (else null), and when the year ended of
 * `yearEnd.tallies` (else null); then `today`, and on a season change `thisSeason`, and at a year's end `thisYear`, go back to zero for every record, absent ones too. MUTATES `state`.
 */
export function takeTallies(
  state: FarmState,
  seasonChanged: boolean,
  yearEnded: boolean,
): { tallies: TallyRow[]; seasonTallies: TallyRow[] | null; yearTallies: TallyRow[] | null } {
  const present = new Set(sortedKeys(state.players))
  const records: PlayerRecord[] = [...Object.values(state.players), ...Object.values(state.absent)]
  const tallies = rowsOf(records, (r) => r.today, present)
  const seasonTallies = seasonChanged ? rowsOf(records, (r) => r.thisSeason, present) : null
  const yearTallies = yearEnded ? rowsOf(records, (r) => r.thisYear, present) : null
  for (const record of records) {
    record.today = zeroTally()
    if (seasonChanged) record.thisSeason = zeroTally()
    if (yearEnded) record.thisYear = zeroTally()
  }
  return { tallies, seasonTallies, yearTallies }
}

/**
 * Rule 6.4: a save that goes to a client shows the tallies as they stood at the last morning, which every player
 * has already seen in a summary. `save` is a fresh copy from `toSave`; this MUTATES it.
 */
export function sealTallies(save: FarmSave): FarmSave {
  for (const record of save.players) {
    for (const field of Object.keys(record.today) as (keyof Tally)[]) {
      for (const tally of [record.thisSeason, record.thisYear]) tally[field] = Math.max(0, tally[field] - record.today[field])
    }
    record.today = zeroTally()
  }
  return save
}
