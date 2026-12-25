// The collection log (specs/farm/ledger.md rule 3). Owner: LG2. Items reach it through `bookItem` in ledger.ts, the only caller of `writeLog`.
// year-goals.ts imports this file, so it must not import year-goals.ts or ledger.ts.
import { CROP_IDS, FISH_IDS, STOCK_PRODUCT_IDS, TREE_IDS } from './common.ts'
import { PRODUCTS, RARITIES } from './constants.ts'
import type { FarmState, LogCategoryId, ProduceId, ProductId, Rarity, WorldSettings } from './types.ts'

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

/** TODO(LG2). Rule 3.5, for one category or for the whole log. Reads only. */
export function logProgress(state: Pick<FarmState, 'log' | 'settings'>, category?: LogCategoryId): LogProgress {
  void [state, category]
  return { found: 0, products: 0, entries: 0, maxEntries: 0 }
}

/**
 * TODO(LG2). Rules 3.1 and 3.3, called only while LOG_ON: adds `count` to the entry of this item and rarity, at most MAX_LOG_COUNT; a new entry goes
 * last, without a `rarity` key for common. MUTATES `state.log`.
 */
export function writeLog(state: FarmState, item: ProduceId, rarity: Rarity, count: number): void {
  void [state, item, rarity, count]
}
