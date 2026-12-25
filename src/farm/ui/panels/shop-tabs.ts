// The shop "Farm supplies": tabs, goods and keys (specs/farm/clearing.md rule 10.6). Pure. A later update adds an entry to
// SHOP_TABS before Upgrades; the cards stay as they are. The Stock tab has sections (specs/farm/stock.md rule 15.1), and so
// has Pond and pantry, but there one index holds them all (specs/farm/pantry.md rule 7.5).
import {
  COMPOST_ON,
  DECOR_ON,
  FISHING_ON,
  isMachineId,
  isStockItemId,
  ITEM_NAMES,
  machineLimit,
  MACHINES_ON,
  MAX_PENS,
  MAX_TREES,
  ORCHARD_ON,
  PENS_ON,
  placedMachines,
  SPECIES,
  speciesOfCrate,
  STORAGE_ON,
  SWATH_WIDTH,
  treeOfSapling,
} from '../../engine/index.ts'
import type { FarmState, RejectReason, ShopItemId, UpgradeLevel } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { counterText } from '../messages.ts'
import type { FocusDirection } from './inventory-pick.ts'
import type { MaterialLine } from './materials.ts'
import { isPantryItem, machineExample, pantryPoints } from './pantry-text.ts'
import type { PantryExample } from './pantry-text.ts'
import { PACK_WARNING, packRows } from './packs.ts'
import type { PackRow } from './packs.ts'
import { channelRow, chestRow, pantryRows, shopRows, stockRows } from './rows.ts'
import type { ShopRow } from './rows.ts'
import { stockPoints } from './stock-points.ts'
import type { StockPoint } from './stock-points.ts'
import { upgradeRows } from './upgrades.ts'
import type { UpgradeRow } from './upgrades.ts'

export const SHOP_TITLE = 'Farm supplies'
/** Tiles in a row of the shelf. */
export const SHOP_COLUMNS = 3

/** True when the shop sells more than the old sheet has room for: chests or anything of the updates after it. */
export function hasSupplies(): boolean {
  return STORAGE_ON || PENS_ON || ORCHARD_ON || COMPOST_ON || DECOR_ON || FISHING_ON || MACHINES_ON
}

export type ShopTabId = 'seeds' | 'packs' | 'storage' | 'stock' | 'pantry' | 'upgrades'
export type StockSectionId = 'animals' | 'orchard' | 'yard' | 'fishing' | 'machines'
/** The typed quantities; missing gives 1. */
export type Quantities = Readonly<Partial<Record<ShopItemId, number>>>

/** One tile on the shelf, and the ticket when it is picked. */
export interface ShopGood {
  /** Unique in the shop and stable. */ id: string
  name: string
  /** Atlas frame. */ frame: string
  /** On the tile: "20 gold", "Level 1, 250 gold", "Level 3, the last". */ priceText: string
  /** The farm cannot pay the gold for one. */ goldShort: boolean
  /** On the tile, for one. */ tileMaterials: MaterialLine[]
  /** Under the name on the ticket: "20 gold each", "Level 1, going to 2". */ line: string
  facts: string
  /** In place of `facts` when not empty. */ points: StockPoint[]
  /** "3 of 4 placed", or null. */ placed: string | null
  /** One box for each the farm may place, beside the point "Placed"; only for machines. */ boxes?: { filled: number; total: number } | null
  /** What one load is worth; only for machines. */ example?: PantryExample | null
  /** The two strips of five squares, for a tool that gets wider. */
  widths: { now: number; next: number | null; /** "level 2". */ nextLabel: string } | null
  /** The key of the quantity map; null for packs and upgrades. */ item: ShopItemId | null
  /** Null: no quantity field. */ quantity: number | null
  /** Gold for the whole quantity; null at the last level. */ total: number | null
  /** On the ticket, for the whole quantity. */ materials: MaterialLine[]
  /** "Buy 3 for 60", "Upgrade for 250", "Best there is". */ button: string
  disabledReason: RejectReason | null
  disabledText: string | null
  /** What the button sends; null at the last level. */ action: LocalAction | null
}

