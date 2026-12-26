// The tiles one action would change, for the highlight and for held keys (specs/farm/almanac.md rule 4.3). Reads only.
// Depends on: actions (the checks and the same tile lists the actions apply), common.
import { checkHarvest, checkUseItem, takeHarvest, useTiles } from './actions.ts'
import { getPlayer } from './common.ts'
import { fixtureAt } from './fixtures.ts'
import { tileIndex } from './map.ts'
import { copyBag } from './materials.ts'
import type { FarmState, TileXY } from './types.ts'

/**
 * The tiles a `harvest` of (tx, ty) would change, the target first (only the target on a pen, tree or machine, stock.md rule 4.3); empty when it is refused. A co-op client has no
 * `rng`, so a bonus that fills the bag can make it differ by a tile.
 */
export function harvestTiles(state: FarmState, playerId: string, tx: number, ty: number): TileXY[] {
  const player = getPlayer(state, playerId)
  if (player === null || checkHarvest(state, { type: 'harvest', t: state.time, playerId, tx, ty }) !== null) return []
  if (fixtureAt(state, tileIndex(tx, ty)) !== null) return [{ x: tx, y: ty }]
  return takeHarvest(state, player, tx, ty, copyBag(player.inventory), { rng: state.rng }).map((p) => p.tile)
}

/** The tiles a `useItem` at (tx, ty) would change, the target first; empty when it is refused. */
export function useItemTiles(state: FarmState, playerId: string, tx: number, ty: number): TileXY[] {
  const player = getPlayer(state, playerId)
  if (player === null || checkUseItem(state, { type: 'useItem', t: state.time, playerId, tx, ty }) !== null) return []
  return useTiles(state, player, tx, ty)
}

/** The harvest's tiles when (tx, ty) can be harvested, else those of the selected item. Empty when both are refused. */
export function actionTiles(state: FarmState, playerId: string, tx: number, ty: number): TileXY[] {
  const harvest = harvestTiles(state, playerId, tx, ty)
  return harvest.length > 0 ? harvest : useItemTiles(state, playerId, tx, ty)
}
