// The client side of almanac.md rule 7.2: at most one ping per PING_COOLDOWN_MS, and none in solo. Pure: the caller passes the time.
import { PING_COOLDOWN_MS } from '../../engine/index.ts'

export interface PingGate {
  /** True, and the cooldown starts, when a ping may be sent now. */
  allow(nowMs: number): boolean
}

export function createPingGate(coop: boolean): PingGate {
  let sentAt = -Infinity
  return {
    allow(nowMs: number): boolean {
      if (!coop || nowMs - sentAt < PING_COOLDOWN_MS) return false
      sentAt = nowMs
      return true
    },
  }
}
