// Plain row data for the shop and shipping panels (specs/farm/ui.md rule 8). Pure.
import {
  CHEST_SLOTS,
  CROPS,
  ITEM_NAMES,
  MAX_STACK,
  SEASONS,
  SHOP_CLOSE_MINUTE,
  SHOP_OPEN_MINUTE,
  STORAGE_ON,
  binValue,
  isShopOpen,
  isStockItemId,
  rarityOf,
  sellPrice,
  shopMaterials,
  shopStock,
  validateIntent,
  WILD_CROPS,
} from '../../engine/index.ts'
import type { BoughtEvent, FarmState, ItemId, ProduceId, Rarity, RejectReason, ShopItemId } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { counterText, REJECT_MESSAGES } from '../messages.ts'
import { isPantryItem, pantryFacts } from './pantry-text.ts'
import { materialLines } from './materials.ts'
import type { MaterialLine } from './materials.ts'
import { stackName } from './rarity-text.ts'
import { pointsText } from './stock-points.ts'

export const MIN_QUANTITY = 1
export const MAX_QUANTITY = MAX_STACK

/** A typed quantity clamped to 1..`max` (default 99): non-numbers give 1, fractions round down. */
export function clampQuantity(value: number, max: number = MAX_QUANTITY): number {
  if (!Number.isFinite(value)) return MIN_QUANTITY
  return Math.min(Math.max(Math.floor(value), MIN_QUANTITY), Math.max(MIN_QUANTITY, max))
}

/** One item on sale. `disabledText` non-null means Buy is disabled and the text is shown next to it. */
export interface ShopRow {
  item: ShopItemId
  /** "Dewbulb seeds". */ name: string
  /** Gold per seed. */ price: number
  /** The requested quantity clamped to 1..99. */ quantity: number
  /** price * quantity. */ total: number
  /** What the whole quantity costs besides gold; [] for none. */ materials: MaterialLine[]
  /** `validateIntent` of `buy { item, count: quantity }`, or null when Buy is enabled. */
  disabledReason: RejectReason | null
  /** `counterText(disabledReason)`, or null. */
  disabledText: string | null
  /** `cropFacts(item)`: growth, seasons and price, shown under the price (rule 17.2). */
  facts: string
}

/** The crop a seed or produce item belongs to, or null for tools. */
function cropOfItem(item: ItemId) {
  const id = item.replace(/Seed$/, '')
  return Object.values(CROPS).find((crop) => crop.id === id) ?? null
}

