// Farm-wide upgrades at the shop counter (specs/farm/almanac.md rule 4). Stub: U1 writes the rules; until then every
// upgrade is refused.
import { checkAwakeActor } from './common.ts'
import type { FarmState, GameEvent, RejectReason, UpgradeIntent } from './types.ts'

export function checkUpgrade(state: FarmState, intent: UpgradeIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId) ?? 'notAtShop'
}

export function applyUpgrade(state: FarmState, intent: UpgradeIntent, events: GameEvent[]): void {
  void [state, intent, events]
}
