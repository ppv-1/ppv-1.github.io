// The storage chest, moving items, sorting the bag, and the cut-off rule (specs/farm/clearing.md rules 6 and 7).
// actions.ts and movement.ts import this file, so it must not import them; `claimedTile` is in common.ts.
// Depends on: constants, common, channels (hasChannel), fixtures, inventory, map, objects (objectAt), weather. check<X>/apply<X> contract: see the header of economy.ts.
import { hasChannel } from './channels.ts'
import { checkAwakeActor, claimedTile, getPlayer, isToolId, playerInReach } from './common.ts'
import { CHEST_SLOTS, ENERGY_CHEST, HOTBAR_SLOTS, MAP_H, MAP_W, MAX_CHESTS } from './constants.ts'
import { blocks, fixtureAt, fixtureTiles } from './fixtures.ts'
import type { FixtureSource } from './fixtures.ts'
import { addItems, canAdd, removeFromSlot, sortSlots } from './inventory.ts'
import { isTillable, isWalkable, plotAt, spawnTile, tileAt, tileIndex, tileOfIndex, tilesAround } from './map.ts'
import { objectAt } from './objects.ts'
import { rarityOf } from './rarity.ts'
import type { FarmState, GameEvent, InventorySlot, Player, RejectReason, SortBagIntent, StoreIntent, UseItemIntent } from './types.ts'
import { isWet, weatherToday } from './weather.ts'

/** The slots of the chest on a tile, the live array, or null. Reads only. */
export function chestAt(state: Pick<FarmState, 'chests'>, tile: number): InventorySlot[] | null {
  const key = String(tile)
  return Object.hasOwn(state.chests, key) ? (state.chests[key] ?? null) : null
}

/** 1 for each tile of soil or path, by index. */
const WALKABLE = Uint8Array.from({ length: MAP_W * MAP_H }, (_, tile) => {
  const { x, y } = tileOfIndex(tile)
  const terrain = tileAt(x, y)
  return terrain !== null && isWalkable(terrain) ? 1 : 0
})
/** Rule 6.8a: every connection is measured from the first spawn tile. */
const START = tileIndex(spawnTile(0).x, spawnTile(0).y)
/** Index offsets of the 4 sides. The map border is never walkable, so a walk cannot wrap round to the next row. */
const SIDES = [1, -1, MAP_W, -MAP_W] as const

/** 1 for `from` and every tile 4-connected to it over the tiles that are 1 in `open`; all 0 when `from` is not open. */
function walk(from: number, open: Uint8Array): Uint8Array {
  const seen = new Uint8Array(open.length)
  if (open[from] !== 1) return seen
  seen[from] = 1
  const todo = [from]
  // The loop also visits what is pushed while it runs.
  for (const tile of todo) {
    for (const side of SIDES) {
      const next = tile + side
      if (open[next] !== 1 || seen[next] === 1) continue
      seen[next] = 1
      todo.push(next)
    }
  }
  return seen
}

/** Rule 6.8: true if something that blocks `tiles` (indices) would part open tiles from the first spawn tile. Objects, gates and slabs count as open. Pure. */
export function cutsOff(state: Pick<FarmState, 'chests'> & FixtureSource, tiles: readonly number[]): boolean {
  const before = WALKABLE.slice()
  for (const tile of Object.keys(state.chests)) before[Number(tile)] = 0
  for (const tile of fixtureTiles(state)) if (blocks(fixtureAt(state, tile))) before[tile] = 0
  const after = before.slice()
  for (const tile of tiles) after[tile] = 0
  if (after[START] !== 1) return true

  // Rule 6.8d: when the open tiles that touch the thing are joined right around it, every way through it has a way round it.
  const touching = tiles.flatMap((tile) => SIDES.map((side) => tile + side)).filter((tile) => after[tile] === 1)
  if (touching[0] === undefined) return false
  const ring = new Uint8Array(after.length)
  for (const tile of tiles.flatMap(tilesAround)) ring[tile] = after[tile] ?? 0
  const around = walk(touching[0], ring)
  if (touching.every((tile) => around[tile] === 1)) return false

  // Whatever is parted touches the thing, so only those tiles need a look.
  const joined = walk(START, after)
  const parted = touching.filter((tile) => joined[tile] !== 1)
  if (parted.length === 0) return false
  const wasJoined = walk(START, before)
  return parted.some((tile) => wasJoined[tile] === 1)
}

/** Rule 6.2: a present player, asleep or not, claims the tile (`isClaimed` of movement.ts skips sleepers). */
export function anyoneOn(state: FarmState, tx: number, ty: number): boolean {
  return Object.values(state.players).some((p) => {
    const tile = claimedTile(p)
    return tile.x === tx && tile.y === ty
  })
}

/**
 * Rule 6.2, the `useItem` checks after `noItem` with a chest in hand: `overgrown`, `cannotPlace`, `occupied`, `chestLimit`, `cutsOff`,
 * `noEnergy`. Reads only.
 */
