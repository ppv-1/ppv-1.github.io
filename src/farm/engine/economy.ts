// Seed shop and shipping bin (specs/farm/game.md rule 11). Owner: Group B, task FE9.
// Depends on: common, map (COUNTER_TILE, BIN_TILE), clock (isShopOpen), crops (growsIn, sellPrice),
// inventory (canAdd, addItems, removeFromSlot), materials, rarity.
//
// Intent module contract (same in players, movement, actions, day-end): `check<X>(state, intent)` runs the whole
// rule-15.2 row for that intent in order and returns the first failing reason or null; it never mutates.
// `apply<X>(state, intent, events)` assumes the check returned null, MUTATES state and appends its events with
// `t = state.time` (the tick boundary T; farm.ts advances `time` only after the tick). The dispatcher and the
// `rejected` event live in farm.ts.
import { isShopOpen } from './clock.ts'
import { addTally, checkAwakeActor, getPlayer, isProduceId, MACHINE_IDS, playerInReach, seedOf, SHOP_CROP_IDS } from './common.ts'
import { CHANNEL_PRICE, CHEST_PRICE, FISHING_ON, MACHINES, MACHINES_ON, MAX_BIN_COUNT, ROD_PRICE, STORAGE_ON } from './constants.ts'
import { cropDef, growsIn, sellPrice } from './crops.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import { BIN_TILE, COUNTER_TILE } from './map.ts'
import { copyBag, shopMaterials, takeMaterials } from './materials.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { stockOffers } from './stock-shop.ts'
import type { BuyIntent, FarmState, GameEvent, RejectReason, ShipIntent, ShopItemId, ShopOffer } from './types.ts'

/** Rule 11.2: `{ item: seedOf(crop), price: seedPrice }` for every shop crop that grows in `state.season`, in CROPS
 * table order (spring: dewbulbSeed 20, sunpodSeed 40), then the channel (almanac.md rule 5.1) the chest (clearing.md rule 6.1) the goods of stock.md, and the rod and the machines of pantry.md, sold all year. Reads only; returns new objects. */
export function shopStock(state: FarmState): ShopOffer[] {
  const offers: ShopOffer[] = []
  for (const crop of SHOP_CROP_IDS) {
    const price = cropDef(crop).seedPrice
    if (price !== null && growsIn(crop, state.season)) offers.push({ item: seedOf(crop), price })
  }
  offers.push({ item: 'channel', price: CHANNEL_PRICE })
  if (STORAGE_ON) offers.push({ item: 'chest', price: CHEST_PRICE })
  offers.push(...stockOffers(state))
  if (FISHING_ON) offers.push({ item: 'withyRod', price: ROD_PRICE })
  if (MACHINES_ON) offers.push(...MACHINE_IDS.map((item) => ({ item, price: MACHINES[item].price })))
  return offers
}

/** Today's price of one `item`, or null when the shop does not sell it today (out of season, a pack or wild seed, or anything whose switch is off). */
function priceOf(state: FarmState, item: ShopItemId): number | null {
  return shopStock(state).find((offer) => offer.item === item)?.price ?? null
}

/** Rule 11.3: sum of `count * sellPrice(item, rarity)` over `state.bin`, what the bin would pay now. Reads only. */
export function binValue(state: FarmState): number {
  let total = 0
  for (const entry of state.bin) total += entry.count * (sellPrice(entry.item, rarityOf(entry)) ?? 0)
  return total
}

/**
 * Rule 15.2 `buy` row, in order: `unknownPlayer`, `asleep` (common.checkAwakeActor), `notAtShop` (COUNTER_TILE
 * not in reach), `shopClosed` (!isShopOpen), `notInStock` (`item` is not in `shopStock`), `alreadyOwned` (a second rod, pantry.md rule 1.1),
 * `notEnoughGold` (price * count > gold), `notEnoughItems` (materials, clearing.md rule 5.4), `inventoryFull` (!canAdd once the materials are out). Reads only.
 */
export function checkBuy(state: FarmState, intent: BuyIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, COUNTER_TILE.x, COUNTER_TILE.y)) return 'notAtShop'
  if (!isShopOpen(state)) return 'shopClosed'
  const price = priceOf(state, intent.item)
  if (price === null) return 'notInStock'
  if (intent.item === 'withyRod' && (intent.count > 1 || player.inventory.some((slot) => slot?.item === 'withyRod'))) return 'alreadyOwned'
  if (price * intent.count > state.gold) return 'notEnoughGold'
  const bag = copyBag(player.inventory)
  if (!takeMaterials(bag, shopMaterials(state, intent.item, intent.count))) return 'notEnoughItems'
  if (!canAdd(bag, intent.item, intent.count)) return 'inventoryFull'
  return null
}

/**
 * Rule 11.2 effect: `gold -= price * count`; the materials leave the buyer's bag (clearing.md rule 5.3); add `count` of `item` to the buyer's inventory (rule 12.3).
 * Appends `bought { t: state.time, playerId, item, count, cost }`.
 */
export function applyBuy(state: FarmState, intent: BuyIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  const price = priceOf(state, intent.item)
  if (player === null || price === null) return
  const cost = price * intent.count
  if (!takeMaterials(player.inventory, shopMaterials(state, intent.item, intent.count))) return
  state.gold -= cost
  addItems(player.inventory, intent.item, intent.count)
  events.push({ type: 'bought', t: state.time, playerId: intent.playerId, item: intent.item, count: intent.count, cost })
}

/**
 * Rule 15.2 `ship` row, in order: `unknownPlayer`, `asleep`, `notAtBin` (BIN_TILE not in reach), `emptySlot`
 * (slot null), `cannotShip` (tool or seed), `notEnoughItems` (count > stack count). Reads only.
 */
export function checkShip(state: FarmState, intent: ShipIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, BIN_TILE.x, BIN_TILE.y)) return 'notAtBin'
  const stack = player.inventory[intent.slot] ?? null
  if (stack === null) return 'emptySlot'
  if (sellPrice(stack.item) === null) return 'cannotShip'
  if (intent.count > stack.count) return 'notEnoughItems'
  return null
}

/**
 * Rule 11.3 effect: remove `count` from the slot (null at 0); add `count` to the bin entry of that item and rarity, or push a
 * new entry at the end of `state.bin`. The entry saturates at MAX_BIN_COUNT (rule 17.6a); the excess is lost. Appends `shipped { t: state.time, playerId, item, count,
 * rarity (above common only), value: count * sellPrice }`.
 */
export function applyShip(state: FarmState, intent: ShipIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const stack = player.inventory[intent.slot] ?? null
  if (stack === null || !isProduceId(stack.item)) return
  const item = stack.item
  const rarity = rarityOf(stack)
  removeFromSlot(player.inventory, intent.slot, intent.count)
  const entry = state.bin.find((e) => e.item === item && rarityOf(e) === rarity)
  if (entry === undefined) state.bin.push(withRarity({ item, count: intent.count }, rarity))
  else entry.count = Math.min(MAX_BIN_COUNT, entry.count + intent.count)
  const value = intent.count * (sellPrice(item, rarity) ?? 0)
  const { playerId, count } = intent
  events.push(withRarity({ type: 'shipped', t: state.time, playerId, item, count, value }, rarity))
  addTally(player, 'earned', value)
}
