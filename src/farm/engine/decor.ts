// Rail fences, field gates and paving slabs (specs/farm/stock.md rule 8). Owner: SK4. The shared files call these only while DECOR_ON.
// Placing and lifting go through place-fixture.ts; what blocks a step is `blocks` of fixtures.ts. Do not import actions.ts or movement.ts.
// check<X>/apply<X> contract: see the header of economy.ts.
import { tileIndex } from './map.ts'
import { checkLift, checkPlace, payLifted, payPlaced } from './place-fixture.ts'
import type { DecorId, FarmState, GameEvent, Player, RejectReason, UseItemIntent } from './types.ts'

/** `useItem` with a fence, gate or slab: `checkPlace` on the target. Reads only. */
export function checkPlaceDecor(state: FarmState, player: Player, decor: DecorId, tx: number, ty: number): RejectReason | null {
  return checkPlace(state, player, decor, [{ x: tx, y: ty }])
}

/** Rule 8.4: appends `placed`. */
export function applyPlaceDecor(state: FarmState, player: Player, decor: DecorId, intent: UseItemIntent, events: GameEvent[]): void {
  const { tx, ty } = intent
  state.decor[String(tileIndex(tx, ty))] = decor
  payPlaced(state, player, decor, [{ x: tx, y: ty }], intent, events)
}

/** The hoe on decor: `checkLift`. Reads only. */
export function checkLiftDecor(player: Player, decor: DecorId): RejectReason | null {
  return checkLift(player, decor)
}

/** Rule 8.4: appends `lifted`. */
export function applyLiftDecor(state: FarmState, player: Player, decor: DecorId, intent: UseItemIntent, events: GameEvent[]): void {
  delete state.decor[String(tileIndex(intent.tx, intent.ty))]
  payLifted(state, player, decor, intent, events)
}
