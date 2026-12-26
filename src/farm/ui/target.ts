// Target tile and context action of specs/farm/ui.md rules 7.5 and 7.6, with the objects and chests of clearing.md
// rule 10, the pens and trees of stock.md rule 15 and the water and machines of pantry.md rule 7. Reads the state only.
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
  fixtureAt,
  harvestTiles,
  hasChannel,
  inReach,
  isMachineId,
  isRipe,
  machineState,
  MAP_W,
  objectAt,
  OBJECTS,
  penTiles,
  plotAt,
  selectedItem,
  targetTile,
  tileAt,
  tileIndex,
  tileOfIndex,
  treeOfSapling,
  treeStage,
  validateIntent,
} from '../engine/index.ts'
import type { ClearingTool, FarmState, FieldObject, ItemId, RejectReason, TileXY, UpgradeLevel } from '../engine/index.ts'
import type { LocalAction } from '../protocol/session.ts'
import { machineQuestion } from './hud/machine-card.ts'
import { liftPrompt } from './panels/lift-prompt.ts'

export type ContextAction = 'harvest' | 'collect' | 'tend' | 'sleep' | 'shop' | 'ship' | 'orders' | 'chest' | 'none'

/** What `interact` (KeyE or a right click) or `use` does: send an action, open an overlay, or nothing. */
export type InteractResult =
  | { kind: 'send'; action: LocalAction }
  | { kind: 'open'; overlay: 'sleep' | 'shop' | 'shipping' | 'board' }
  /** The chest sheet shows the chest on `tile`. */
  | { kind: 'open'; overlay: 'chest'; tile: TileXY }
  /** The question asks about the pen, tree or busy machine on `tile`. */
  | { kind: 'open'; overlay: 'lift' | 'liftMachine'; tile: TileXY }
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
  const item = selectedItem(state, playerId)?.item
  // What `cutsOff` may refuse covers known tiles, so its walk is not needed each frame (clearing.md rule 6.8d).
  const tiles = (mayCutOff(item) ? harvestTiles : actionTiles)(state, playerId, target.x, target.y)
  if (tiles.length > 0) return tiles
  if (item !== 'pen') return [target]
  return useReason(state, playerId, target) === null ? penOnMap(state, playerId, target) : []
}

/** Stock.md rule 15.2: the 9 tiles of the pen in hand when it cannot stand there, for the out-of-reach outline; else []. */
export function refusedTiles(state: FarmState, playerId: string, target: TileXY | null): TileXY[] {
  return target === null || reachTiles(state, playerId, target).length > 0 ? [] : penOnMap(state, playerId, target)
}

/** The tiles on the map that the pen in hand would cover. */
function penOnMap(state: FarmState, playerId: string, { x, y }: TileXY): TileXY[] {
  const player = state.players[playerId]
  return player === undefined ? [] : penTiles(player.facing, x, y).filter((t) => tileAt(t.x, t.y) !== null)
}

/** The items that block a way, so placing one is checked with `cutsOff`. */
function mayCutOff(item: ItemId | undefined): boolean {
  return item === 'chest' || item === 'pen' || item === 'railFence' || isMachineId(item) || treeOfSapling(item) !== null
}

let lastPlace: { key: string; reason: RejectReason | null } | null = null

/**
 * What `use` would be refused with, for code that asks every frame, such as the hint. With an item of `mayCutOff` in hand the last answer is kept until something it
 * depends on changes, because `cutsOff` may walk the map (clearing.md rule 6.8d).
 */