export function checkPlaceChest(state: FarmState, player: Player, tx: number, ty: number): RejectReason | null {
  const tile = tileIndex(tx, ty)
  if (objectAt(state, tile) !== null) return 'overgrown'
  const terrain = tileAt(tx, ty)
  if (terrain === null || !isTillable(terrain) || hasChannel(state, tile) || chestAt(state, tile) !== null || fixtureAt(state, tile) !== null || anyoneOn(state, tx, ty)) return 'cannotPlace'
  if ((plotAt(state, tx, ty)?.crop ?? null) !== null) return 'occupied'
  if (Object.keys(state.chests).length >= MAX_CHESTS) return 'chestLimit'
  if (cutsOff(state, [tile])) return 'cutsOff'
  return ENERGY_CHEST > player.energy ? 'noEnergy' : null
}

/** Rule 6.2: the chest goes from the selected slot onto the tile; an empty plot there goes away. Appends `chestPlaced`. */
export function applyPlaceChest(state: FarmState, player: Player, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const key = String(tileIndex(tx, ty))
  delete state.plots[key]
  state.chests[key] = Array.from({ length: CHEST_SLOTS }, (): InventorySlot => null)
  removeFromSlot(player.inventory, player.selectedSlot, 1)
  player.energy -= ENERGY_CHEST
  events.push({ type: 'chestPlaced', t: state.time, playerId, tx, ty })
}

/** Rule 6.4, the hoe on a chest: `chestNotEmpty`, `noEnergy`, `inventoryFull`; `notTillable` without a chest there. Reads only. */
export function checkLiftChest(state: FarmState, player: Player, tx: number, ty: number): RejectReason | null {
  const slots = chestAt(state, tileIndex(tx, ty))
  if (slots === null) return 'notTillable'
  if (slots.some((slot) => slot !== null)) return 'chestNotEmpty'
  if (ENERGY_CHEST > player.energy) return 'noEnergy'
  return canAdd(player.inventory, 'chest', 1) ? null : 'inventoryFull'
}

/** Rule 6.4: the empty chest goes back to the bag and the tile becomes a plot, watered on a wet day. Appends `chestLifted`. */
export function applyLiftChest(state: FarmState, player: Player, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const key = String(tileIndex(tx, ty))
  delete state.chests[key]
  addItems(player.inventory, 'chest', 1)
  state.plots[key] = { watered: isWet(weatherToday(state)), crop: null }
  player.energy -= ENERGY_CHEST
  events.push({ type: 'chestLifted', t: state.time, playerId, tx, ty })
}

/**
 * Rule 6.6b `store` row: `unknownPlayer`, `asleep`, `outOfReach`, `notAtChest`, `emptySlot`, `wrongItem`, `notEnoughItems`, `cannotStore`
 * (a tool), then `chestFull` or `inventoryFull`. Reads only.
 */
export function checkStore(state: FarmState, intent: StoreIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, intent.tx, intent.ty)) return 'outOfReach'
  const chest = chestAt(state, tileIndex(intent.tx, intent.ty))
  if (chest === null) return 'notAtChest'
  const [from, to] = intent.to === 'chest' ? [player.inventory, chest] : [chest, player.inventory]
  const stack = from[intent.slot] ?? null
  if (stack === null) return 'emptySlot'
  if (stack.item !== intent.item) return 'wrongItem'
  if (stack.count < intent.count) return 'notEnoughItems'
  if (isToolId(stack.item)) return 'cannotStore'
  if (!canAdd(to, stack.item, intent.count, rarityOf(stack))) return intent.to === 'chest' ? 'chestFull' : 'inventoryFull'
  return null
}

/** Rule 6.6: moves the items, rarity kept. Appends `stored`. */
export function applyStore(state: FarmState, { playerId, to, tx, ty, slot, item, count }: StoreIntent, events: GameEvent[]): void {
  const bag = getPlayer(state, playerId)?.inventory
  const chest = chestAt(state, tileIndex(tx, ty))
  if (bag === undefined || chest === null) return
  const [source, target] = to === 'chest' ? [bag, chest] : [chest, bag]
  const stack = source[slot] ?? null
  if (stack === null || !addItems(target, item, count, rarityOf(stack))) return
  removeFromSlot(source, slot, count)
  events.push({ type: 'stored', t: state.time, playerId, tx, ty, to, item, count })
}

/** Rule 7.1 `sortBag` row: `unknownPlayer`, `asleep`. Reads only. */
export function checkSortBag(state: FarmState, intent: SortBagIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId)
}

/** Rule 7.1: merges and orders the slots below the hotbar. Emits nothing. */
export function applySortBag(state: FarmState, intent: SortBagIntent, events: GameEvent[]): void {
  void events
  const player = getPlayer(state, intent.playerId)
  if (player !== null) sortSlots(player.inventory, HOTBAR_SLOTS)
}