/** "Spring, summer": the first letter upper-cased, the rest lower-case. All four give "Every season". */
export function seasonsText(seasons: readonly string[]): string {
  const text = seasons.length === SEASONS.length ? 'every season' : seasons.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "Ripe in 3 days. Spring. Sells for 50 gold." (rule 17.2); null for tools and materials. A rare stack names its own price. */
export function cropFacts(item: ItemId, rarity: Rarity = 'common'): string | null {
  const crop = cropOfItem(item)
  if (crop === null) {
    const price = sellPrice(item, rarity)
    return isStockItemId(item) ? pointsText(item) : price === null ? null : `Sells for ${price} gold.`
  }
  const ripe = `Ripe in ${crop.growthDays} days${crop.regrowDays === null ? '' : `, regrows in ${crop.regrowDays}`}`
  const wild = (WILD_CROPS as readonly string[]).includes(crop.id) ? ' Often gives its seed back.' : ''
  return `${ripe}. ${seasonsText(crop.seasons)}. Sells for ${sellPrice(crop.id, rarity) ?? crop.sellPrice} gold.${wild}`
}

/** The line under the Channels heading (almanac.md rule 9.2). */
export const CHANNEL_FACTS = 'Waters the 8 tiles around it each morning, if the pond reaches it.'
export const CHEST_FACTS = `Holds ${CHEST_SLOTS} stacks. Everyone on the farm shares it. Place it on free soil.`

function rowsFor(state: FarmState, playerId: string, quantities: Readonly<Partial<Record<ShopItemId, number>>>, keep: (item: ShopItemId) => boolean): ShopRow[] {
  return shopStock(state).filter(({ item }) => keep(item)).map(({ item, price }) => {
    const quantity = clampQuantity(quantities[item] ?? MIN_QUANTITY)
    const reason = validateIntent(state, { type: 'buy', t: state.time, playerId, item, count: quantity })
    return {
      item,
      name: ITEM_NAMES[item],
      price,
      quantity,
      total: price * quantity,
      materials: materialLines(state, playerId, shopMaterials(state, item, quantity)),
      disabledReason: reason,
      disabledText: reason === null ? null : counterText(reason),
      facts: cropFacts(item) ?? (isPantryItem(item) ? pantryFacts(state, item) : item === 'chest' ? CHEST_FACTS : CHANNEL_FACTS),
    }
  })
}

/** Today's seeds in shop order. `quantities` holds the panel's typed values per item (missing gives 1). */
export function shopRows(state: FarmState, playerId: string, quantities: Readonly<Partial<Record<ShopItemId, number>>>): ShopRow[] {
  return rowsFor(state, playerId, quantities, (item) => item !== 'channel' && item !== 'chest' && !isStockItemId(item) && !isPantryItem(item))
}

/** The channel row, under its own heading; null when the shop does not stock it. */
export function channelRow(state: FarmState, playerId: string, quantities: Readonly<Partial<Record<ShopItemId, number>>>): ShopRow | null {
  return rowsFor(state, playerId, quantities, (item) => item === 'channel')[0] ?? null
}

/** The storage chest; null until the shop sells it. */
export function chestRow(state: FarmState, playerId: string, quantities: Readonly<Partial<Record<ShopItemId, number>>>): ShopRow | null {
  return rowsFor(state, playerId, quantities, (item) => item === 'chest')[0] ?? null
}

/** What the Stock update sells, in shop order; [] while its features are off. */
export function stockRows(state: FarmState, playerId: string, quantities: Readonly<Partial<Record<ShopItemId, number>>>): ShopRow[] {
  return rowsFor(state, playerId, quantities, isStockItemId)
}

/** The rod and the machines, in shop order and one at a time; [] while their features are off. */
export function pantryRows(state: FarmState, playerId: string): ShopRow[] {
  return rowsFor(state, playerId, {}, isPantryItem)
}

export function hhmm(dayMinute: number): string {
  const h = Math.floor(dayMinute / 60) % 24
  const m = dayMinute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** The opening hours line: "Open now, 09:00 to 18:00" or "Closed. Open 09:00 to 18:00". */
export function shopHoursText(state: FarmState): string {
  const hours = `${hhmm(SHOP_OPEN_MINUTE)} to ${hhmm(SHOP_CLOSE_MINUTE)}`
  return isShopOpen(state) ? `Open now, ${hours}` : `Closed. Open ${hours}`
}

/** The result line after a buy: "Bought 3 Dewbulb seeds for 60 gold." */
export function boughtText(event: Pick<BoughtEvent, 'item' | 'count' | 'cost'>): string {
  return `Bought ${event.count} ${ITEM_NAMES[event.item]} for ${event.cost} gold.`
}

/** The toast the other players get (almanac.md rule 7.3). */
export function boughtToast(event: Pick<BoughtEvent, 'item' | 'count' | 'cost'>, buyer: string): string {
  return `${buyer} bought ${event.count} ${ITEM_NAMES[event.item]} for ${event.cost} gold.`
}

/** One inventory slot holding produce. Ship sends `ship { slot, count }`; Ship all uses `count`. */
export interface ShipRow {
  /** Inventory slot, 0..23. */ slot: number
  item: ProduceId
  /** Absent in the stack means common. */ rarity: Rarity
  /** "Epic Dewbulb". */ name: string
  /** Items in the slot. */ count: number
  /** Gold per item at day end, at this rarity. */ valueEach: number
  /** count * valueEach. */ valueAll: number
  /** `validateIntent` of `ship { slot, count: 1 }`, or null when Ship is enabled. */
  disabledReason: RejectReason | null
  disabledText: string | null
}

/** One bin entry, in bin order. */
export interface BinLine {
  item: ProduceId
  rarity: Rarity
  /** "Epic Dewbulb". */ name: string
  count: number
  valueEach: number
  /** count * valueEach. */ value: number
}

export interface ShipPanelData {
  /** Produce slots of the player, in slot order. Empty when they hold no produce. */ rows: ShipRow[]
  /** The bin's contents. Empty array: show the empty state. */ bin: BinLine[]
  /** `binValue(state)`: what the bin pays at day end. */ binTotal: number
}

// sellPrice is null exactly for tools and seeds (game.md rule 19).
function isProduce(item: ItemId): item is ProduceId {
  return sellPrice(item) !== null
}

export function shipRows(state: FarmState, playerId: string): ShipPanelData {
  const rows: ShipRow[] = []
  const player = state.players[playerId]
  player?.inventory.forEach((stack, slot) => {
    if (stack === null || !isProduce(stack.item)) return
    const rarity = rarityOf(stack)
    const valueEach = sellPrice(stack.item, rarity) ?? 0
    const reason = validateIntent(state, { type: 'ship', t: state.time, playerId, slot, count: 1 })
    rows.push({
      slot,
      item: stack.item,
      rarity,
      name: stackName(stack.item, rarity),
      count: stack.count,
      valueEach,
      valueAll: valueEach * stack.count,
      disabledReason: reason,
      disabledText: reason === null ? null : REJECT_MESSAGES[reason],
    })
  })
  const bin: BinLine[] = []
  // The bin only ever holds produce (game.md rule 11.3); the guard narrows ItemStack's wider item type.
  for (const entry of state.bin) {
    const { item, count } = entry
    if (!isProduce(item)) continue
    const rarity = rarityOf(entry)
    const valueEach = sellPrice(item, rarity) ?? 0
    bin.push({ item, rarity, name: stackName(item, rarity), count, valueEach, value: valueEach * count })
  }
  return { rows, bin, binTotal: binValue(state) }
}

/**
 * The refusal text shared by every row (for example `notAtBin`), shown once under the sheet head instead of on each
 * row (rule 8, shipping row). Null when there are no rows, one row is enabled, or the rows differ.
 */
export function sharedReason(rows: readonly { disabledText: string | null }[]): string | null {
  const first = rows[0]?.disabledText ?? null
  if (first === null) return null
  return rows.every((row) => row.disabledText === first) ? first : null
}

export interface ShipAll {
  /** Lowest slot first. Send every one: if one is refused, the rest still go. */ actions: Extract<LocalAction, { type: 'ship' }>[]
  /** Why the button is disabled, or null. */ disabledText: string | null
}

/** "Ship all produce" (clearing.md rule 7.2); null until storage is released. */
export function shipAll(state: FarmState, playerId: string): ShipAll | null {
  if (!STORAGE_ON) return null
  const { rows } = shipRows(state, playerId)
  return {
    actions: rows.map(({ slot, count }) => ({ type: 'ship', slot, count })),
    disabledText: rows.length === 0 ? 'You have no produce to ship.' : sharedReason(rows),
  }
}
