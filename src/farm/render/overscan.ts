// Decorative rows above map row 0 (ui.md rules 4.4 and 15.11): the camera may scroll up into them so the HUD
// strip covers trees, never the map. Outside the map: no targets, no collisions. Pure.
import { MAP_W, tileAt } from '../engine/index.ts'
import { TOP_OVERSCAN_ROWS } from './camera-type.ts'

export interface OverscanTile {
  readonly x: number
  /** Negative: -TOP_OVERSCAN_ROWS..-1. */
  readonly y: number
  /** Row 0 has a tree in this column. */
  readonly tree: boolean
}

export function overscanTiles(): OverscanTile[] {
  const out: OverscanTile[] = []
  for (let y = -TOP_OVERSCAN_ROWS; y < 0; y++) {
    for (let x = 0; x < MAP_W; x++) out.push({ x, y, tree: tileAt(x, 0) === 'tree' })
  }
  return out
}
