// The log chapters of the farm ledger: rows, blanks, the entry of one product, and the counts (specs/farm/ledger.md rules 3 and 8.3). Pure.
import {
  FISHING_ON,
  isFishId,
  isProductId,
  ITEM_NAMES,
  LOG_CATEGORIES,
  logItems,
  logRarities,
  MACHINES_ON,
  ORCHARD_ON,
  PENS_ON,
  PRODUCTS,
  rarityOf,
  sellPrice,
  STOCK_PRODUCT_IDS,
  TREE_IDS,
  WILD_CROPS,
  WILD_SEEDS_ON,
} from '../../engine/index.ts'
import type { FarmState, ItemId, LogCategoryId, ProduceId, Rarity } from '../../engine/index.ts'
import type { BookPage } from './book.ts'
import { rarityWord } from './rarity-text.ts'

type Logged = Pick<FarmState, 'log' | 'settings'>

export const UNSEEN_FRAME = 'log.unseen'
const UNSEEN_NAME = 'Not found yet'
const UNSEEN_TEXT = 'Ship it, or give it to a season order, and it is written down here.'
const NONE_TEXT = 'none yet'

const has = (ids: readonly ItemId[], item: ItemId): boolean => ids.includes(item)

/** False for a product of a feature that is not released: the log then says nothing about it. */
function released(item: ProduceId): boolean {
  if (isProductId(item)) return MACHINES_ON && released(PRODUCTS[item].raw)
  if (isFishId(item)) return FISHING_ON
  if (has(STOCK_PRODUCT_IDS, item)) return PENS_ON
  if (has(TREE_IDS, item)) return ORCHARD_ON
  return WILD_SEEDS_ON || !has(WILD_CROPS, item)
}

/** The products a category shows, in table order; [] means that it has no chapter. */
export function shownItems(category: LogCategoryId): readonly ProduceId[] {
  return logItems(category).filter(released)
}

/** The count of each rarity ever booked of one product; a rarity without an entry is left out. */
function countsOf({ log }: Pick<FarmState, 'log'>, item: ProduceId): Map<Rarity, number> {
  return new Map(log.filter((entry) => entry.item === item).map((entry) => [rarityOf(entry), entry.count]))
}

/** Rule 3.5 for these products: `logProgress` counts whole categories, and a machine has a counter of its own. */
export function countLog(state: Pick<FarmState, 'log'>, items: readonly ProduceId[]): { found: number; entries: number } {
  const booked = state.log.filter(({ item }) => has(items, item))
  return { found: new Set(booked.map(({ item }) => item)).size, entries: booked.length }
}

/** "Found 32 of 83 products, 73 of 415 entries." */
function footText(state: Logged): string {
  const items = LOG_CATEGORIES.flatMap(({ id }) => shownItems(id))
  const { found, entries } = countLog(state, items)
  return `Found ${found} of ${items.length} products, ${entries} of ${items.length * logRarities(state).length} entries.`
}

/** "34 of 83 products in the log". */
export function logSumText(state: Logged): string {
  const items = LOG_CATEGORIES.flatMap(({ id }) => shownItems(id))
  return `${countLog(state, items).found} of ${items.length} products in the log`
}

export interface LogRow {
  item: ProduceId
  found: boolean
  /** "Not found yet" hides the name (rule 8.3e). */ name: string
  frame: string
  /** One for each rarity the farm can have, in rarity order; [] when not found. */ pips: { frame: 'icon.pip.full' | 'icon.pip.open' }[]
  /** "Flarecurl: Common 96, Rare none yet"; "Not found yet". */ label: string
}

export interface LogPageView {
  /** "Pantry: pulp press". */ title: string
  /** "2 of 2" when the list has more than one page, else "". */ partText: string
  /** "9 of 16 found", of the whole list and not only of this page. */ foundText: string
  rows: LogRow[]
  /** "Page 1 of 10". */ pageText: string
}

function rowOf(state: Logged, item: ProduceId): LogRow {
  const counts = countsOf(state, item)
  if (counts.size === 0) return { item, found: false, name: UNSEEN_NAME, frame: UNSEEN_FRAME, pips: [], label: UNSEEN_NAME }
  const rarities = logRarities(state)
  return {
    item,
    found: true,
    name: ITEM_NAMES[item],
    frame: `item.${item}`,
    pips: rarities.map((rarity) => ({ frame: counts.has(rarity) ? 'icon.pip.full' : 'icon.pip.open' })),
    label: `${ITEM_NAMES[item]}: ${rarities.map((rarity) => `${rarityWord(rarity)} ${counts.get(rarity) ?? NONE_TEXT}`).join(', ')}`,
  }
}

/** The left page of a log chapter; null for Skills and Year. */
export function logPage(state: Logged, { title, log }: BookPage): LogPageView | null {
  if (log === null) return null
  return {
    title,
    partText: log.parts > 1 ? `${log.part} of ${log.parts}` : '',
    foundText: `${countLog(state, log.counted).found} of ${log.counted.length} found`,
    rows: log.items.map((item) => rowOf(state, item)),
    pageText: `Page ${log.nth} of ${log.of}`,
  }
}

export interface LogRarityRow {
  rarity: Rarity
  word: string
  /** The product. */ frame: string
  /** The frame round it; null for the dashed empty one. */ ring: string | null
  /** "312", "none yet". */ countText: string
  /** "50 gold each"; "" when never booked. */ priceText: string
}

export interface LogEntryView {
  found: boolean
  name: string
  frame: string
  /** How it gets into the log; null when it is there. */ text: string | null
  rarities: LogRarityRow[]
  footText: string
}

/** The right page of a log chapter. */
export function logEntry(state: Logged, item: ProduceId): LogEntryView {
  const counts = countsOf(state, item)
  const foot = footText(state)
  if (counts.size === 0) return { found: false, name: UNSEEN_NAME, frame: UNSEEN_FRAME, text: UNSEEN_TEXT, rarities: [], footText: foot }
  return {
    found: true,
    name: ITEM_NAMES[item],
    frame: `item.${item}`,
    text: null,
    rarities: logRarities(state).map((rarity) => {
      const count = counts.get(rarity)
      return {
        rarity,
        word: rarityWord(rarity),
        frame: `item.${item}`,
        ring: count === undefined ? null : `log.frame.${rarity}`,
        countText: count === undefined ? NONE_TEXT : String(count),
        priceText: count === undefined ? '' : `${sellPrice(item, rarity) ?? 0} gold each`,
      }
    }),
    footText: foot,
  }
}
