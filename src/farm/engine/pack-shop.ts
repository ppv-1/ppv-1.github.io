// Mystery packs at the shop counter (specs/farm/almanac.md rule 17). Stub: M1 writes the rules; until then every
// purchase is refused.
import { checkAwakeActor } from './common.ts'
import type { BuyPackIntent, FarmState, GameEvent, RejectReason } from './types.ts'

export function checkBuyPack(state: FarmState, intent: BuyPackIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId) ?? 'notAtShop'
}

export function applyBuyPack(state: FarmState, intent: BuyPackIntent, events: GameEvent[]): void {
  void [state, intent, events]
}
