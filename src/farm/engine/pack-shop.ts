// Mystery packs at the shop counter (specs/farm/almanac.md rules 17.1, 17.3 and 17.5). check<X>/apply<X> contract: see the
// header of economy.ts. Depends on: constants, common, clock (isShopOpen), inventory, map (COUNTER_TILE), packs.
import { isShopOpen } from './clock.ts'
import { checkAwakeActor, getPlayer, playerInReach, seedOf } from './common.ts'
import { MAX_PACK_DRAWS, PACK_BAG, PACK_PRICES } from './constants.ts'
import { addItems, canAdd } from './inventory.ts'
import { COUNTER_TILE } from './map.ts'
import { drawSeeds } from './packs.ts'
import type { BuyPackIntent, FarmState, GameEvent, InventorySlot, PackCropId, PackSize, RejectReason } from './types.ts'

/**
 * Room for any draw of this size. It must not look at the real draw: a player could else read the next pack from
 * whether a nearly full bag is refused. A kind without room in its own stacks needs at most one empty slot.
 */
function fitsAnyPack(inventory: readonly InventorySlot[], size: PackSize): boolean {
  const stacks = inventory.filter((slot) => slot !== null)
  const needSlot = (Object.keys(PACK_BAG) as PackCropId[]).filter((crop) => !canAdd(stacks, seedOf(crop), size))
  return inventory.length - stacks.length >= Math.min(size, needSlot.length)
}

/**
 * Rule 10.1 `buyPack` row, in order: `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `packSoldOut` (one pack a day
 * for the whole farm), `notEnoughGold`, `inventoryFull`. Reads only.
 */
export function checkBuyPack(state: FarmState, intent: BuyPackIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, COUNTER_TILE.x, COUNTER_TILE.y)) return 'notAtShop'
  if (!isShopOpen(state)) return 'shopClosed'
  if (state.packBought) return 'packSoldOut'
  if (PACK_PRICES[intent.size] > state.gold) return 'notEnoughGold'
  return fitsAnyPack(player.inventory, intent.size) ? null : 'inventoryFull'
}

/** Rule 17.5: takes the gold, puts the next seeds of the farm's bag in the buyer's and appends `packOpened`. */
export function applyBuyPack(state: FarmState, intent: BuyPackIntent, events: GameEvent[]): void {
  const { playerId, size } = intent
  const player = getPlayer(state, playerId)
  if (player === null) return
  const cost = PACK_PRICES[size]
  const seeds = drawSeeds(state.seed, state.packDraws, size)
  for (const seed of seeds) addItems(player.inventory, seed, 1)
  state.gold -= cost
  state.packDraws = Math.min(MAX_PACK_DRAWS, state.packDraws + size)
  state.packBought = true
  events.push({ type: 'packOpened', t: state.time, playerId, size, seeds, cost })
}
