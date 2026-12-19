// The tiles one action would change, for the highlight (specs/farm/almanac.md rule 4.3). Reads only.
// Depends on: actions (the checks and the same tile lists the actions apply), common.
import { checkHarvest, checkUseItem, takeHarvest, useTiles } from './actions.ts'
import { copyStack, getPlayer } from './common.ts'
import type { FarmState, TileXY } from './types.ts'

/**
 * The tiles a `harvest` of (tx, ty) would change when it is allowed, else those of `useItem`: the target first. Empty
 * when both are refused. A co-op client has no `rng`, so a bonus that fills the bag can make a harvest differ by a tile.
 */
export function actionTiles(state: FarmState, playerId: string, tx: number, ty: number): TileXY[] {
  const player = getPlayer(state, playerId)
  if (player === null) return []
  const at = { t: state.time, playerId, tx, ty }
  if (checkHarvest(state, { type: 'harvest', ...at }) === null) {
    const bag = player.inventory.map((s) => (s === null ? null : copyStack(s)))
    return takeHarvest(state, player, tx, ty, bag, { rng: state.rng }).map((p) => p.tile)
  }
  return checkUseItem(state, { type: 'useItem', ...at }) === null ? useTiles(state, player, tx, ty) : []
}
