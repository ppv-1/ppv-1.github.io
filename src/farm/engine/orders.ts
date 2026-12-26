// Season orders at the quest board (specs/farm/almanac.md rule 3). Owner: O1.
// Depends on: constants, board (boardOf), stock-orders (animalsInPens), common, crops (sellPrice), inventory (removeFromSlot), map (BOARD_TILE), rarity.
import { boardOf, progressLength } from './board.ts'
import { addTally, checkAwakeActor, getPlayer, isCropId, playerInReach, sortedKeys } from './common.ts'
import { MAX_GOLD, MAX_RIBBONS, PANTRY_ORDERS_ON, RARITIES, STOCK_ORDERS_ON } from './constants.ts'
import { sellPrice } from './crops.ts'
import { removeFromSlot } from './inventory.ts'
import { bookItem } from './ledger.ts'
import { BOARD_TILE } from './map.ts'
import { pantryExtras } from './pantry-orders.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { animalsInPens } from './stock-orders.ts'
import type { DeliverIntent, FarmState, GameEvent, Order, OrderIndex, PlayerRecord, Rarity, RejectReason } from './types.ts'

/** Rule 3.2: the positions of the two orders that count by themselves. */
const HARVEST_ORDER: OrderIndex = 3
const BIG_DAY_ORDER: OrderIndex = 4

/** The five to eight orders of the current season, or [] on a farm without orders. Reads only. */
export function currentBoard(state: FarmState): Order[] {
  return boardOf(state.seed, state.year, state.season, state.orders.size, state.settings, state.orders.animals, state.orders.extras)
}

function progressOf(state: FarmState, index: number): number {
  return state.orders.progress[index] ?? 0
}

/**
 * Rules 3.7 and 3.8: raises the progress of one order to `value`, at most its amount. When that finishes it, pays the
 * reward, adds the ribbon if it was the last open order, and appends `orderDone`. Progress never goes down.
 */
function raiseProgress(state: FarmState, index: OrderIndex, value: number, t: number, events: GameEvent[]): void {
  const board = currentBoard(state)
  const order = board[index]
  const before = progressOf(state, index)
  if (order === undefined || before >= order.amount || value <= before) return
  state.orders.progress[index] = Math.min(order.amount, value)
  if (value < order.amount) return
  state.gold = Math.min(MAX_GOLD, state.gold + order.reward)
  const ribbon = board.every((o, i) => progressOf(state, i) >= o.amount)
  if (ribbon) state.ribbons[state.season] = Math.min(MAX_RIBBONS, state.ribbons[state.season] + 1)
  events.push({ type: 'orderDone', t, order: index, reward: order.reward, ribbon })
}

/** Rule 3.6: adds `count` harvested items, bonus items included. */
export function countHarvest(state: FarmState, count: number, events: GameEvent[]): void {
  raiseProgress(state, HARVEST_ORDER, progressOf(state, HARVEST_ORDER) + count, state.time, events)
}

/** Rule 3.6: the bin paid `earnings` tonight; the order keeps the best night. `t` is the time of the day-end events. */
export function countBigDay(state: FarmState, earnings: number, t: number, events: GameEvent[]): void {
  raiseProgress(state, BIG_DAY_ORDER, earnings, t, events)
}

/** Adds `count` to the order of that kind, if this season's board has one. */
function countKind(state: FarmState, kind: 'tend' | 'collect' | 'catch' | 'make', count: number, events: GameEvent[]): void {
  const index = currentBoard(state).findIndex((order) => order.kind === kind)
  if (index >= 0) raiseProgress(state, index as OrderIndex, progressOf(state, index) + count, state.time, events)
}

/** stock.md rules 10.2 and 10.6: one `tend` worked. `applyTend` calls it after its own event. */
export function countTend(state: FarmState, player: PlayerRecord, events: GameEvent[]): void {
  if (!STOCK_ORDERS_ON) return
  addTally(player, 'tended', 1)
  countKind(state, 'tend', 1, events)
}

/**
 * stock.md rules 10.2 and 10.6: `count` items were taken from a pen or a tree; fruit is only in the tally, not in the order. `applyCollect` and
 * `applyPick` call it once for each `harvest`, after their `collected` events.
 */
export function countCollected(state: FarmState, player: PlayerRecord, count: number, from: 'pen' | 'tree', events: GameEvent[]): void {
  if (!STOCK_ORDERS_ON) return
  addTally(player, 'collected', count)
  if (from === 'pen') countKind(state, 'collect', count, events)
}

/** pantry.md rules 8.1 and 8.7: one fish landed. `applyReel` calls it after its own event. The tally counts before PR 3 too. */
export function countFished(state: FarmState, player: PlayerRecord, events: GameEvent[]): void {
  addTally(player, 'fished', 1)
  if (PANTRY_ORDERS_ON) countKind(state, 'catch', 1, events)
}

