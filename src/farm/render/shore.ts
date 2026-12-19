// Which shore overlays a water tile needs (art.md rule 5). Pure.
import { SHORE_CORNERS, SHORE_EDGES } from './sprites.ts'

export type ShoreDir = (typeof SHORE_EDGES)[number] | (typeof SHORE_CORNERS)[number]

const DELTA: Readonly<Record<ShoreDir, readonly [number, number]>> = {
  n: [0, -1],
  e: [1, 0],
  s: [0, 1],
  w: [-1, 0],
  ne: [1, -1],
  nw: [-1, -1],
  se: [1, 1],
  sw: [-1, 1],
}

/**
 * Overlays for the water tile (x, y): an edge piece for each side whose neighbour is not water, and a corner
 * piece for a diagonal whose neighbour is not water while both of its sides are water (otherwise the two edge
 * pieces already cover that corner).
 */
export function shoreOverlays(x: number, y: number, isWater: (x: number, y: number) => boolean): ShoreDir[] {
  const out: ShoreDir[] = []
  const side = (d: ShoreDir): boolean => isWater(x + DELTA[d][0], y + DELTA[d][1])
  for (const d of SHORE_EDGES) if (!side(d)) out.push(d)
  for (const d of SHORE_CORNERS) {
    const vertical = d[0] as 'n' | 's'
    const horizontal = d[1] as 'e' | 'w'
    if (!side(d) && side(vertical) && side(horizontal)) out.push(d)
  }
  return out
}
