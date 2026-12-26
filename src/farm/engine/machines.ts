// Processing machines (specs/farm/pantry.md rules 5 and 6). Owner: PP2. The shared files call the checks and effects only while MACHINES_ON.
// Placing and lifting go through place-fixture.ts, `productOf` in common.ts says what a machine makes, `farmMinute` in clock.ts is its time, and a
// product taken out is counted with `countMade` of orders.ts. Nothing here runs per tick. Do not import actions.ts, movement.ts or day-end.ts.
// check<X>/apply<X> contract: see the header of economy.ts; the shared checks up to `outOfReach` and `noItem` have passed.
import { farmMinute } from './clock.ts'
import { isRawId, productOf } from './common.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import { tileIndex } from './map.ts'
import { copyBag } from './materials.ts'
import { countMade } from './orders.ts'
import { checkLift, checkPlace, payLifted, payPlaced } from './place-fixture.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { machineMinutes } from './skills.ts'
import type { FarmState, GameEvent, HarvestIntent, ItemStack, Machine, MachineId, Player, RejectReason, UseItemIntent } from './types.ts'

/** Rule 5.2: a load is done once the farm minute has reached its `readyAt`. Reads only. */
export function machineState(state: Parameters<typeof farmMinute>[0], { load }: Machine): 'empty' | 'busy' | 'done' {
  if (load === null) return 'empty'
  return farmMinute(state) >= load.readyAt ? 'done' : 'busy'
}

/** Rule 5.5: the date went back after the last year, so every load is done. `endDay` calls it once the new date is set. MUTATES `state.machines`. */
export function finishLoads(state: FarmState): void {
  for (const { load } of Object.values(state.machines)) if (load !== null) load.readyAt = farmMinute(state)
}

/** Rule 6.3, `useItem` with a machine: `checkPlace` on the target. Reads only. */
export function checkPlaceMachine(state: FarmState, player: Player, kind: MachineId, tx: number, ty: number): RejectReason | null {
  return checkPlace(state, player, kind, [{ x: tx, y: ty }])
}

/** Rule 6.3: an empty machine. Appends `placed`. MUTATES `state`. */
export function applyPlaceMachine(state: FarmState, player: Player, kind: MachineId, intent: UseItemIntent, events: GameEvent[]): void {
  payPlaced(state, player, kind, [{ x: intent.tx, y: intent.ty }], intent, events)
  state.machines[String(tileIndex(intent.tx, intent.ty))] = { kind, load: null }
}

/** Rule 6.5, `useItem` on a machine with anything but a tool or a thing that is placed: `wrongItem`, `machineBusy`. Reads only. */
export function checkLoad(machine: Machine, stack: ItemStack): RejectReason | null {
  if (productOf(machine.kind, stack.item) === null) return 'wrongItem'
  return machine.load === null ? null : 'machineBusy'
}

/** Rule 6.5: one item of the selected slot goes in, rarity kept; no energy. Appends `machineLoaded`. MUTATES `player` and `machine`. */
export function applyLoad(state: FarmState, player: Player, machine: Machine, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const stack = player.inventory[player.selectedSlot] ?? null
  if (stack === null || !isRawId(stack.item)) return
  const { kind } = machine
  const { item } = stack
  const rarity = rarityOf(stack)
  machine.load = withRarity({ item, readyAt: farmMinute(state) + machineMinutes(state, kind) }, rarity)
  removeFromSlot(player.inventory, player.selectedSlot, 1)
  events.push(withRarity({ type: 'machineLoaded', t: state.time, playerId, tx, ty, kind, item }, rarity))
}

/** Rule 6.6, `harvest` on a machine after `outOfReach`: `nothingToHarvest`, `notReady`, `inventoryFull`. Reads only. */
export function checkTakeOut(state: FarmState, player: Player, machine: Machine): RejectReason | null {
  const { kind, load } = machine
  const product = load === null ? null : productOf(kind, load.item)
  if (load === null || product === null) return 'nothingToHarvest'
  if (machineState(state, machine) !== 'done') return 'notReady'
  return canAdd(player.inventory, product, 1, rarityOf(load)) ? null : 'inventoryFull'
}

/** Rule 6.6: one product, with the load's rarity; no energy, no draw. Appends `collected`, then calls `countMade`. MUTATES `state`, `player` and `machine`. */
export function applyTakeOut(state: FarmState, player: Player, machine: Machine, { playerId, tx, ty }: HarvestIntent, events: GameEvent[]): void {
  const { kind, load } = machine
  const item = load === null ? null : productOf(kind, load.item)
  if (load === null || item === null) return
  const rarity = rarityOf(load)
  addItems(player.inventory, item, 1, rarity)
  machine.load = null
  events.push(withRarity({ type: 'collected', t: state.time, playerId, tx, ty, item, count: 1 }, rarity))
  countMade(state, player, events)
}

/** Rule 6.7, the hoe on a machine: `occupied` (done), `noEnergy`, `inventoryFull` (the machine and the raw item of a busy one, all or nothing). Reads only. */
export function checkLiftMachine(state: FarmState, player: Player, machine: Machine): RejectReason | null {
  if (machineState(state, machine) === 'done') return 'occupied'
  const reason = checkLift(player, machine.kind)
  if (reason !== null || machine.load === null) return reason
  const bag = copyBag(player.inventory)
  addItems(bag, machine.kind, 1)
  return canAdd(bag, machine.load.item, 1, rarityOf(machine.load)) ? null : 'inventoryFull'
}

/** Rule 6.7: the machine, and the raw item of a busy one, go back to the bag. Appends `lifted`. MUTATES `state`. */
export function applyLiftMachine(state: FarmState, player: Player, machine: Machine, intent: UseItemIntent, events: GameEvent[]): void {
  const { kind, load } = machine
  delete state.machines[String(tileIndex(intent.tx, intent.ty))]
  payLifted(state, player, kind, intent, events)
  if (load !== null) addItems(player.inventory, load.item, 1, rarityOf(load))
}