function itemGood(row: ShopRow, single: ShopRow, gold: number): ShopGood {
  return {
    id: row.item,
    name: row.name,
    frame: `item.${row.item}`,
    priceText: `${row.price} gold`,
    goldShort: gold < row.price,
    tileMaterials: single.materials,
    line: `${row.price} gold each`,
    facts: row.facts,
    points: [],
    placed: null,
    widths: null,
    item: row.item,
    quantity: row.quantity,
    total: row.total,
    materials: row.materials,
    button: `Buy ${row.quantity} for ${row.total}`,
    disabledReason: row.disabledReason,
    disabledText: row.disabledText,
    action: { type: 'buy', item: row.item, count: row.quantity },
  }
}

/** The goods of `rows`, each with its own quantity on the ticket and the price of one on its tile. */
function itemGoods(state: FarmState, quantities: Quantities, rows: (quantities: Quantities) => (ShopRow | null)[]): ShopGood[] {
  const singles = rows({})
  return rows(quantities).flatMap((row, i) => (row === null ? [] : [itemGood(row, singles[i] ?? row, state.gold)]))
}

function packGood(row: PackRow, gold: number): ShopGood {
  return {
    id: `pack.${row.size}`,
    name: row.name,
    frame: 'icon.pack',
    priceText: `${row.price} gold`,
    goldShort: gold < row.price,
    tileMaterials: [],
    line: 'One pack a day for the whole farm.',
    facts: PACK_WARNING,
    points: [],
    placed: null,
    widths: null,
    item: null,
    quantity: null,
    total: row.price,
    materials: [],
    button: `Buy for ${row.price}`,
    disabledReason: row.disabledReason,
    disabledText: row.disabledText,
    action: { type: 'buyPack', size: row.size },
  }
}

function upgradeGood(row: UpgradeRow, gold: number): ShopGood {
  const { level, price } = row
  const next = (level + 1) as UpgradeLevel
  const last = `Level ${level}, the last`
  return {
    id: `upgrade.${row.line}`,
    name: row.name,
    frame: row.frame,
    priceText: price === null ? last : `Level ${level}, ${price} gold`,
    goldShort: price !== null && gold < price,
    tileMaterials: row.materials,
    line: price === null ? last : `Level ${level}, going to ${next}`,
    facts: `${row.effect}.`,
    points: [],
    placed: null,
    widths: row.line === 'sluice' ? null : { now: SWATH_WIDTH[level - 1] ?? 1, next: SWATH_WIDTH[level] ?? null, nextLabel: `level ${next}` },
    item: null,
    quantity: null,
    total: price,
    materials: row.materials,
    button: price === null ? 'Best there is' : `Upgrade for ${price}`,
    disabledReason: row.disabledReason,
    disabledText: row.disabledText,
    action: price === null ? null : { type: 'upgrade', line: row.line, level: next },
  }
}

/** One part of the Stock or the Pond and pantry tab. */
export interface ShopSectionView {
  id: StockSectionId
  label: string
  /** "24 of 24 placed", in the heading; null where no limit holds for the whole section. */ placed: string | null
  /** Why nothing of the section can be bought, under the heading; null below the limit. */ limitText: string | null
  goods: ShopGood[]
}

const SECTIONS: readonly { id: StockSectionId; label: string }[] = [
  { id: 'animals', label: 'Animals' },
  { id: 'orchard', label: 'Orchard' },
  { id: 'yard', label: 'Yard' },
]

function sectionOf(item: ShopItemId | null): StockSectionId {
  if (item === 'pen' || item === 'feedMix' || speciesOfCrate(item) !== null) return 'animals'
  return treeOfSapling(item) === null ? 'yard' : 'orchard'
}

