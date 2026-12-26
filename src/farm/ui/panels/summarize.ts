// Day summary data (specs/farm/ui.md rule 8, summary row). Pure. The date label format lives in `../storage.ts`
// (session group); it is passed in so this module does not depend on that file.
import { CROPS, LOG_ON, machineState, maxEnergy, MACHINES_ON, SEASONS, rarityOf, SKILL_PERKS } from '../../engine/index.ts'
import { shownRecap, type Recap } from './recap.ts'
import { goalLine } from '../messages.ts'
import { weatherNote } from '../hud/weather-text.ts'
import type { CropState, FarmState, GameEvent, ProduceId, Rarity, Season, SkillLine, SkillUp, YearEnd } from '../../engine/index.ts'
import { itemIcon } from './pantry-text.ts'
import type { Icon } from './pantry-text.ts'
import { stackName } from './rarity-text.ts'
import { perkReason, perkText, plantedRow, SKILL_NAMES, skillIcon } from './skills-model.ts'
import { goalsBefore } from './year-model.ts'

/** On the left of `machinesText`. */
export const MACHINES_LABEL = 'In the machines'

export type DateLabel = (season: Season, day: number, year: number) => string

/** One payout line of the day. */
export interface SummaryLine {
  item: ProduceId
  rarity: Rarity
  /** "Dewbulb", "Epic Dewbulb". */ name: string
  count: number
  gold: number
}

/** Everything the summary overlay shows, as text and numbers. */
export interface DaySummary {
  /** "2 animals went hungry. Fill the trough." Goes first: the one line that asks for something (stock.md rule 15.7). Null when all ate. */ hungryText: string | null
  /** The bin payout, in bin order. Empty: nothing was shipped. */ lines: SummaryLine[]
  /** Earnings total (gold the bin paid). */ total: number
  /** "3 machines are done.", under the total; null when none is (pantry.md rule 7.7a). */ machinesText: string | null
  /** The order finished that night, then the ribbon (almanac.md rule 9.5a). */ orderLines: { text: string; gold: number | null }[]
  /** Who earned and did what today; null in solo, with one row or when the farm's setting is off. */ recap: Recap | null
  /** "Spring recap" after a season's last day, else null. */ seasonRecap: { heading: string; recap: Recap } | null
  /** Gold the board paid back at the season's end, 0 when none. */ paidBack: number
  /** True when the day ended at 02:00 by force. */ forced: boolean
  /**
   * One line per player who passed out: the local player first as "You passed out. You start with 50 energy.",
   * then "<Name> passed out." for the others, in ascending id order.
   */
  passedOut: string[]
  /** The new morning's date, from `dateLabel`, e.g. "Spring 3, year 1". */ dateLabel: string
  /** "Summer begins. 4 crops withered." / "Summer begins." on a season change, else null. */ seasonNote: string | null
  /** "Last day of spring. Crops that do not grow in summer wither tonight. At risk: Dewbulb." on the season's last day (rule 17.5), else null. */
  lastDayNote: string | null
  /** "Rain today. Every plot is watered." for the new day; null with weather off. */ weatherNote: string | null
  /** Withered crops at the season change, 0 when none. */ witheredCount: number
  /** The new day of season. */ day: number
  /** "Year goal done: ship 16 Flarecurls." for each year goal finished that night (ledger.md rule 8.6). */ goalLines: string[]
  /** The levels gained that night (ledger.md rule 1.7). */ skillUps: SkillUp[]
  /** The year that ended: its recap opens after the summary (ledger.md rule 8.7). Null on every other night. */ yearEnd: YearEnd | null
  /** "Start Spring 3", "Start Summer 1", or "See the year". */ buttonText: string
}

function seasonName(season: Season): string {
  return season.charAt(0).toUpperCase() + season.slice(1)
}

/** Distinct crop names of the plots whose crop passes `pick`, in `CROPS` order. */
function cropNames(state: FarmState, tiles: readonly number[] | null, pick: (crop: CropState) => boolean): string[] {
  const kinds = new Set<string>()
  for (const [key, plot] of Object.entries(state.plots)) {
    if (plot.crop !== null && pick(plot.crop) && (tiles === null || tiles.includes(Number(key)))) kinds.add(plot.crop.kind)
  }
  return Object.values(CROPS).filter((crop) => kinds.has(crop.id)).map((crop) => crop.name)
}

function nameOf(state: FarmState, id: string): string {
  return state.players[id]?.name ?? state.absent[id]?.name ?? id
}

/**
 * Builds the summary from the last `dayEnded` in `events` and the `seasonChanged` and `withered` emitted right after
 * it (game.md rule 4.9). `state` is the state after the day end (for names). Returns null with no `dayEnded`.
 */
