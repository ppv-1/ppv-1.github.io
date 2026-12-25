// Compost on a plot (specs/farm/stock.md rule 7). Owner: SK3. The shared files call these only while COMPOST_ON. What compost does to a crop
// (rules 7.3 and 7.4) is in `growCrop` of crops.ts, also behind COMPOST_ON. Do not import actions.ts.
// check<X>/apply<X> contract: see the header of economy.ts.
import { ENERGY_COMPOST } from './constants.ts'
import { removeFromSlot } from './inventory.ts'
import { plotAt } from './map.ts'
import type { CompostKind, FarmState, GameEvent, Player, RejectReason, UseItemIntent } from './types.ts'

/** Rule 7.2, `useItem` with either compost after `noItem`: `notTilled`, `alreadyComposted`, `noEnergy`. Reads only. */
export function checkCompost(state: FarmState, player: Player, tx: number, ty: number): RejectReason | null {
  const plot = plotAt(state, tx, ty)
  if (plot === null) return 'notTilled'
  if (plot.compost !== undefined) return 'alreadyComposted'
  return ENERGY_COMPOST > player.energy ? 'noEnergy' : null
}

/** Rule 7.2: one item from the selected slot into the plot. Appends `composted`. */
export function applyCompost(state: FarmState, player: Player, kind: CompostKind, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const plot = plotAt(state, tx, ty)
  if (plot === null) return
  plot.compost = kind
  removeFromSlot(player.inventory, player.selectedSlot, 1)
  player.energy -= ENERGY_COMPOST
  events.push({ type: 'composted', t: state.time, playerId, tx, ty, kind })
}
