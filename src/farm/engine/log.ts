// The collection log (specs/farm/ledger.md rule 3). Owner: LG2. Items reach it through `bookItem` in ledger.ts, the only caller of `writeLog`.
// year-goals.ts imports this file, so it must not import year-goals.ts or ledger.ts.
import { CROP_IDS, FISH_IDS, STOCK_PRODUCT_IDS, TREE_IDS } from './common.ts'
import { LOG_CATEGORIES, MAX_LOG_COUNT, PRODUCTS, RARITIES } from './constants.ts'
import { rarityOf, withRarity } from './rarity.ts'
import type { FarmState, ItemId, LogCategoryId, ProduceId, ProductId, Rarity, WorldSettings } from './types.ts'

const CATEGORY_ITEMS: Readonly<Record<LogCategoryId, readonly ProduceId[]>> = {
  crops: CROP_IDS,
  animals: STOCK_PRODUCT_IDS,
  orchard: TREE_IDS,
  fish: FISH_IDS,
  pantry: Object.keys(PRODUCTS) as ProductId[],
}

/** Rule 3.2: the products of a category, in table order; for `pantry` machine by machine. Pure. */
export function logItems(category: LogCategoryId): readonly ProduceId[] {
  return CATEGORY_ITEMS[category]
}

/** Rule 3.4: the rarities an entry can have on this farm. Reads only. */
export function logRarities({ settings }: { settings: Pick<WorldSettings, 'rarity'> }): readonly Rarity[] {
  return settings.rarity === 'off' ? RARITIES.slice(0, 1) : RARITIES
}

/** Rule 3.5: `found` of `products`, and `entries` of `maxEntries`. */
export interface LogProgress {
  /** Products booked at any rarity. */ found: number
  products: number
  entries: number
  /** `products * logRarities(state).length`. */ maxEntries: number
}

/** Rule 3.5, for one category or for the whole log. Reads only. */
export function logProgress(state: Pick<FarmState, 'log' | 'settings'>, category?: LogCategoryId): LogProgress {
  const items = new Set<ItemId>(category === undefined ? LOG_CATEGORIES.flatMap(({ id }) => logItems(id)) : logItems(category))
  const booked = state.log.filter(({ item }) => items.has(item))
  return {
    found: new Set(booked.map(({ item }) => item)).size,
    products: items.size,
    entries: booked.length,
    maxEntries: items.size * logRarities(state).length,
  }
}

/**
 * Rules 3.1 and 3.3, called only while LOG_ON: adds `count` to the entry of this item and rarity, at most MAX_LOG_COUNT; a new entry goes
 * last, without a `rarity` key for common. MUTATES `state.log`.
 */
export function writeLog(state: FarmState, item: ProduceId, rarity: Rarity, count: number): void {
  const entry = state.log.find((e) => e.item === item && rarityOf(e) === rarity)
  if (entry === undefined) state.log.push(withRarity({ item, count }, rarity))
  else entry.count = Math.min(MAX_LOG_COUNT, entry.count + count)
}
