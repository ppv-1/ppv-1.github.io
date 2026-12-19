// Season orders at the quest board (specs/farm/almanac.md rule 3). Stub: O1 writes the rules; until then every
// delivery is refused.
import { checkAwakeActor } from './common.ts'
import type { DeliverIntent, FarmState, GameEvent, RejectReason } from './types.ts'

export function checkDeliver(state: FarmState, intent: DeliverIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId) ?? 'notAtBoard'
}

export function applyDeliver(state: FarmState, intent: DeliverIntent, events: GameEvent[]): void {
  void [state, intent, events]
}
