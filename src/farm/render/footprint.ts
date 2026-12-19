// Where the building sprites stand, read from the engine's map so the renderer never keeps its own copy of
// the layout (game.md rule 5.2): the house is the block of wall tiles around DOOR_TILE, the stall the block
// around COUNTER_TILE.
import { BIN_TILE, BOARD_TILE, MAP_H, MAP_W, tileAt } from '../engine/index.ts'
import type { Terrain, TileXY } from '../engine/index.ts'
import type { SortKey } from './sort.ts'
import { TILE_PX } from './sprites.ts'

/** A building's foot in tiles: left column, width, and the row just below its lowest tile. */
export interface Footprint {
  readonly x: number
  readonly w: number
  readonly bottom: number
}

const BUILDING: ReadonlySet<Terrain> = new Set<Terrain>(['wall', 'door', 'counter', 'bin'])

/** Bounding box of the 4-connected building tiles that contain `seed`. */
export function buildingFootprint(seed: TileXY): Footprint {
  const seen = new Set<number>()
  const stack: TileXY[] = [seed]
  let minX = seed.x
  let maxX = seed.x
  let maxY = seed.y
  while (stack.length > 0) {
    const t = stack.pop() as TileXY
    if (t.x < 0 || t.y < 0 || t.x >= MAP_W || t.y >= MAP_H) continue
    const key = t.y * MAP_W + t.x
    if (seen.has(key)) continue
    const terrain = tileAt(t.x, t.y)
    if (terrain === null || !BUILDING.has(terrain)) continue
    seen.add(key)
    minX = Math.min(minX, t.x)
    maxX = Math.max(maxX, t.x)
    maxY = Math.max(maxY, t.y)
    stack.push({ x: t.x + 1, y: t.y }, { x: t.x - 1, y: t.y }, { x: t.x, y: t.y + 1 }, { x: t.x, y: t.y - 1 })
  }
  return { x: minX, w: maxX - minX + 1, bottom: maxY + 1 }
}

/**
 * The bin's depth key: the bottom edge of its tile, whatever its sprite height (art.md: 16 x 32, the lid rises
 * above the tile). A player on the path below has a larger foot y and is drawn in front; one north of it, behind.
 */
export function binSortKey(): SortKey {
  return tileSortKey(BIN_TILE, 'bin')
}

/** The order board stands like the bin: 16 x 32, anchored on its own tile. */
export function boardSortKey(): SortKey {
  return tileSortKey(BOARD_TILE, 'board')
}

function tileSortKey(tile: TileXY, id: string): SortKey {
  return { footY: (tile.y + 1) * TILE_PX, kind: 'prop', x: tile.x * TILE_PX + TILE_PX / 2, id }
}
