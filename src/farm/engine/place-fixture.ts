// The checks and effects that every fixture shares when it is placed or lifted (specs/farm/stock.md rules 1.2 to 1.8, 1.12 and 11.1).
// stock.ts, orchard.ts, decor.ts and machines.ts call these and only add or remove their own state entry.
// Depends on: constants, common, chest (cutsOff, anyoneOn, chestAt), channels, fixtures, inventory, map, objects.
import { hasChannel } from './channels.ts'
import { anyoneOn, chestAt, cutsOff } from './chest.ts'
import { inMap, isMachineId, treeOfSapling } from './common.ts'
import { ENERGY_PLACE, MAX_PENS, MAX_TREES } from './constants.ts'
import { fixtureAt, machineLimit, placedMachines } from './fixtures.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import { plotAt, tileAt, tileIndex } from './map.ts'
import { objectAt } from './objects.ts'
import type { DecorId, FarmState, GameEvent, MachineId, Player, RejectReason, SaplingId, StockItemId, TileXY, UseItemIntent } from './types.ts'

/**
 * Rule 11.1 for a pen, a sapling, decor or a machine (pantry.md rule 6.3) that would cover `tiles`: `overgrown`, `cannotPlace`, `occupied`, `limitReached`, `cutsOff`, `noEnergy`.
 * Each of the first three looks at every tile before the next. Reads only.
 */
export function checkPlace(state: FarmState, player: Player, item: 'pen' | SaplingId | DecorId | MachineId, tiles: readonly TileXY[]): RejectReason | null {
  const blocking = item !== 'fieldGate' && item !== 'paver'
  if (tiles.some(({ x, y }) => inMap(x, y) && objectAt(state, tileIndex(x, y)) !== null)) return 'overgrown'
  const free = ({ x, y }: TileXY): boolean => {
    const tile = tileIndex(x, y)
    if (tileAt(x, y) !== 'soil' || hasChannel(state, tile) || chestAt(state, tile) !== null || fixtureAt(state, tile) !== null) return false
    return !blocking || !anyoneOn(state, x, y)
  }
  if (!tiles.every(free)) return 'cannotPlace'
  if (tiles.some(({ x, y }) => (plotAt(state, x, y)?.crop ?? null) !== null)) return 'occupied'
  if (item === 'pen' && Object.keys(state.pens).length >= MAX_PENS) return 'limitReached'
  if (treeOfSapling(item) !== null && Object.keys(state.trees).length >= MAX_TREES) return 'limitReached'
  if (isMachineId(item) && placedMachines(state, item) >= machineLimit(state)) return 'limitReached'
  if (blocking && cutsOff(state, tiles.map(({ x, y }) => tileIndex(x, y)))) return 'cutsOff'
  return ENERGY_PLACE > player.energy ? 'noEnergy' : null
}

/** Rules 1.2 and 3.3: one `item` leaves the selected slot, the plots under `tiles` go away, energy, `placed`. Pass no tiles for a crate. MUTATES `state`. */
export function payPlaced(state: FarmState, player: Player, item: StockItemId | MachineId, tiles: readonly TileXY[], { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  for (const { x, y } of tiles) delete state.plots[String(tileIndex(x, y))]
  removeFromSlot(player.inventory, player.selectedSlot, 1)
  player.energy -= ENERGY_PLACE
  events.push({ type: 'placed', t: state.time, playerId, tx, ty, item })
}

/** Rule 11.1, the end of the hoe's row: `noEnergy`, `inventoryFull`. `occupied` is the caller's, before it. Reads only. */
export function checkLift(player: Player, item: StockItemId | MachineId): RejectReason | null {
  if (ENERGY_PLACE > player.energy) return 'noEnergy'
  return canAdd(player.inventory, item, 1) ? null : 'inventoryFull'
}

/** Rules 1.6 and 2.5: the item, or an animal's crate, goes back to the bag; energy, `lifted`. The soil stays untilled. MUTATES `state`. */
export function payLifted(state: FarmState, player: Player, item: StockItemId | MachineId, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  addItems(player.inventory, item, 1)
  player.energy -= ENERGY_PLACE
  events.push({ type: 'lifted', t: state.time, playerId, tx, ty, item })
}
