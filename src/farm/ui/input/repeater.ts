// Held Space or E keeps acting on each newly faced tile (specs/farm/ui.md rule 7.9), and a held clearing tool on one
// object until it is gone (clearing.md rule 10.2). Pure: the caller passes the
// time, the state and the local player, as for the walker.
import { chestAt, fixtureAt, harvestTiles, hasChannel, isClearingTool, isMachineId, objectAt, selectedItem, speciesOfCrate, tileIndex, treeOfSapling, useItemTiles } from '../../engine/index.ts'
import type { FarmState, ItemId, TileXY } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { chooseTarget, contextAction } from '../target.ts'

/** Minimum real ms between two sends of one held action. A frame (33 ms at 30 fps) plus this must stay under the fastest tile, 130 ms. */
export const ACTION_REPEAT_MIN_MS = 90
/** Minimum real ms between two hits of a held clearing tool on the same tile. */
export const HIT_REPEAT_MS = 250

export type HeldAction = 'use' | 'interact'

export interface Repeater {
  /** A hold began: records the press's own pairs as fired (the press itself is sent by the caller). */
  start(action: HeldAction, nowMs: number, state: FarmState, playerId: string, hovered: TileXY | null): void
  /** Once per frame. Sends at most one action. */
  frame(nowMs: number, state: FarmState, playerId: string, hovered: TileXY | null): void
  /** The hold ended. */
  end(): void
}

/** Placed by a fresh press only (clearing.md rules 6.4 and 10.2, stock.md rule 15.3f, pantry.md rule 7.2f): what is dear or lives. */
function needsPress(item: ItemId | undefined): boolean {
  return item === 'chest' || item === 'pen' || item === 'fieldGate' || isMachineId(item) || speciesOfCrate(item) !== null || treeOfSapling(item) !== null
}

export function createRepeater(send: (action: LocalAction) => void): Repeater {
  let action: HeldAction | null = null
  let sentAt = 0
  const fired = new Set<string>()
  // When each tile was last hit, for HIT_REPEAT_MS.
  const hitAt = new Map<string, number>()

  // The slot does not change a harvest, so only `use` keys on it.
  function pairKey(state: FarmState, playerId: string, t: TileXY): string {
    if (action !== 'use') return `${t.x},${t.y}`
    // The hit points make the next hit a new pair, but only once the state shows the last one.
    const hp = isClearingTool(selectedItem(state, playerId)?.item) ? (objectAt(state, tileIndex(t.x, t.y))?.hp ?? 0) : ''
    return `${t.x},${t.y},${state.players[playerId]?.selectedSlot ?? 0},${hp}`
  }

  function record(nowMs: number, state: FarmState, playerId: string, tiles: readonly TileXY[]): void {
    const hits = action === 'use' && isClearingTool(selectedItem(state, playerId)?.item)
    for (const tile of tiles) {
      fired.add(pairKey(state, playerId, tile))
      if (hits) hitAt.set(`${tile.x},${tile.y}`, nowMs)
    }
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
      hitAt.clear()
      const t = chooseTarget(state, playerId, hovered)
      if (t === null) return
      record(nowMs, state, playerId, [t, ...tilesAt(state, playerId, t)])
    },
    frame(nowMs, state, playerId, hovered): void {
      if (action === null || state.players[playerId]?.asleep !== false || nowMs - sentAt < ACTION_REPEAT_MIN_MS) return
      const t = chooseTarget(state, playerId, hovered)
      if (t === null) return
      if (fired.has(pairKey(state, playerId, t))) return
      if (action === 'use') {
        const item = selectedItem(state, playerId)?.item
        const tile = tileIndex(t.x, t.y)
        // Only a fresh press lifts what stands on a tile (almanac.md rule 5.3, clearing.md rule 6.4, stock.md rule 1.6).
        if (needsPress(item) || (item === 'hoe' && (hasChannel(state, tile) || chestAt(state, tile) !== null || fixtureAt(state, tile) !== null))) return
        if (isClearingTool(item) && nowMs - (hitAt.get(`${t.x},${t.y}`) ?? -Infinity) < HIT_REPEAT_MS) return
      }
      const tends = action === 'interact' && contextAction(state, playerId, t) === 'tend'
      const tiles = tends ? [t] : tilesAt(state, playerId, t)
      if (tiles.length === 0) return
      // Before the send: a solo state may change under it.
      record(nowMs, state, playerId, tiles)
      send({ type: action === 'use' ? 'useItem' : tends ? 'tend' : 'harvest', tx: t.x, ty: t.y })
      sentAt = nowMs
    },
    end(): void {
      action = null
      fired.clear()
    },
  }
}
