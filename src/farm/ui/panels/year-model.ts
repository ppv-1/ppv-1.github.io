// The Year chapter of the farm ledger: goals, the stamp card, house colours and coats (specs/farm/ledger.md rules 4, 6 and 8.4). Pure.
import {
  COAT_COLOURS,
  COAT_STAMPS,
  currentGoals,
  HOUSE_COLOURS,
  HOUSE_STAMPS,
  ITEM_NAMES,
  SEASONS,
  settingsLuck,
  YEAR_GOALS_ON,
  yearGoalsOf,
} from '../../engine/index.ts'
import type { CoatColour, FarmState, HouseColour, LogCategoryId, Tally, WorldSettings, YearEnd, YearGoal } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { daysLeftText } from './orders.ts'
import { itemIcon } from './pantry-text.ts'
import type { Icon } from './pantry-text.ts'
import { capital } from './skills-model.ts'

const PERCENT = 100

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

function categoryText(category: LogCategoryId, n: number): string {
  switch (category) {
    case 'crops':
      return plural(n, 'crop')
    case 'animals':
      return plural(n, 'animal product')
    case 'orchard':
      return plural(n, 'orchard fruit')
    case 'fish':
      return `${n} fish`
    case 'pantry':
      return `${plural(n, 'good')} from machines`
  }
}

function workText(field: keyof Tally, n: number): string {
  switch (field) {
    case 'earned':
      return `Earn ${n} gold`
    case 'tilled':
      return `Till ${plural(n, 'tile')}`
    case 'planted':
      return `Plant ${plural(n, 'seed')}`
    case 'watered':
      return `Water crops ${plural(n, 'time')}`
    case 'harvested':
      return `Harvest ${plural(n, 'crop')}`
    case 'cleared':
      return `Clear ${plural(n, 'object')}`
    case 'tended':
      return `Tend animals ${plural(n, 'time')}`
    case 'collected':
      return `Collect ${plural(n, 'product')} from pens and trees`
    case 'fished':
      return `Land ${n} fish`
    case 'made':
      return `Make ${plural(n, 'good')}`
  }
}

/** Rule 8.4a: "Ship 16 Flarecurls". On a farm without rarity goal 2 counts every product (rule 4.3c). */
export function goalText(goal: YearGoal, settings: Pick<WorldSettings, 'rarity'>): string {
  switch (goal.kind) {
    case 'ship':
      return `Ship ${plural(goal.amount, ITEM_NAMES[goal.item])}`
    case 'category':
      return `Ship ${categoryText(goal.category, goal.amount)}`
    case 'fine':
      return `Ship ${plural(goal.amount, 'product')}${settingsLuck(settings) === 0 ? '' : ` that ${goal.amount === 1 ? 'is' : 'are'} rare or better`}`
    case 'work':
      return workText(goal.field, goal.amount)
    case 'earn':
      return workText('earned', goal.amount)
  }
}

const WORK_FRAMES: Readonly<Record<keyof Tally, string>> = {
  earned: 'icon.gold',
  tilled: 'item.hoe',
  planted: 'item.dewbulbSeed',
  watered: 'item.wateringCan',
  harvested: 'icon.basket.1',
  cleared: 'item.tanglehook',
  tended: 'mark.tend',
  collected: 'item.quibbinEgg',
  fished: 'item.siltwink',
  made: 'item.dewbulbCordial',
}

function goalIcon(goal: YearGoal, settings: Pick<WorldSettings, 'rarity'>): Icon {
  switch (goal.kind) {
    case 'ship':
      return itemIcon(goal.item)
    case 'category':
      return { frame: `icon.cat.${goal.category}`, marker: null }
    case 'fine':
      return itemIcon('dewbulb', settingsLuck(settings) === 0 ? 'common' : 'rare')
    case 'work':
      return { frame: WORK_FRAMES[goal.field], marker: null }
    case 'earn':
      return { frame: WORK_FRAMES.earned, marker: null }
  }
}

export interface GoalRow extends Icon {
  /** "Ship 16 Flarecurls". */ text: string
  /** 0..100, rounded down: a full bar means done. */ percent: number
  /** "52 of 78". */ progressText: string
  /** It has its stamp. */ done: boolean
}

export function goalRows(goals: readonly YearGoal[], progress: readonly number[], settings: Pick<WorldSettings, 'rarity'>): GoalRow[] {
  return goals.map((goal, i) => {
    const count = progress[i] ?? 0
    return {
      ...goalIcon(goal, settings),
      text: goalText(goal, settings),
      percent: Math.min(PERCENT, Math.floor((count * PERCENT) / goal.amount)),
      progressText: `${count} of ${goal.amount}`,
      done: count >= goal.amount,
    }
  })
}

