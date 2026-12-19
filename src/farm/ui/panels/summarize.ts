// Day summary data (specs/farm/ui.md rule 8, summary row). Pure. The date label format lives in `../storage.ts`
// (session group); it is passed in so this module does not depend on that file.
import { ITEM_NAMES, PASS_OUT_ENERGY } from '../../engine/index.ts'
import type { FarmState, GameEvent, ProduceId, Season } from '../../engine/index.ts'

export type DateLabel = (season: Season, day: number, year: number) => string

/** One payout line of the day. */
export interface SummaryLine {
  item: ProduceId
  /** "Dewbulb". */ name: string
  count: number
  gold: number
}

/** Everything the summary overlay shows, as text and numbers. */
export interface DaySummary {
  /** The bin payout, in bin order. Empty: nothing was shipped. */ lines: SummaryLine[]
  /** Earnings total (gold the bin paid). */ total: number
  /** True when the day ended at 02:00 by force. */ forced: boolean
  /**
   * One line per player who passed out: the local player first as "You passed out. You start with 50 energy.",
   * then "<Name> passed out." for the others, in ascending id order.
   */
  passedOut: string[]
  /** The new morning's date, from `dateLabel`, e.g. "Spring 3, year 1". */ dateLabel: string
  /** "Summer begins. 4 crops withered." / "Summer begins." on a season change, else null. */ seasonNote: string | null
  /** Withered crops at the season change, 0 when none. */ witheredCount: number
  /** The new day of season. */ day: number
  /** "Start Spring 3", "Start Summer 1". */ buttonText: string
}

function seasonName(season: Season): string {
  return season.charAt(0).toUpperCase() + season.slice(1)
}

function nameOf(state: FarmState, id: string): string {
  return state.players[id]?.name ?? state.absent[id]?.name ?? id
}

/**
 * Builds the summary from the last `dayEnded` in `events` and the `seasonChanged` and `withered` emitted right after
 * it (game.md rule 4.9). `state` is the state after the day end (for names). Returns null with no `dayEnded`.
 */
export function summarize(events: readonly GameEvent[], state: FarmState, me: string, dateLabel: DateLabel): DaySummary | null {
  let at = -1
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i]?.type === 'dayEnded') {
      at = i
      break
    }
  }
  const ended = events[at]
  if (ended === undefined || ended.type !== 'dayEnded') return null

  let seasonChanged = false
  let witheredCount = 0
  // Only the events of the same day-end step belong to this summary (they share its `t`).
  for (const event of events.slice(at + 1)) {
    if (event.t !== ended.t) break
    if (event.type === 'seasonChanged') seasonChanged = true
    else if (event.type === 'withered') witheredCount = event.tiles.length
  }

  const passedOut: string[] = []
  if (ended.passedOut.includes(me)) passedOut.push(`You passed out. You start with ${PASS_OUT_ENERGY} energy.`)
  for (const id of ended.passedOut) {
    if (id !== me) passedOut.push(`${nameOf(state, id)} passed out.`)
  }

  let seasonNote: string | null = null
  if (seasonChanged) {
    const begins = `${seasonName(ended.season)} begins.`
    seasonNote = witheredCount === 0 ? begins : `${begins} ${witheredCount} ${witheredCount === 1 ? 'crop' : 'crops'} withered.`
  }

  return {
    lines: ended.breakdown.map((line) => ({ item: line.item, name: ITEM_NAMES[line.item], count: line.count, gold: line.gold })),
    total: ended.earnings,
    forced: ended.forced,
    passedOut,
    dateLabel: dateLabel(ended.season, ended.day, ended.year),
    seasonNote,
    witheredCount,
    day: ended.day,
    buttonText: `Start ${seasonName(ended.season)} ${ended.day}`,
  }
}