/** pantry.md rules 8.1 and 8.7: one product taken out of a machine. `applyTakeOut` calls it after its own event. The tally counts before PR 3 too. */
export function countMade(state: FarmState, player: PlayerRecord, events: GameEvent[]): void {
  addTally(player, 'made', 1)
  if (PANTRY_ORDERS_ON) countKind(state, 'make', 1, events)
}

/**
 * Rules 3.9 and 8.7, at a season's end and before the date changes: pays back unfinished deliveries and starts the new
 * board for the players present. Returns the gold paid back, before the MAX_GOLD clamp. MUTATES `state`.
 */
export function endSeasonOrders(state: FarmState): number {
  let paidBack = 0
  currentBoard(state).forEach((order, i) => {
    const progress = progressOf(state, i)
    if (order.kind === 'deliver' && progress < order.amount) paidBack += progress * (sellPrice(order.crop) ?? 0)
  })
  state.gold = Math.min(MAX_GOLD, state.gold + paidBack)
  // An empty farm still needs a legal size.
  const size = Math.max(1, sortedKeys(state.players).length)
  const animals = STOCK_ORDERS_ON ? animalsInPens(state) : 0
  const extras = PANTRY_ORDERS_ON ? pantryExtras(state) : { catch: false, make: false }
  const length = progressLength({ animals, extras }, state.settings)
  state.orders = { size, progress: Array.from({ length }, () => 0), animals, extras }
  return paidBack
}

/**
 * Rule 10.1 `deliver` row, in order: `unknownPlayer`, `asleep`, `notAtBoard` (BOARD_TILE not in reach, or no orders on
 * this farm), `orderDone`, `emptySlot`, `wrongItem` (another item, or an order that is not `deliver`),
 * `notEnoughItems` (count > stack count). Reads only.
 */
export function checkDeliver(state: FarmState, intent: DeliverIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  const order = currentBoard(state)[intent.order]
  if (order === undefined || !playerInReach(player, BOARD_TILE.x, BOARD_TILE.y)) return 'notAtBoard'
  if (progressOf(state, intent.order) >= order.amount) return 'orderDone'
  const stack = player.inventory[intent.slot] ?? null
  if (stack === null) return 'emptySlot'
  if (order.kind !== 'deliver' || stack.item !== order.crop) return 'wrongItem'
  if (intent.count > stack.count) return 'notEnoughItems'
  return null
}

/**
 * Rule 15.8: the stacks one press of Deliver hands over, one `deliver` each: the lowest rarity first, then slot order, and
 * no more than the order still needs. [] when there is nothing to deliver. Reads only.
 */
export function deliverStacks(state: FarmState, playerId: string, index: OrderIndex): { slot: number; count: number; rarity: Rarity }[] {
  const order = currentBoard(state)[index]
  if (order?.kind !== 'deliver') return []
  let left = order.amount - progressOf(state, index)
  return (getPlayer(state, playerId)?.inventory ?? [])
    .flatMap((stack, slot) => (stack?.item === order.crop ? [{ slot, count: stack.count, rarity: rarityOf(stack) }] : []))
    .sort((a, b) => RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity) || a.slot - b.slot)
    .flatMap((stack) => {
      const count = Math.min(stack.count, left)
      left -= count
      return count > 0 ? [{ ...stack, count }] : []
    })
}

/**
 * Rule 3.5: moves `min(count, amount left)` from the slot into the order; the rest stays in the slot. What the items are
 * worth above their common price goes to the wallet at once (rule 15.8). Appends `delivered { t: state.time, playerId,
 * order, item, count, rarity (above common only), value }`, then `orderDone` if that finished it, then books the items (ledger.md rule 5).
 */
export function applyDeliver(state: FarmState, intent: DeliverIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  const order = currentBoard(state)[intent.order]
  const stack = player?.inventory[intent.slot] ?? null
  if (player === null || order === undefined || stack === null || !isCropId(stack.item)) return
  const item = stack.item
  const rarity = rarityOf(stack)
  const before = progressOf(state, intent.order)
  const count = Math.min(intent.count, order.amount - before)
  removeFromSlot(player.inventory, intent.slot, count)
  const value = count * (sellPrice(item, rarity) ?? 0)
  state.gold = Math.min(MAX_GOLD, state.gold + value - count * (sellPrice(item) ?? 0))
  const { playerId } = intent
  events.push(withRarity({ type: 'delivered', t: state.time, playerId, order: intent.order, item, count, value }, rarity))
  addTally(player, 'earned', value)
  raiseProgress(state, intent.order, before + count, state.time, events)
  bookItem(state, item, rarity, count, state.time, events)
}
