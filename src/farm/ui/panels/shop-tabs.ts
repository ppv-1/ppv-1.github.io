// The shop "Farm supplies": tabs, goods and keys (specs/farm/clearing.md rule 10.6). Pure. A later update adds an entry to
// SHOP_TABS before Upgrades; the cards stay as they are.
import { SWATH_WIDTH } from '../../engine/index.ts'
import type { FarmState, RejectReason, ShopItemId, UpgradeLevel } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import type { FocusDirection } from './inventory-pick.ts'
import type { MaterialLine } from './materials.ts'
import { PACK_WARNING, packRows } from './packs.ts'
import type { PackRow } from './packs.ts'
import { channelRow, chestRow, shopRows } from './rows.ts'
import type { ShopRow } from './rows.ts'
import { upgradeRows } from './upgrades.ts'
import type { UpgradeRow } from './upgrades.ts'

export const SHOP_TITLE = 'Farm supplies'
/** Tiles in a row of the shelf. */
export const SHOP_COLUMNS = 3

export type ShopTabId = 'seeds' | 'packs' | 'storage' | 'upgrades'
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

export interface ShopTab {
  id: ShopTabId
  /** At most 16 characters (rule 10.6c). */ label: string
  rows(state: FarmState, me: string, quantities: Quantities): ShopGood[]
}

export const SHOP_TABS: readonly ShopTab[] = [
  { id: 'seeds', label: 'Seeds', rows: (state, me, quantities) => itemGoods(state, quantities, (q) => [...shopRows(state, me, q), channelRow(state, me, q)]) },
  { id: 'packs', label: 'Packs', rows: (state, me) => packRows(state, me).map((row) => packGood(row, state.gold)) },
  { id: 'storage', label: 'Storage', rows: (state, me, quantities) => itemGoods(state, quantities, (q) => [chestRow(state, me, q)]) },
  { id: 'upgrades', label: 'Upgrades', rows: (state, me) => upgradeRows(state, me).map((row) => upgradeGood(row, state.gold)) },
]

export interface ShopTabView {
  id: ShopTabId
  label: string
  goods: ShopGood[]
}

/** The tabs of today in order; one without goods is left out. */
export function shopTabs(state: FarmState, me: string, quantities: Quantities, tabs: readonly ShopTab[] = SHOP_TABS): ShopTabView[] {
  return tabs.map(({ id, label, rows }) => ({ id, label, goods: rows(state, me, quantities) })).filter((tab) => tab.goods.length > 0)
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
