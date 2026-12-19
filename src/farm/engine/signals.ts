// Co-op pings (specs/farm/almanac.md rule 7.1). check<X>/apply<X> contract: see the header of economy.ts.
import { checkAwakeActor } from './common.ts'
import type { FarmState, GameEvent, PingIntent, RejectReason } from './types.ts'

/** Rule 10.1 `ping` row: `unknownPlayer`, `asleep`. */
export function checkPing(state: FarmState, intent: PingIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId)
}

/** Appends `pinged`; changes nothing in the farm. */
export function applyPing(state: FarmState, intent: PingIntent, events: GameEvent[]): void {
  const { playerId, kind, tx, ty } = intent
  events.push({ type: 'pinged', t: state.time, playerId, kind, tx, ty })
}
