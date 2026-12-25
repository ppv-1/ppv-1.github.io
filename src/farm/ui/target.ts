// Target tile and context action of specs/farm/ui.md rules 7.5 and 7.6, with the objects and chests of clearing.md
// rule 10. Reads the state only.
import {
  actionTiles,
  auraTiles,
  BIN_TILE,
  BOARD_TILE,
  canUseItem,
  chestAt,
  claimedTile,
  COUNTER_TILE,
  DOOR_TILE,
  harvestTiles,
  hasChannel,
  inReach,
  isRipe,
  MAP_W,
  objectAt,
  OBJECTS,
  plotAt,
  selectedItem,
  targetTile,
  tileAt,
  tileIndex,
  tileOfIndex,
} from '../engine/index.ts'
import type { ClearingTool, FarmState, FieldObject, RejectReason, TileXY, UpgradeLevel } from '../engine/index.ts'
import type { LocalAction } from '../protocol/session.ts'

export type ContextAction = 'harvest' | 'sleep' | 'shop' | 'ship' | 'orders' | 'chest' | 'none'

/** What `interact` (KeyE or a right click) does: send an action, open an overlay, or nothing. */
export type InteractResult =
  | { kind: 'send'; action: LocalAction }
  | { kind: 'open'; overlay: 'sleep' | 'shop' | 'shipping' | 'board' }
  /** The chest sheet shows the chest on `tile`. */
  | { kind: 'open'; overlay: 'chest'; tile: TileXY }
  | { kind: 'none' }

/** Stations in the rule 7.6 fallback order, each with its context action. */
const STATIONS: readonly { tile: TileXY; action: 'sleep' | 'shop' | 'ship' | 'orders' }[] = [
  { tile: DOOR_TILE, action: 'sleep' },
  { tile: COUNTER_TILE, action: 'shop' },
  { tile: BIN_TILE, action: 'ship' },
  { tile: BOARD_TILE, action: 'orders' },
]

/** `hovered` when it is non-null and in reach, else the faced tile; null when the player is absent. */
export function chooseTarget(state: FarmState, playerId: string, hovered: TileXY | null): TileXY | null {
  if (hovered !== null && inReach(state, playerId, hovered.x, hovered.y)) return { x: hovered.x, y: hovered.y }
  return targetTile(state, playerId)
}

/** The tiles to highlight (almanac.md rule 9.4): all that one action would change, or the target alone when it is refused. */
export function reachTiles(state: FarmState, playerId: string, target: TileXY | null): TileXY[] {
  if (target === null) return []
  // A chest covers the target alone, accepted or not, so the walk of `cutsOff` is not needed each frame (clearing.md rule 6.8d).
  const find = selectedItem(state, playerId)?.item === 'chest' ? harvestTiles : actionTiles
  const tiles = find(state, playerId, target.x, target.y)
  return tiles.length === 0 ? [target] : tiles
}

let lastChest: { key: string; reason: RejectReason | null } | null = null

/**
 * `canUseItem` for code that asks every frame, such as the hint. With a chest in hand the last answer is kept until something it
 * depends on changes, because `cutsOff` may walk the map (clearing.md rule 6.8d).
 */
export function useReason(state: FarmState, playerId: string, target: TileXY): RejectReason | null {
  const { x, y } = target
  const player = state.players[playerId]
  if (player === undefined || selectedItem(state, playerId)?.item !== 'chest') return canUseItem(state, playerId, x, y)
  const tile = tileIndex(x, y)
  const key = JSON.stringify([
    tile,
    playerId,
    player.asleep,
    player.energy,
    claimedTile(player),
    Object.values(state.players).map(claimedTile),
    Object.keys(state.chests),
    hasChannel(state, tile),
    plotAt(state, x, y),
    objectAt(state, tile),
  ])
  if (lastChest?.key !== key) lastChest = { key, reason: canUseItem(state, playerId, x, y) }
  return lastChest.reason
}

/** An object on the target, and what is still needed to hit it. */
export interface ObjectTarget extends FieldObject {
  /** Null when the item in hand can hit it. `level` is null when the farm's level of that tool is high enough. */
  needs: { tool: ClearingTool; level: UpgradeLevel | null } | null
}

/** Clearing.md rule 10.1: the object on `target`, a seed mound included, for the item in hand; null when there is none. */
export function objectTarget(state: FarmState, playerId: string, target: TileXY | null): ObjectTarget | null {
  const object = target === null ? null : objectAt(state, tileIndex(target.x, target.y))
  if (object === null) return null
  const { tool, level } = OBJECTS[object.kind]
  const tooWeak = state.upgrades[tool] < level
  const ready = !tooWeak && selectedItem(state, playerId)?.item === tool
  return { ...object, needs: ready ? null : { tool, level: tooWeak ? level : null } }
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
 * door, counter, bin or board; `chest` if it holds a chest (clearing.md rule 10.4); else the first of door, counter,
 * bin, board, chest in reach; else `none`.
 */
export function contextAction(state: FarmState, playerId: string, target: TileXY | null): ContextAction {
  if (target !== null) {
    const crop = plotAt(state, target.x, target.y)?.crop ?? null
    if (crop !== null && isRipe(crop)) return 'harvest'
    if (chestAt(state, tileIndex(target.x, target.y)) !== null) return 'chest'
    const hit = STATIONS.find((s) => s.tile.x === target.x && s.tile.y === target.y)
    if (hit !== undefined) return hit.action
  }
  const near = STATIONS.find((s) => inReach(state, playerId, s.tile.x, s.tile.y))
  return near?.action ?? (chestInReach(state, playerId) === null ? 'none' : 'chest')
}

/** The chest in reach with the lowest tile index: integer keys come in ascending order. */
function chestInReach(state: FarmState, playerId: string): TileXY | null {
  return Object.keys(state.chests).map((key) => tileOfIndex(Number(key))).find((t) => inReach(state, playerId, t.x, t.y)) ?? null
}

const OVERLAY_OF = {
  sleep: 'sleep',
  shop: 'shop',
  ship: 'shipping',
  orders: 'board',
} as const

/**
 * What `interact` does at `target` (rule 7.6): an asleep local player sends `wake`; `harvest` sends
 * `harvest { tx, ty }`; `sleep`, `shop`, `ship`, `orders` and `chest` open their overlay.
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
  if (context === 'chest') {
    const tile = target !== null && chestAt(state, tileIndex(target.x, target.y)) !== null ? target : chestInReach(state, playerId)
    return tile === null ? { kind: 'none' } : { kind: 'open', overlay: 'chest', tile }
  }
  return { kind: 'open', overlay: OVERLAY_OF[context] }
}
