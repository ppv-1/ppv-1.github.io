// Day and season tally rows (specs/farm/almanac.md rule 6.3). The counting itself is `addTally` in common.ts.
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
 * Rule 6.3: the rows of `dayEnded.tallies`, and on a season change of `seasonTallies` (else null); then `today`, and on
 * a season change `thisSeason`, go back to zero for every record, absent ones too. MUTATES `state`.
 */
export function takeTallies(state: FarmState, seasonChanged: boolean): { tallies: TallyRow[]; seasonTallies: TallyRow[] | null } {
  const present = new Set(sortedKeys(state.players))
  const records: PlayerRecord[] = [...Object.values(state.players), ...Object.values(state.absent)]
  const tallies = rowsOf(records, (r) => r.today, present)
  const seasonTallies = seasonChanged ? rowsOf(records, (r) => r.thisSeason, present) : null
  for (const record of records) {
    record.today = zeroTally()
    if (seasonChanged) record.thisSeason = zeroTally()
  }
  return { tallies, seasonTallies }
}

/**
 * Rule 6.4: a save that goes to a client shows the tallies as they stood at the last morning, which every player
 * has already seen in a summary. `save` is a fresh copy from `toSave`; this MUTATES it.
 */
export function sealTallies(save: FarmSave): FarmSave {
  for (const record of save.players) {
    for (const field of Object.keys(record.today) as (keyof Tally)[]) {
      record.thisSeason[field] = Math.max(0, record.thisSeason[field] - record.today[field])
    }
    record.today = zeroTally()
  }
  return save
}