/** The goals a `goalDone` belongs to: the last night of winter counts for the year that ended, and the state is in the next one by now. */
export function goalsBefore(state: FarmState, ended: YearEnd | null): YearGoal[] {
  return ended === null ? currentGoals(state) : yearGoalsOf(state.seed, ended.year, ended.size, state.settings)
}

/** For the Year tab: 0 of 0 on a farm without goals. */
export function goalsDone(state: Pick<FarmState, 'seed' | 'year' | 'goals' | 'settings'>): { done: number; of: number } {
  const goals = YEAR_GOALS_ON ? currentGoals(state) : []
  return { done: goalRows(goals, state.goals.progress, state.settings).filter((row) => row.done).length, of: goals.length }
}

export const NO_GOALS_TEXT = 'No goals on this farm.'
const NO_STAMPS_TEXT = 'This farm plays without season orders, so it earns no stamps, house colours or coats.'
const GOALS_NOTE = 'What you give to a season order counts for the first three too.'

export interface YearPage {
  /** "Goals of year 2". */ title: string
  /** "5 days left" of the year, "Last day". */ daysLeft: string
  goals: GoalRow[]
  note: string
  /** The whole left page of a farm with orders off, else null. */ offLeft: string | null
  /** The whole right page of such a farm, else null. */ offRight: string | null
}

/** Days of the year with today: a goal has until winter's last day. */
function yearDaysLeft(state: FarmState): string {
  const later = (SEASONS.length - 1 - SEASONS.indexOf(state.season)) * state.settings.seasonDays
  return later === 0 ? daysLeftText(state) : `${later + state.settings.seasonDays - state.day + 1} days left`
}

export function yearPage(state: FarmState): YearPage {
  const off = state.settings.orders === 'off'
  return {
    title: `Goals of year ${state.year}`,
    daysLeft: yearDaysLeft(state),
    goals: goalRows(currentGoals(state), state.goals.progress, state.settings),
    note: GOALS_NOTE,
    offLeft: off ? NO_GOALS_TEXT : null,
    offRight: off ? NO_STAMPS_TEXT : null,
  }
}

export type ColourKind = 'house' | 'coat'

/** Everything that opens with stamps, by count: rule 6.1 gives no two the same. */
export const COLOUR_STAMPS: readonly { kind: ColourKind; colour: string; name: string; stamps: number }[] = [
  ...HOUSE_COLOURS.map((colour) => ({ kind: 'house' as const, colour, name: capital(colour), stamps: HOUSE_STAMPS[colour] })),
  ...COAT_COLOURS.map((colour) => ({ kind: 'coat' as const, colour, name: capital(colour), stamps: COAT_STAMPS[colour] })),
]
  .filter(({ stamps }) => stamps > 0)
  .sort((a, b) => a.stamps - b.stamps)

const KIND_WORDS: Readonly<Record<ColourKind, string>> = { house: 'house colour', coat: 'farmer coat' }

/** "house colour Honey". */
export const colourText = ({ kind, name }: { kind: ColourKind; name: string }): string => `${KIND_WORDS[kind]} ${name}`

/** What opened when the farm went from `before` stamps to `now`: "New house colour: Pond." */
export function openedTexts(before: number, now: number): string[] {
  return COLOUR_STAMPS.filter(({ stamps }) => stamps > before && stamps <= now).map(({ kind, name }) => `New ${KIND_WORDS[kind]}: ${name}.`)
}

const CARD_PLACES = 20

export interface StampPlace {
  /** 1..20. */ stamp: number
  earned: boolean
  /** Something opens here. */ opens: boolean
  /** "9 Honey" until it is earned, else "". */ text: string
  /** "9 stamps: house colour Honey, not open yet"; "" for a place that opens nothing. */ label: string
}

export interface StampCard {
  /** "7 stamps". */ heading: string
  places: StampPlace[]
}

export function stampCard({ stamps }: Pick<FarmState, 'stamps'>): StampCard {
  return {
    heading: plural(stamps, 'stamp'),
    places: Array.from({ length: CARD_PLACES }, (_, i) => {
      const stamp = i + 1
      const earned = stamp <= stamps
      const prize = COLOUR_STAMPS.find((p) => p.stamps === stamp)
      return {
        stamp,
        earned,
        opens: prize !== undefined,
        text: prize === undefined || earned ? '' : `${stamp} ${prize.name}`,
        label: prize === undefined ? '' : `${plural(stamp, 'stamp')}: ${colourText(prize)}, ${earned ? 'open' : 'not open yet'}`,
      }
    }),
  }
}

