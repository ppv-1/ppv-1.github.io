// The pages, tabs, keys and sizes of the farm ledger, a two-page book (specs/farm/ledger.md rules 8.1 and 8.3). Pure.
import { isProductId, LOG_CATEGORIES, LOG_ON, MACHINE_IDS, MACHINES, PRODUCTS, SKILLS_ON, YEAR_GOALS_ON } from '../../engine/index.ts'
import type { FarmState, LogCategoryId, ProduceId } from '../../engine/index.ts'
import { countLog, shownItems } from './log-model.ts'
import { stepRow } from './shop-tabs.ts'
import { goalsDone } from './year-model.ts'
import type { ColourKind } from './year-model.ts'

/** Rule 8.3b. */
export const LOG_PAGE_ROWS = 16

export type ChapterId = 'skills' | LogCategoryId | 'year'

/** What the book remembers for the session: the page used last, and the House or My coat button used last. */
export interface LedgerPlace {
  page: number
  kind: ColourKind
}
export const LEDGER_START: LedgerPlace = { page: 0, kind: 'house' }

export interface LogPart {
  /** The rows of this page. */ items: readonly ProduceId[]
  /** The whole list that its counter counts. */ counted: readonly ProduceId[]
  /** This page is `part` of `parts` of its list, from 1. */ part: number
  parts: number
  /** And page `nth` of all `of` log pages, from 1. */ nth: number
  of: number
}

/** One opened pair of pages. */
export interface BookPage {
  chapter: ChapterId
  title: string
  /** Null for Skills and Year. */ log: LogPart | null
}

/** Rule 8.3c: the Pantry has a list for each machine. */
function listsOf(category: LogCategoryId, title: string): { title: string; items: readonly ProduceId[] }[] {
  const items = shownItems(category)
  if (category !== 'pantry') return [{ title, items }]
  return MACHINE_IDS.map((kind) => ({ title: `${title}: ${MACHINES[kind].name.toLowerCase()}`, items: items.filter((item) => isProductId(item) && PRODUCTS[item].machine === kind) }))
}

function logPages(): BookPage[] {
  if (!LOG_ON) return []
  const pages = LOG_CATEGORIES.flatMap(({ id, title: name }) =>
    listsOf(id, name).flatMap(({ title, items }) => {
      const parts = Math.ceil(items.length / LOG_PAGE_ROWS)
      return Array.from({ length: parts }, (_, i) => ({ chapter: id, title, items: items.slice(i * LOG_PAGE_ROWS, (i + 1) * LOG_PAGE_ROWS), counted: items, part: i + 1, parts }))
    }),
  )
  return pages.map(({ chapter, title, ...log }, i) => ({ chapter, title, log: { ...log, nth: i + 1, of: pages.length } }))
}

const PAGES: readonly BookPage[] = [
  ...(SKILLS_ON ? [{ chapter: 'skills', title: 'Skills', log: null } as const] : []),
  ...logPages(),
  ...(YEAR_GOALS_ON ? [{ chapter: 'year', title: 'Year', log: null } as const] : []),
]

/** Every page, in the order in which they are turned. */
export function bookPages(): readonly BookPage[] {
  return PAGES
}

export interface BookTab {
  chapter: ChapterId
  name: string
  icon: string
  /** "9/16" found, "2/5" goals done, "" for none. */ count: string
  /** "Crops, 9 of 16 found". */ label: string
  selected: boolean
  /** Its first page. */ page: number
}

const YEAR_ICON = 'icon.stamp'
const SKILLS_ICON = 'icon.skill.field'

/** Rule 8.1c. A chapter without pages has no tab. */
export function bookTabs(state: FarmState, page: number): BookTab[] {
  const open = PAGES[page]?.chapter
  const tab = (chapter: ChapterId, name: string, icon: string, done: number, of: number, word: string): BookTab => ({
    chapter,
    name,
    icon,
    count: of === 0 ? '' : `${done}/${of}`,
    label: of === 0 ? name : `${name}, ${done} of ${of} ${word}`,
    selected: chapter === open,
    page: PAGES.findIndex((p) => p.chapter === chapter),
  })
  const goals = goalsDone(state)
  return [
    tab('skills', 'Skills', SKILLS_ICON, 0, 0, ''),
    ...LOG_CATEGORIES.map(({ id, title }) => tab(id, title, `icon.cat.${id}`, countLog(state, shownItems(id)).found, shownItems(id).length, 'found')),
    tab('year', 'Year', YEAR_ICON, goals.done, goals.of, 'goals done'),
  ].filter((t) => t.page >= 0)
}

/** Rule 8.1f: the page after Page Up or Page Down, also for Back and Next; it stops at both ends. Null for any other key. */
export function pageByKey(key: string, page: number): number | null {
  if (key === 'PageUp') return Math.max(0, page - 1)
  if (key === 'PageDown') return Math.min(PAGES.length - 1, page + 1)
  return null
}

/** Rule 8.1g: the page after an arrow, Home or End on the tab list; null for any other key. */
export function tabByKey(tabs: readonly BookTab[], key: string): number | null {
  const next = stepRow(tabs.length, tabs.findIndex((tab) => tab.selected), key)
  return next === null ? null : (tabs[next]?.page ?? null)
}

const NARROW_WIDTH = 900
const BOOK = { width: 1096, height: 660, marginY: 44, marginX: 32 } as const
const SUMMARY_WIDTH = 1000

export interface BookLayout {
  /** Under 900 px. */ narrow: boolean
  book: { width: number; height: number }
  padY: number
  padX: number
  gap: number
  /** `open` is the width of the open chapter's tab. */ tab: { width: number; open: number; height: number; gap: number }
  stampColumns: number
  numberColumns: number
  /** CSS px of one art px in the previews. */ houseScale: number
  farmerScale: number
}

const WIDE = { padY: 16, padX: 24, gap: 12, tab: { width: 104, open: 116, height: 56, gap: 6 }, stampColumns: 10, numberColumns: 4, houseScale: 2, farmerScale: 4 } as const
const NARROW = { padY: 12, padX: 14, gap: 10, tab: { width: 92, open: 98, height: 56, gap: 6 }, stampColumns: 5, numberColumns: 3, houseScale: 1, farmerScale: 2 } as const

/** Rule 8.1d. `width` and `height` are the window's, in CSS px. */
export function bookLayout(width: number, height: number): BookLayout {
  const narrow = width < NARROW_WIDTH
  const sizes = narrow ? NARROW : WIDE
  return {
    narrow,
    ...sizes,
    book: { width: Math.min(BOOK.width, width - BOOK.marginX - sizes.tab.open), height: Math.min(BOOK.height, height - BOOK.marginY) },
  }
}

/** Rule 8.6: the summary and the year recap are the same book without tabs. */
export function summaryWidth(width: number): number {
  return Math.min(SUMMARY_WIDTH, width - BOOK.marginX)
}

const FULL_ROWS = 12
/** Rule 8.3a: the height of one row of a list with this many. */
export function logRowPx(rows: number): number {
  return rows > FULL_ROWS ? 32 : 40
}