/** A row of the Stock tab. At the farm's limit it can be read but not bought (rule 15.1g). */
function stockGood(state: FarmState, good: ShopGood): ShopGood {
  const { item, quantity, total } = good
  if (!isStockItemId(item)) return good
  const pens = Object.keys(state.pens).length
  const full = item === 'pen' ? pens >= MAX_PENS : treeOfSapling(item) !== null && Object.keys(state.trees).length >= MAX_TREES
  // Being at the counter in opening hours comes first, as for every other good.
  const limited = full && good.disabledReason !== 'shopClosed' && good.disabledReason !== 'notAtShop'
  const species = speciesOfCrate(item)
  return {
    ...good,
    name: species === null ? ITEM_NAMES[item] : SPECIES[species].name,
    points: stockPoints(item),
    placed: item === 'pen' ? `${pens} of ${MAX_PENS} placed` : null,
    button: quantity === 1 ? `Buy for ${total}` : good.button,
    ...(limited ? { disabledReason: 'limitReached' as const, disabledText: counterText('limitReached') } : {}),
  }
}

function stockSections(state: FarmState, me: string, quantities: Quantities): ShopSectionView[] {
  const goods = itemGoods(state, quantities, (q) => stockRows(state, me, q)).map((good) => stockGood(state, good))
  const trees = Object.keys(state.trees).length
  return SECTIONS.map(({ id, label }) => ({
    id,
    label,
    placed: id === 'orchard' ? `${trees} of ${MAX_TREES} placed` : null,
    limitText: id === 'orchard' && trees >= MAX_TREES ? counterText('limitReached') : null,
    goods: goods.filter((good) => sectionOf(good.item) === id),
  })).filter((section) => section.goods.length > 0)
}

/** Pantry.md rule 7.5. The engine sells past the farm's limit, the page does not. */
const FARM_FULL_TEXT = 'The farm has all it can use.'

function pantryGood(state: FarmState, row: ShopRow): ShopGood {
  const good = itemGood(row, row, state.gold)
  const { item, price } = row
  if (!isPantryItem(item)) return good
  const costs = { word: 'Costs', text: [`${price} gold`, ...row.materials.map(({ text }) => text)].join(', ') }
  const one = { ...good, quantity: null, button: `Buy for ${price}` }
  if (!isMachineId(item)) return { ...one, points: [...pantryPoints(state, item), costs] }
  const [filled, total] = [placedMachines(state, item), machineLimit(state)]
  // Being at the counter in opening hours comes first, as for every other good.
  const limited = filled >= total && good.disabledReason !== 'shopClosed' && good.disabledReason !== 'notAtShop'
  return {
    ...one,
    points: [...pantryPoints(state, item), costs, { word: 'Placed', text: `${filled} of ${total}` }],
    placed: `${filled} of ${total} placed`,
    boxes: { filled, total },
    example: machineExample(item),
    ...(limited ? { disabledReason: 'limitReached' as const, disabledText: FARM_FULL_TEXT } : {}),
  }
}

function pantrySections(state: FarmState, me: string): ShopSectionView[] {
  const goods = pantryRows(state, me).map((row) => pantryGood(state, row))
  const section = (id: StockSectionId, label: string, keep: (good: ShopGood) => boolean): ShopSectionView => ({ id, label, placed: null, limitText: null, goods: goods.filter(keep) })
  return [section('fishing', 'Fishing', ({ item }) => item === 'withyRod'), section('machines', 'Machines', ({ item }) => isMachineId(item))].filter((s) => s.goods.length > 0)
}

export interface ShopTab {
  id: ShopTabId
  /** At most 16 characters (rule 10.6c). */ label: string
  rows(state: FarmState, me: string, quantities: Quantities): ShopGood[]
  /** A tab with a section index: its sections, in place of `rows`. */ sections?(state: FarmState, me: string, quantities: Quantities): ShopSectionView[]
}

export const SHOP_TABS: readonly ShopTab[] = [
  { id: 'seeds', label: 'Seeds', rows: (state, me, quantities) => itemGoods(state, quantities, (q) => [...shopRows(state, me, q), channelRow(state, me, q)]) },
  { id: 'packs', label: 'Packs', rows: (state, me) => packRows(state, me).map((row) => packGood(row, state.gold)) },
  { id: 'storage', label: 'Storage', rows: (state, me, quantities) => itemGoods(state, quantities, (q) => [chestRow(state, me, q)]) },
  { id: 'stock', label: 'Stock', rows: () => [], sections: stockSections },
  { id: 'pantry', label: 'Pond and pantry', rows: () => [], sections: pantrySections },
  { id: 'upgrades', label: 'Upgrades', rows: (state, me) => upgradeRows(state, me).map((row) => upgradeGood(row, state.gold)) },
]

