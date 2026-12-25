// Where pens, orchard trees and decor stand (specs/farm/stock.md rule 1). Lookups only; placing and lifting are in place-fixture.ts.
// objects.ts, chest.ts and movement.ts import this file, so it must not import them. A fixture whose switch is off is not seen.
// Depends on: constants, map.
import { DECOR_ON, ORCHARD_ON, PEN_SIZE, PENS_ON } from './constants.ts'
import { tileIndex, tileOfIndex } from './map.ts'
import type { DecorId, FarmState, OrchardTree, Pen } from './types.ts'

/** The part of the state that holds fixtures. */
export type FixtureSource = Pick<FarmState, 'pens' | 'trees' | 'decor'>

/** The fixture on a tile. `tile` is its key: for a pen the top-left tile, not the one asked for. */
export type Fixture =
  | { kind: 'pen'; tile: number; pen: Pen }
  | { kind: 'tree'; tile: number; tree: OrchardTree }
  | { kind: 'decor'; tile: number; decor: DecorId }

/** The 9 tiles of the pen with this top-left tile, row by row. Pure. */
export function penCover(penTile: number): number[] {
  const { x, y } = tileOfIndex(penTile)
  return Array.from({ length: PEN_SIZE * PEN_SIZE }, (_, i) => tileIndex(x + (i % PEN_SIZE), y + Math.floor(i / PEN_SIZE)))
}

/** The pen that covers a tile, the live object, or null. Reads only. */
export function penAt(state: Pick<FarmState, 'pens'>, tile: number): Extract<Fixture, { kind: 'pen' }> | null {
  if (!PENS_ON) return null
  const at = tileOfIndex(tile)
  for (const [key, pen] of Object.entries(state.pens)) {
    const corner = tileOfIndex(Number(key))
    const [dx, dy] = [at.x - corner.x, at.y - corner.y]
    if (dx >= 0 && dx < PEN_SIZE && dy >= 0 && dy < PEN_SIZE) return { kind: 'pen', tile: Number(key), pen }
  }
  return null
}

/** The orchard tree on a tile, the live object, or null. Reads only. */
export function treeAt(state: Pick<FarmState, 'trees'>, tile: number): OrchardTree | null {
  return ORCHARD_ON ? (state.trees[String(tile)] ?? null) : null
}

/** The fence, gate or slab on a tile, or null. Reads only. */
export function decorAt(state: Pick<FarmState, 'decor'>, tile: number): DecorId | null {
  return DECOR_ON ? (state.decor[String(tile)] ?? null) : null
}

/** Whatever fixture is on a tile, or null. Reads only. */
export function fixtureAt(state: FixtureSource, tile: number): Fixture | null {
  const tree = treeAt(state, tile)
  if (tree !== null) return { kind: 'tree', tile, tree }
  const decor = decorAt(state, tile)
  if (decor !== null) return { kind: 'decor', tile, decor }
  return penAt(state, tile)
}

/** Rule 1.7: pens, trees and rail fences block walking; gates and slabs do not. Pure. */
export function blocks(fixture: Fixture | null): boolean {
  return fixture !== null && (fixture.kind !== 'decor' || fixture.decor === 'railFence')
}

/** Every tile with a fixture. Reads only. */
export function fixtureTiles(state: FixtureSource): number[] {
  return [
    ...(PENS_ON ? Object.keys(state.pens).flatMap((key) => penCover(Number(key))) : []),
    ...(ORCHARD_ON ? Object.keys(state.trees).map(Number) : []),
    ...(DECOR_ON ? Object.keys(state.decor).map(Number) : []),
  ]
}
