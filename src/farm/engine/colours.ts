// House colours and farmer coats (specs/farm/ledger.md rule 6). Owner: LG3. farm.ts calls these only while YEAR_GOALS_ON.
// check<X>/apply<X> contract: see the header of economy.ts. HOUSE_STAMPS and COAT_STAMPS say how many stamps open a colour.
import type { FarmState, GameEvent, PaintHouseIntent, RejectReason, WearCoatIntent } from './types.ts'

/** TODO(LG3). Rule 6.2 `paintHouse` row, whole: `unknownPlayer`, `asleep`, `colourLocked`. The current colour is fine. Reads only. */
export function checkPaintHouse(state: FarmState, intent: PaintHouseIntent): RejectReason | null {
  void [state, intent]
  return 'notUsable'
}

/** TODO(LG3). Rule 6.2: sets `state.house`, stamps stay. Appends `housePainted`. MUTATES `state`. */
export function applyPaintHouse(state: FarmState, intent: PaintHouseIntent, events: GameEvent[]): void {
  void [state, intent, events]
}

/** TODO(LG3). Rule 6.4 `wearCoat` row, whole, as `checkPaintHouse`. Reads only. */
export function checkWearCoat(state: FarmState, intent: WearCoatIntent): RejectReason | null {
  void [state, intent]
  return 'notUsable'
}

/** TODO(LG3). Rule 6.4: sets `coat` of the acting player only. Emits nothing. MUTATES the player. */
export function applyWearCoat(state: FarmState, intent: WearCoatIntent): void {
  void [state, intent]
}