export interface ShopTabView {
  id: ShopTabId
  label: string
  /** Of every section together. */ goods: ShopGood[]
  /** [] for a tab without a section index. */ sections: ShopSectionView[]
}

/** The tabs of today in order; one without goods is left out. */
export function shopTabs(state: FarmState, me: string, quantities: Quantities, tabs: readonly ShopTab[] = SHOP_TABS): ShopTabView[] {
  return tabs
    .map((tab) => {
      const sections = tab.sections?.(state, me, quantities) ?? []
      return { id: tab.id, label: tab.label, goods: tab.sections === undefined ? tab.rows(state, me, quantities) : sections.flatMap((s) => s.goods), sections }
    })
    .filter((tab) => tab.goods.length > 0)
}

/** The open tab and the picked tile. A tab or a tile that is gone gives the first one (rule 10.6h). */
export function pickGood(tabs: readonly ShopTabView[], tabId: ShopTabId, goodId: string | null): { tab: ShopTabView; good: ShopGood } | null {
  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0]
  const good = tab?.goods.find((g) => g.id === goodId) ?? tab?.goods[0]
  return tab === undefined || good === undefined ? null : { tab, good }
}

/** Rule 10.6g: the tab a key goes to, by `event.key`; null when it is no key of a tab list. */
export function stepTab(tabs: readonly { id: ShopTabId }[], current: ShopTabId, key: string): ShopTabId | null {
  const at = tabs.findIndex((tab) => tab.id === current)
  switch (key) {
    case 'ArrowLeft':
      return tabs.at(at <= 0 ? -1 : at - 1)?.id ?? null
    case 'ArrowRight':
      return tabs[(at + 1) % tabs.length]?.id ?? null
    case 'Home':
      return tabs[0]?.id ?? null
    case 'End':
      return tabs.at(-1)?.id ?? null
    default:
      return null
  }
}

/** Arrow keys over the tiles by row and column; stops at the edges. */
export function stepTile(count: number, index: number, direction: FocusDirection): number {
  const column = index % SHOP_COLUMNS
  const to = { left: column === 0 ? index : index - 1, right: column === SHOP_COLUMNS - 1 ? index : index + 1, up: index - SHOP_COLUMNS, down: index + SHOP_COLUMNS }[direction]
  return to < 0 || to >= count ? index : to
}

/** The open section and the picked row; what is gone gives the first one. Null for a tab without sections. */
export function pickSection(tab: ShopTabView, sectionId: StockSectionId | null, goodId: string | null): { section: ShopSectionView; good: ShopGood } | null {
  const section = tab.sections.find((s) => s.id === sectionId) ?? tab.sections[0]
  const good = section?.goods.find((g) => g.id === goodId) ?? section?.goods[0]
  return section === undefined || good === undefined ? null : { section, good }
}

/** Stock.md rule 15.1d: the section a key goes to, by `event.key`; null when it is no key of the index. */
export function stepSection(sections: readonly { id: StockSectionId }[], current: StockSectionId, key: string): StockSectionId | null {
  const at = sections.findIndex((section) => section.id === current)
  switch (key) {
    case 'ArrowUp':
      return sections.at(at <= 0 ? -1 : at - 1)?.id ?? null
    case 'ArrowDown':
      return sections[(at + 1) % sections.length]?.id ?? null
    case 'Home':
      return sections[0]?.id ?? null
    case 'End':
      return sections.at(-1)?.id ?? null
    default:
      return null
  }
}

/** The row a key goes to; Up and Down stop at the edges. Null when it is no key of the rows. */
export function stepRow(count: number, index: number, key: string): number | null {
  switch (key) {
    case 'ArrowUp':
      return Math.max(0, index - 1)
    case 'ArrowDown':
      return Math.min(count - 1, index + 1)
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}
