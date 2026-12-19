// Co-op pings (specs/farm/almanac.md rule 7.1). Stub: T1 emits `pinged`; until then an accepted ping does nothing.
import { checkAwakeActor } from './common.ts'
import type { FarmState, GameEvent, PingIntent, RejectReason } from './types.ts'

export function checkPing(state: FarmState, intent: PingIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId)
}

export function applyPing(state: FarmState, intent: PingIntent, events: GameEvent[]): void {
  void [state, intent, events]
}
