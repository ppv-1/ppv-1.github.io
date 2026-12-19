// Target tile and context action of specs/farm/ui.md rules 7.5 and 7.6. Pure; reads the state only.
import { actionTiles, auraTiles, inReach, isRipe, MAP_H, MAP_W, plotAt, targetTile, tileAt, tileIndex } from '../engine/index.ts'
import type { FarmState, Terrain, TileXY } from '../engine/index.ts'
import type { LocalAction } from '../protocol/session.ts'

export type ContextAction = 'harvest' | 'sleep' | 'shop' | 'ship' | 'orders' | 'none'

/** What `interact` (KeyE or a right click) does: send an action, open an overlay, or nothing. */
export type InteractResult =
  | { kind: 'send'; action: LocalAction }
  | { kind: 'open'; overlay: 'sleep' | 'shop' | 'shipping' | 'board' }
  | { kind: 'none' }

/** Station terrains in the rule 7.6 fallback order, each with its context action. */
const STATIONS: readonly { terrain: Terrain; action: ContextAction }[] = [
  { terrain: 'door', action: 'sleep' },
  { terrain: 'counter', action: 'shop' },
  { terrain: 'bin', action: 'ship' },
  { terrain: 'board', action: 'orders' },
]

// The engine exports no station coordinates through its index, so they are read once from the map.
let stationTiles: readonly { tile: TileXY; action: ContextAction }[] | null = null
function stations(): readonly { tile: TileXY; action: ContextAction }[] {
  if (stationTiles === null) {
    const found: { tile: TileXY; action: ContextAction }[] = []
    for (const s of STATIONS) {
      for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tileAt(x, y) === s.terrain) found.push({ tile: { x, y }, action: s.action })
    }
    stationTiles = found
  }
  return stationTiles
}

/** `hovered` when it is non-null and in reach, else the faced tile; null when the player is absent. */
export function chooseTarget(state: FarmState, playerId: string, hovered: TileXY | null): TileXY | null {
  if (hovered !== null && inReach(state, playerId, hovered.x, hovered.y)) return { x: hovered.x, y: hovered.y }
  return targetTile(state, playerId)
}

/** The tiles to highlight (almanac.md rule 9.4): all that one action would change, or the target alone when it is refused. */
export function reachTiles(state: FarmState, playerId: string, target: TileXY | null): TileXY[] {
  if (target === null) return []
  const tiles = actionTiles(state, playerId, target.x, target.y)
  return tiles.length === 0 ? [target] : tiles
}

/** Almanac.md rule 17.11: the soil tiles the pack crop on `target` helps now, for the soft ring. */
export function ringTiles(state: FarmState, target: TileXY | null): TileXY[] {
  if (target === null) return []
  return auraTiles(state, tileIndex(target.x, target.y))
    .map((tile) => ({ x: tile % MAP_W, y: Math.floor(tile / MAP_W) }))
    .filter((t) => tileAt(t.x, t.y) === 'soil')
}

/**
 * Rule 7.6: `harvest` if the target holds a ripe crop; `sleep`, `shop`, `ship` or `orders` if the target is the
 * door, counter, bin or board; else the first of door, counter, bin, board in reach; else `none`.
 */
export function contextAction(state: FarmState, playerId: string, target: TileXY | null): ContextAction {
  if (target !== null) {
    const crop = plotAt(state, target.x, target.y)?.crop ?? null
    if (crop !== null && isRipe(crop)) return 'harvest'
    const terrain = tileAt(target.x, target.y)
    const hit = STATIONS.find((s) => s.terrain === terrain)
    if (hit !== undefined) return hit.action
  }
  const near = stations().find((s) => inReach(state, playerId, s.tile.x, s.tile.y))
  return near === undefined ? 'none' : near.action
}

const OVERLAY_OF: Readonly<Record<'sleep' | 'shop' | 'ship' | 'orders', 'sleep' | 'shop' | 'shipping' | 'board'>> = {
  sleep: 'sleep',
  shop: 'shop',
  ship: 'shipping',
  orders: 'board',
}

/**
 * What `interact` does at `target` (rule 7.6): an asleep local player sends `wake`; `harvest` sends
 * `harvest { tx, ty }`; `sleep`, `shop`, `ship` and `orders` open their overlay.
 */
export function interactResult(state: FarmState, playerId: string, target: TileXY | null): InteractResult {
  const player = Object.prototype.hasOwnProperty.call(state.players, playerId) ? state.players[playerId] : undefined
  if (player === undefined) return { kind: 'none' }
  if (player.asleep) return { kind: 'send', action: { type: 'wake' } }
  const context = contextAction(state, playerId, target)
  if (context === 'none') return { kind: 'none' }
  if (context === 'harvest') {
    if (target === null) return { kind: 'none' }
    return { kind: 'send', action: { type: 'harvest', tx: target.x, ty: target.y } }
  }
  return { kind: 'open', overlay: OVERLAY_OF[context] }
}
