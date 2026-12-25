// House colours and farmer coats (specs/farm/ledger.md rule 6). Owner: LG3. farm.ts calls these only while YEAR_GOALS_ON.
// check<X>/apply<X> contract: see the header of economy.ts. HOUSE_STAMPS and COAT_STAMPS say how many stamps open a colour.
import { checkAwakeActor, getPlayer } from './common.ts'
import { COAT_STAMPS, HOUSE_STAMPS } from './constants.ts'
import type { FarmState, GameEvent, PaintHouseIntent, RejectReason, WearCoatIntent } from './types.ts'

/** Rule 6.2 `paintHouse` row, whole: `unknownPlayer`, `asleep`, `colourLocked`. The current colour is fine. Reads only. */
export function checkPaintHouse(state: FarmState, intent: PaintHouseIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId) ?? (state.stamps < HOUSE_STAMPS[intent.colour] ? 'colourLocked' : null)
}

/** Rule 6.2: sets `state.house`, stamps stay. Appends `housePainted`. MUTATES `state`. */
export function applyPaintHouse(state: FarmState, intent: PaintHouseIntent, events: GameEvent[]): void {
  state.house = intent.colour
  events.push({ type: 'housePainted', t: state.time, playerId: intent.playerId, colour: intent.colour })
}

/** Rule 6.4 `wearCoat` row, whole, as `checkPaintHouse`. Reads only. */
export function checkWearCoat(state: FarmState, intent: WearCoatIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId) ?? (state.stamps < COAT_STAMPS[intent.colour] ? 'colourLocked' : null)
}

/** Rule 6.4: sets `coat` of the acting player only. Emits nothing. MUTATES the player. */
export function applyWearCoat(state: FarmState, intent: WearCoatIntent): void {
  const player = getPlayer(state, intent.playerId)
  if (player !== null) player.coat = intent.colour
}
