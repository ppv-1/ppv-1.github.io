// Fixed farm map, terrain, tile indices, spawn points, player tile, reach and target tile
// (specs/farm/game.md rules 5 and 7). Owner: Group A, task FE3.
// Depends on: constants, common (claimedTile, FACING_OFFSET, playerInReach, getPlayer, inMap).
import { claimedTile, FACING_OFFSET, getPlayer, inMap, playerInReach } from './common.ts'
import { MAP_ROWS, MAP_W, MAX_PLAYERS, UNITS_PER_TILE } from './constants.ts'
import type { FarmState, Player, Plot, Terrain, TileXY } from './types.ts'

/** A point in units (UNITS_PER_TILE per tile), for example a player's feet centre. Not in types.ts (frozen). */
export interface UnitPoint {
  /** Units, grows right. */ x: number
  /** Units, grows down. */ y: number
}

/** The house door (rule 5.2): the bed interaction point. `sleep` needs it in reach. */
export const DOOR_TILE: TileXY = { x: 5, y: 4 }
/** The seed shop counter (rule 5.2). `buy` needs it in reach. */
export const COUNTER_TILE: TileXY = { x: 14, y: 3 }
/** The shipping bin (rule 5.2), north of the crossroads, away from the house. `ship` needs it in reach. */
export const BIN_TILE: TileXY = { x: 21, y: 4 }

/** The quest board (almanac.md rule 3.1), east end of the path in front of the shop. `deliver` needs it in reach. */
export const BOARD_TILE: TileXY = { x: 16, y: 4 }

/** Rule 5.2 legend. */
const TERRAIN_OF_CHAR: Readonly<Record<string, Terrain>> = {
  '.': 'soil',
  '=': 'path',
  '1': 'path',
  '2': 'path',
  '3': 'path',
  '4': 'path',
  '#': 'wall',
  D: 'door',
  S: 'counter',
  B: 'bin',
  Q: 'board',
  '~': 'water',
  T: 'tree',
  F: 'fence',
}

/** Map characters of spawn points 0..MAX_PLAYERS-1. */
const SPAWN_CHARS = '1234'

/** Spawn tiles read from MAP_ROWS once, so the map stays the single source of truth. */
const SPAWN_TILES: readonly TileXY[] = Array.from({ length: MAX_PLAYERS }, (_, i) => {
  const ch = SPAWN_CHARS[i] ?? ''
  const y = MAP_ROWS.findIndex((row) => row.includes(ch))
  return { x: (MAP_ROWS[y] ?? '').indexOf(ch), y }
})

/**
 * Rule 5.2: terrain of the MAP_ROWS character at column x, row y; null outside the map or for a non-integer.
 * Legend: `.` soil; `=` and `1`..`4` path; `#` wall; `D` door; `S` counter; `B` bin; `Q` board; `~` water; `T` tree;
 * `F` fence. Pure. (FE3 also checks that DOOR_TILE, COUNTER_TILE, BIN_TILE and BOARD_TILE match MAP_ROWS.)
 */
export function tileAt(x: number, y: number): Terrain | null {
  if (!inMap(x, y)) return null
  const ch = MAP_ROWS[y]?.[x]
  return ch !== undefined && Object.hasOwn(TERRAIN_OF_CHAR, ch) ? (TERRAIN_OF_CHAR[ch] ?? null) : null
}

/** `y * MAP_W + x`. Pure; no range check. Plot keys are `String(tileIndex(x, y))`. */
export function tileIndex(x: number, y: number): number {
  return y * MAP_W + x
}

/** Inverse of tileIndex: `{ x: index % MAP_W, y: floor(index / MAP_W) }`. Pure. */
export function tileOfIndex(index: number): TileXY {
  return { x: index % MAP_W, y: Math.floor(index / MAP_W) }
}

/** The tiles of the map at Chebyshev distance 1 from a tile, ascending. Pure. */
export function tilesAround(index: number): number[] {
  const { x, y } = tileOfIndex(index)
  return [-1, 0, 1]
    .flatMap((dy) => [-1, 0, 1].map((dx) => ({ x: x + dx, y: y + dy })))
    .filter((p) => inMap(p.x, p.y) && (p.x !== x || p.y !== y))
    .map((p) => tileIndex(p.x, p.y))
}

/** Rule 5.2: soil and path are walkable; every other terrain blocks. Pure. */
export function isWalkable(terrain: Terrain): boolean {
  return terrain === 'soil' || terrain === 'path'
}

/** Rule 5.2: only soil is tillable. Pure. */
export function isTillable(terrain: Terrain): boolean {
  return terrain === 'soil'
}

/**
 * Rule 5.2: tile of spawn point `spawnIndex` 0..3, the map characters `1`..`4`: (4,5), (6,5), (3,5), (7,5).
 * Throws RangeError for any other index. Pure.
 */
export function spawnTile(spawnIndex: number): TileXY {
  const tile = Number.isInteger(spawnIndex) ? SPAWN_TILES[spawnIndex] : undefined
  if (tile === undefined) throw new RangeError(`spawnTile: no spawn point ${spawnIndex}`)
  return { x: tile.x, y: tile.y }
}

/** Centre of a tile in units: `(x * U + U / 2, y * U + U / 2)`, so spawn 0 is (4500, 5500). Pure. */
export function tileCentre(tile: TileXY): UnitPoint {
  const half = UNITS_PER_TILE / 2
  return { x: tile.x * UNITS_PER_TILE + half, y: tile.y * UNITS_PER_TILE + half }
}

/** `tileCentre(spawnTile(spawnIndex))`. Used by join (rule 13.2) and the day-end spawn (rule 4.8). Pure. */
export function spawnCentre(spawnIndex: number): UnitPoint {
  return tileCentre(spawnTile(spawnIndex))
}

/** The plot at (x, y), or null when the tile is untilled or outside the map. Returns the live object; reads only. */
export function plotAt(state: FarmState, x: number, y: number): Plot | null {
  if (!inMap(x, y)) return null
  const key = String(tileIndex(x, y))
  return Object.hasOwn(state.plots, key) ? (state.plots[key] ?? null) : null
}

/** Definitions: the player's claimed tile (rule 6.2), `common.claimedTile`. Pure. */
export function playerTile(player: Player): TileXY {
  return claimedTile(player)
}

/** Rule 7: true if `playerId` is present and (tx, ty) is in the map and in reach. Reads only. */
export function inReach(state: FarmState, playerId: string, tx: number, ty: number): boolean {
  const player = getPlayer(state, playerId)
  return player !== null && inMap(tx, ty) && playerInReach(player, tx, ty)
}

/**
 * Rule 7: player tile plus the facing offset (up y - 1, down y + 1, left x - 1, right x + 1). Null if
 * `playerId` is not present. Not clipped to the map (it is always inside, the border is blocked). Reads only.
 */
export function targetTile(state: FarmState, playerId: string): TileXY | null {
  const player = getPlayer(state, playerId)
  if (player === null) return null
  const p = playerTile(player)
  const d = FACING_OFFSET[player.facing]
  return { x: p.x + d.x, y: p.y + d.y }
}