export const COLOUR_BUTTONS: readonly { kind: ColourKind; text: string }[] = [
  { kind: 'house', text: 'House' },
  { kind: 'coat', text: 'My coat' },
]

export interface ColourTile {
  colour: string
  name: string
  state: 'now' | 'open' | 'locked'
  /** "Painted now", "Open", "Opens at 9 stamps". */ text: string
  chosen: boolean
  /** Drawn on each other, the first below. */ frames: string[]
}

export interface ColourPicker {
  /** Name of the radio group. */ label: string
  tiles: ColourTile[]
  /** Art px. */ preview: { ground: string; frames: string[]; width: number; height: number }
  button: string
  /** What the button sends; null when it is disabled. */ action: LocalAction | null
  /** Why it is disabled, or null. */ reason: string | null
}

export const houseFrame = (colour: HouseColour): string => (colour === 'plain' ? 'house' : `house.${colour}`)

/** The farmer facing the player: the body of the spawn slot, with the coat over it. */
function farmerFrames(spawnIndex: number, coat: CoatColour): string[] {
  const body = `player.${spawnIndex}.down.idle`
  return coat === 'own' ? [body] : [body, `coat.${coat}.down.idle`]
}

interface Choice<C extends string> {
  kind: ColourKind
  colours: readonly C[]
  stamps: Readonly<Record<C, number>>
  now: C
  words: { label: string; now: string; button: string; same: string }
  frames(colour: C): string[]
  size: { width: number; height: number }
  action(colour: C): LocalAction
}

function pickerOf<C extends string>(choice: Choice<C>, state: Pick<FarmState, 'stamps' | 'season'>, picked: string | null, narrow: boolean): ColourPicker {
  const open = (colour: C): boolean => state.stamps >= choice.stamps[colour]
  // A locked tile can be read but not chosen, and one that the farm wears stays chosen when its stamps are missing (rule 9.3d).
  const chosen = choice.colours.find((colour) => colour === picked && open(colour)) ?? choice.now
  const tileState = (colour: C): ColourTile['state'] => (colour === choice.now ? 'now' : open(colour) ? 'open' : 'locked')
  const text = (colour: C): string => ({ now: choice.words.now, open: 'Open', locked: `${narrow ? 'At' : 'Opens at'} ${plural(choice.stamps[colour], 'stamp')}` })[tileState(colour)]
  const same = chosen === choice.now
  return {
    label: choice.words.label,
    tiles: choice.colours.map((colour) => ({
      colour,
      name: capital(colour),
      state: tileState(colour),
      text: text(colour),
      chosen: colour === chosen,
      frames: choice.frames(colour),
    })),
    preview: { ground: `ground.${state.season}.0`, frames: choice.frames(chosen), ...choice.size },
    button: choice.words.button,
    action: same ? null : choice.action(chosen),
    reason: same ? choice.words.same : null,
  }
}

/** Rules 8.4c to 8.4f. `picked` is the tile the player chose, or null for the colour in use. */
export function colourPicker(state: Pick<FarmState, 'stamps' | 'season' | 'house' | 'players'>, me: string, kind: ColourKind, picked: string | null, narrow: boolean): ColourPicker {
  const player = state.players[me]
  if (kind === 'house') {
    const house: Choice<HouseColour> = {
      kind,
      colours: HOUSE_COLOURS,
      stamps: HOUSE_STAMPS,
      now: state.house,
      words: { label: 'House colour', now: 'Painted now', button: 'Paint the house', same: 'The house has this colour now.' },
      frames: (colour) => [houseFrame(colour)],
      size: { width: 112, height: 64 },
      action: (colour) => ({ type: 'paintHouse', colour }),
    }
    return pickerOf(house, state, picked, narrow)
  }
  const coat: Choice<CoatColour> = {
    kind,
    colours: COAT_COLOURS,
    stamps: COAT_STAMPS,
    now: player?.coat ?? 'own',
    words: { label: 'My coat', now: 'Worn now', button: 'Wear this coat', same: 'You wear this coat now.' },
    frames: (colour) => farmerFrames(player?.spawnIndex ?? 0, colour),
    size: { width: 16, height: 24 },
    action: (colour) => ({ type: 'wearCoat', colour }),
  }
  return pickerOf(coat, state, picked, narrow)
}
