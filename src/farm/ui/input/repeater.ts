// Held Space or E keeps acting on each newly faced tile (specs/farm/ui.md rule 7.9). Pure: the caller passes the
// time, the state and the local player, as for the walker.
import { canUseItem, validateIntent } from '../../engine/index.ts'
import type { FarmState, TileXY } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { chooseTarget } from '../target.ts'

/** Minimum real ms between two sends of one held action. A frame (33 ms at 30 fps) plus this must stay under the fastest tile, 130 ms. */
export const ACTION_REPEAT_MIN_MS = 90

export type HeldAction = 'use' | 'interact'

export interface Repeater {
  /** A hold began: records the press's own pair as fired (the press itself is sent by the caller). */
  start(action: HeldAction, nowMs: number, state: FarmState, playerId: string, hovered: TileXY | null): void
  /** Once per frame. Sends at most one action. */
  frame(nowMs: number, state: FarmState, playerId: string, hovered: TileXY | null): void
  /** The hold ended. */
  end(): void
}

export function createRepeater(send: (action: LocalAction) => void): Repeater {
  let action: HeldAction | null = null
  let sentAt = 0
  const fired = new Set<string>()

  // The slot does not change a harvest, so only `use` keys on it.
  function pairKey(state: FarmState, playerId: string, t: TileXY): string {
    const slot = action === 'use' ? (state.players[playerId]?.selectedSlot ?? 0) : ''
    return `${t.x},${t.y},${slot}`
  }

  return {
    start(next, nowMs, state, playerId, hovered): void {
      action = next
      sentAt = nowMs
      fired.clear()
      const t = chooseTarget(state, playerId, hovered)
      if (t !== null) fired.add(pairKey(state, playerId, t))
    },
    frame(nowMs, state, playerId, hovered): void {
      if (action === null || state.players[playerId]?.asleep !== false || nowMs - sentAt < ACTION_REPEAT_MIN_MS) return
      const t = chooseTarget(state, playerId, hovered)
      if (t === null) return
      const key = pairKey(state, playerId, t)
      if (fired.has(key)) return
      if (action === 'use') {
        if (canUseItem(state, playerId, t.x, t.y) !== null) return
        send({ type: 'useItem', tx: t.x, ty: t.y })
      } else {
        if (validateIntent(state, { type: 'harvest', t: state.time, playerId, tx: t.x, ty: t.y }) !== null) return
        send({ type: 'harvest', tx: t.x, ty: t.y })
      }
      fired.add(key)
      sentAt = nowMs
    },
    end(): void {
      action = null
      fired.clear()
    },
  }
}
