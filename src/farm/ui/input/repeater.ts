// Held Space or E keeps acting on each newly faced tile (specs/farm/ui.md rule 7.9). Pure: the caller passes the
// time, the state and the local player, as for the walker.
import { harvestTiles, hasChannel, selectedItem, tileIndex, useItemTiles } from '../../engine/index.ts'
import type { FarmState, TileXY } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { chooseTarget } from '../target.ts'

/** Minimum real ms between two sends of one held action. A frame (33 ms at 30 fps) plus this must stay under the fastest tile, 130 ms. */
export const ACTION_REPEAT_MIN_MS = 90

export type HeldAction = 'use' | 'interact'

export interface Repeater {
  /** A hold began: records the press's own pairs as fired (the press itself is sent by the caller). */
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

  /** Every tile the held action would change at `t`: until the server answers, the state still shows them unchanged. */
  function tilesAt(state: FarmState, playerId: string, t: TileXY): TileXY[] {
    return (action === 'use' ? useItemTiles : harvestTiles)(state, playerId, t.x, t.y)
  }

  return {
    start(next, nowMs, state, playerId, hovered): void {
      action = next
      sentAt = nowMs
      fired.clear()
      const t = chooseTarget(state, playerId, hovered)
      if (t === null) return
      for (const tile of [t, ...tilesAt(state, playerId, t)]) fired.add(pairKey(state, playerId, tile))
    },
    frame(nowMs, state, playerId, hovered): void {
      if (action === null || state.players[playerId]?.asleep !== false || nowMs - sentAt < ACTION_REPEAT_MIN_MS) return
      const t = chooseTarget(state, playerId, hovered)
      if (t === null) return
      if (fired.has(pairKey(state, playerId, t))) return
      // Only a fresh press lifts a channel (almanac.md rule 5.3): a held hoe walks over them.
      if (action === 'use' && selectedItem(state, playerId)?.item === 'hoe' && hasChannel(state, tileIndex(t.x, t.y))) return
      const tiles = tilesAt(state, playerId, t)
      if (tiles.length === 0) return
      // Before the send: a solo state may change under it.
      for (const tile of tiles) fired.add(pairKey(state, playerId, tile))
      send({ type: action === 'use' ? 'useItem' : 'harvest', tx: t.x, ty: t.y })
      sentAt = nowMs
    },
    end(): void {
      action = null
      fired.clear()
    },
  }
}