export function summarize(events: readonly GameEvent[], state: FarmState, me: string, dateLabel: DateLabel, coop = false): DaySummary | null {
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
  let witheredTiles: number[] = []
  // Only the events of the same day-end step belong to this summary (they share its `t`).
  for (const event of events.slice(at + 1)) {
    if (event.t !== ended.t) break
    if (event.type === 'seasonChanged') seasonChanged = true
    else if (event.type === 'withered') {
      witheredCount = event.tiles.length
      witheredTiles = event.tiles
    }
  }

  // Only the shipping order can finish at night, and its event comes before `dayEnded` (almanac.md rule 3.6).
  const endedSeason = seasonName(seasonChanged ? (SEASONS.at(SEASONS.indexOf(ended.season) - 1) ?? ended.season) : ended.season)
  const orderLines: DaySummary['orderLines'] = []
  const goalLines: string[] = []
  for (const event of events.slice(0, at)) {
    if (event.type === 'goalDone' && event.t === ended.t) goalLines.push(goalLine(goalsBefore(state, ended.yearEnd), event.goal, state.settings))
    if (event.type !== 'orderDone' || event.t !== ended.t) continue
    orderLines.push({ text: 'Order done: big shipping day', gold: event.reward })
    if (event.ribbon) orderLines.push({ text: `All orders done. ${endedSeason} ribbon earned.`, gold: null })
  }
  const setting = coop ? state.settings.recap : 'off'
  const season = shownRecap(ended.seasonTallies ?? [], setting, 'Took the season off')

  const passedOut: string[] = []
  if (ended.passedOut.includes(me)) passedOut.push(`You passed out. You start with ${maxEnergy(state) / 2} energy.`)
  for (const id of ended.passedOut) {
    if (id !== me) passedOut.push(`${nameOf(state, id)} passed out.`)
  }

  const doneMachines = MACHINES_ON ? Object.values(state.machines).filter((machine) => machineState(state, machine) === 'done').length : 0

  let seasonNote: string | null = null
  if (seasonChanged) {
    const begins = `${seasonName(ended.season)} begins.`
    const names = cropNames(state, witheredTiles, () => true)
    const named = names.length === 0 ? '.' : `: ${names.join(', ')}.`
    seasonNote = witheredCount === 0 ? begins : `${begins} ${witheredCount} ${witheredCount === 1 ? 'crop' : 'crops'} withered${named}`
  }

  let lastDayNote: string | null = null
  if (ended.day === state.settings.seasonDays) {
    const next = SEASONS[(SEASONS.indexOf(ended.season) + 1) % SEASONS.length] ?? ended.season
    const atRisk = cropNames(state, null, (crop) => !crop.withered && !CROPS[crop.kind].seasons.includes(next))
    lastDayNote = `Last day of ${ended.season}. Crops that do not grow in ${next} wither tonight.${atRisk.length === 0 ? '' : ` At risk: ${atRisk.join(', ')}.`}`
  }

  return {
    hungryText: ended.unfed > 0 ? `${ended.unfed} ${ended.unfed === 1 ? 'animal' : 'animals'} went hungry. Fill the trough.` : null,
    lines: ended.breakdown.map((line) => {
      const rarity = rarityOf(line)
      return { item: line.item, rarity, name: stackName(line.item, rarity), count: line.count, gold: line.gold }
    }),
    total: ended.earnings,
    machinesText: doneMachines === 0 ? null : doneMachines === 1 ? '1 machine is done.' : `${doneMachines} machines are done.`,
    orderLines,
    recap: shownRecap(ended.tallies, setting),
    seasonRecap: season === null ? null : { heading: `${endedSeason} recap`, recap: season },
    paidBack: ended.paidBack,
    forced: ended.forced,
    passedOut,
    dateLabel: dateLabel(ended.season, ended.day, ended.year),
    seasonNote,
    lastDayNote,
    weatherNote: state.settings.weather === 'off' ? null : weatherNote(ended.weather, ended.season),
    witheredCount,
    day: ended.day,
    goalLines,
    skillUps: ended.skillUps,
    yearEnd: ended.yearEnd,
    buttonText: ended.yearEnd === null ? `Start ${seasonName(ended.season)} ${ended.day}` : 'See the year',
  }
}

export interface NightPage {
  heading: string
  /** The year goals finished, first of all. */ goals: string[]
  /** One for each level gained. */
  levels: { line: SkillLine; icon: string; /** "Workshop is now level 2". */ title: string; perk: string; /** Why it does nothing on this farm, or null. */ reason: string | null; beds: (string | null)[] }[]
  /** The first LOGGED_SHOWN new entries of the log. */ logged: { icon: Icon; name: string; text: string }[]
  /** "and 2 more", or null. */ more: string | null
  /** "Nothing new tonight." when there is nothing else, else null. */ empty: string | null
}

const LOGGED_SHOWN = 3

/** The right page of the summary (ledger.md rule 8.6). `state` is read when the book draws, so a co-op state that lands late still counts. */
export function nightPage({ goalLines, skillUps, lines }: Pick<DaySummary, 'goalLines' | 'skillUps' | 'lines'>, state: Pick<FarmState, 'skills' | 'log' | 'settings'>): NightPage {
  const levels = skillUps.flatMap(({ line, level }) => {
    const perk = SKILL_PERKS[line][level - 1]
    if (perk === undefined) return []
    return [{
      line,
      icon: skillIcon(line),
      title: `${SKILL_NAMES[line]} is now level ${level}`,
      perk: `${perkText(line, perk)}.`,
      reason: perkReason(state.settings, line, perk),
      beds: plantedRow(line, level, state.skills[line]),
    }]
  })
  // An entry is new when all it holds was booked tonight.
  const fresh = LOG_ON ? lines.filter((line) => state.log.some((entry) => entry.item === line.item && rarityOf(entry) === line.rarity && entry.count === line.count)) : []
  return {
    heading: 'Written down tonight',
    goals: goalLines,
    levels,
    logged: fresh.slice(0, LOGGED_SHOWN).map(({ item, rarity, name }) => ({ icon: itemIcon(item, rarity), name, text: 'New in the log.' })),
    more: fresh.length > LOGGED_SHOWN ? `and ${fresh.length - LOGGED_SHOWN} more` : null,
    empty: goalLines.length === 0 && levels.length === 0 && fresh.length === 0 ? 'Nothing new tonight.' : null,
  }
}