export function useReason(state: FarmState, playerId: string, target: TileXY): RejectReason | null {
  const { x, y } = target
  const player = state.players[playerId]
  const item = selectedItem(state, playerId)?.item
  if (item === 'withyRod') return validateIntent(state, { type: 'cast', t: state.time, playerId, tx: x, ty: y })
  if (player === undefined || !mayCutOff(item)) return canUseItem(state, playerId, x, y)
  const covered = item === 'pen' ? penOnMap(state, playerId, target) : [target]
  const key = JSON.stringify([
    item,
    player.facing,
    x,
    y,
    playerId,
    player.asleep,
    player.energy,
    claimedTile(player),
    Object.values(state.players).map(claimedTile),
    Object.keys(state.chests),
    Object.keys(state.pens),
    Object.keys(state.trees),
    Object.values(state.machines).map(({ kind }) => kind),
    Object.keys(state.machines),
    state.mostPlayers,
    state.decor,
    covered.map((t) => [hasChannel(state, tileIndex(t.x, t.y)), plotAt(state, t.x, t.y), objectAt(state, tileIndex(t.x, t.y))]),
  ])
  if (lastPlace?.key !== key) lastPlace = { key, reason: canUseItem(state, playerId, x, y) }
  return lastPlace.reason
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
 * Rule 7.6: `harvest` if the target holds a ripe crop; on a pen, tree or machine `collect`, `tend` or `none` (stock.md rule 15.3, pantry.md rule 7.2f); `sleep`, `shop`, `ship` or `orders` if the target is the
 * door, counter, bin or board; `chest` if it holds a chest (clearing.md rule 10.4); else the first of door, counter,
 * bin, board, chest in reach; else `none`.
 */
export function contextAction(state: FarmState, playerId: string, target: TileXY | null): ContextAction {
  if (target !== null) {
    const crop = plotAt(state, target.x, target.y)?.crop ?? null
    if (crop !== null && isRipe(crop)) return 'harvest'
    const fixture = fixtureAt(state, tileIndex(target.x, target.y))
    if (fixture?.kind === 'tree') return treeStage(fixture.tree) === 3 ? 'collect' : 'none'
    if (fixture?.kind === 'machine') return machineState(state, fixture.machine) === 'done' ? 'collect' : 'none'
    if (fixture?.kind === 'pen') {
      if (fixture.pen.animals.some((animal) => animal.product !== null)) return 'collect'
      return fixture.pen.animals.some((animal) => !animal.tended) ? 'tend' : 'none'
    }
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
 * What `interact` does at `target` (rule 7.6): an asleep local player sends `wake`; `harvest` and `collect` send
 * `harvest { tx, ty }`; `tend` sends `tend { tx, ty }`; `sleep`, `shop`, `ship`, `orders` and `chest` open their overlay.
 */
export function interactResult(state: FarmState, playerId: string, target: TileXY | null): InteractResult {
  const player = Object.prototype.hasOwnProperty.call(state.players, playerId) ? state.players[playerId] : undefined
  if (player === undefined) return { kind: 'none' }
  if (player.asleep) return { kind: 'send', action: { type: 'wake' } }
  const context = contextAction(state, playerId, target)
  if (context === 'none') return { kind: 'none' }
  if (context === 'harvest' || context === 'collect' || context === 'tend') {
    if (target === null) return { kind: 'none' }
    return { kind: 'send', action: { type: context === 'tend' ? 'tend' : 'harvest', tx: target.x, ty: target.y } }
  }
  if (context === 'chest') {
    const tile = target !== null && chestAt(state, tileIndex(target.x, target.y)) !== null ? target : chestInReach(state, playerId)
    return tile === null ? { kind: 'none' } : { kind: 'open', overlay: 'chest', tile }
  }
  return { kind: 'open', overlay: OVERLAY_OF[context] }
}

/** What `use` does at `target`: `cast` with the rod, else `useItem`, or first the question of stock.md rule 15.5 or pantry.md rule 7.2e. */
export function useResult(state: FarmState, playerId: string, target: TileXY): InteractResult {
  if (state.players[playerId]?.line != null) return { kind: 'none' }
  if (selectedItem(state, playerId)?.item === 'withyRod') return { kind: 'send', action: { type: 'cast', tx: target.x, ty: target.y } }
  if (machineQuestion(state, playerId, target) !== null) return { kind: 'open', overlay: 'liftMachine', tile: target }
  if (liftPrompt(state, playerId, target) !== null) return { kind: 'open', overlay: 'lift', tile: target }
  return { kind: 'send', action: { type: 'useItem', tx: target.x, ty: target.y } }
}
