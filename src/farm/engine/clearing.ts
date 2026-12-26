// Clearing tools: hits, drops and who gets the tools (specs/farm/clearing.md rule 4).
// actions.ts imports this file, so it must not import actions.ts; `swath` and `swathCost` are in upgrades.ts.
import { cacheAt } from './caches.ts'
import { addTally, inMap, seedOf } from './common.ts'
import { OBJECTS } from './constants.ts'
import { addItems, canAdd } from './inventory.ts'
import { tileIndex } from './map.ts'
import { copyBag } from './materials.ts'
import { objectAt } from './objects.ts'
import type { FarmState, FieldObject, GameEvent, InventorySlot, ItemId, ObjectKind, Player, PlayerRecord, RejectReason, TileXY, UseItemIntent } from './types.ts'
import { swath, swathCost } from './upgrades.ts'

export type ClearingTool = (typeof OBJECTS)[ObjectKind]['tool']

/** Rule 4.3: the order in which missing tools are given. */
const CLEARING_TOOLS: readonly ClearingTool[] = ['tanglehook', 'rubblemaul']

/** Runtime guard: the Tanglehook or the Rubblemaul. */
export function isClearingTool(item: unknown): item is ClearingTool {
  return item === 'tanglehook' || item === 'rubblemaul'
}

/** The object part of rule 4.4: why `tool` cannot hit this object, or null. */
function objectReason(state: FarmState, tool: ClearingTool, object: FieldObject | null): RejectReason | null {
  if (object === null) return 'nothingToClear'
  if (OBJECTS[object.kind].tool !== tool) return 'wrongTool'
  return state.upgrades[tool] < OBJECTS[object.kind].level ? 'toolTooWeak' : null
}

/** What the next hit puts in the bag: nothing before the last one, then the kind's drop or the seeds of the cache (rules 4.5, 4.8). */
function dropOf(state: FarmState, tile: number, { kind, hp }: FieldObject): { item: ItemId; count: number } | null {
  if (hp > 1) return null
  const { drop, amount } = OBJECTS[kind]
  if (drop !== null) return { item: drop, count: amount }
  const cache = cacheAt(state.seed, tile)
  return cache === null ? null : { item: seedOf(cache.crop), count: cache.count }
}

/**
 * Rule 4.4, the `useItem` checks after `noItem`, for the target only: `nothingToClear`, `wrongTool`, `toolTooWeak`, `noEnergy`,
 * `inventoryFull`. Reads only.
 */
export function checkClear(state: FarmState, player: Player, tool: ClearingTool, tx: number, ty: number): RejectReason | null {
  const tile = tileIndex(tx, ty)
  const object = inMap(tx, ty) ? objectAt(state, tile) : null
  const reason = objectReason(state, tool, object)
  if (reason !== null || object === null) return reason
  if (swathCost(state, tool, 1) > player.energy) return 'noEnergy'
  const drop = dropOf(state, tile, object)
  return drop === null || canAdd(player.inventory, drop.item, drop.count) ? null : 'inventoryFull'
}

/** Rules 4.6 and 4.7: the tiles hit, in swath order, as far as the energy goes; one whose drop does not fit is skipped. MUTATES only `bag`. */
function takeClear(state: FarmState, player: Player, tool: ClearingTool, tx: number, ty: number, bag: InventorySlot[]): { at: TileXY; tile: number; object: FieldObject }[] {
  const hits: { at: TileXY; tile: number; object: FieldObject }[] = []
  for (const at of swath(state, player, tool, tx, ty)) {
    if (swathCost(state, tool, hits.length + 1) > player.energy) break
    const tile = tileIndex(at.x, at.y)
    const object = inMap(at.x, at.y) ? objectAt(state, tile) : null
    if (object === null || objectReason(state, tool, object) !== null) continue
    const drop = dropOf(state, tile, object)
    if (drop === null || addItems(bag, drop.item, drop.count)) hits.push({ at, tile, object })
  }
  return hits
}

/** Rule 4.6: the tiles a hit on (tx, ty) would change once `checkClear` passed, in swath order, target first. Reads only. */
export function clearTiles(state: FarmState, player: Player, tool: ClearingTool, tx: number, ty: number): TileXY[] {
  return takeClear(state, player, tool, tx, ty, copyBag(player.inventory)).map((hit) => hit.at)
}

/**
 * Rules 4.5 to 4.8 and 4.10 on each of `clearTiles`: the mark, the drop, one `objectHit`, the `cleared` tally, then the energy. A cache drops the
 * seeds of `cacheAt`. MUTATES `state`.
 */
export function applyClear(state: FarmState, player: Player, tool: ClearingTool, intent: UseItemIntent, events: GameEvent[]): void {
  const { playerId } = intent
  const hits = takeClear(state, player, tool, intent.tx, intent.ty, player.inventory)
  for (const { at, tile, object } of hits) {
    const { kind } = object
    const left = object.hp - 1
    state.objects[String(tile)] = left === 0 ? null : { kind, hp: left }
    events.push({ type: 'objectHit', t: state.time, playerId, tx: at.x, ty: at.y, kind, left })
    if (left === 0) addTally(player, 'cleared', 1)
  }
  player.energy -= swathCost(state, tool, hits.length)
}

/** Rule 4.3: puts each missing clearing tool, hook first, into the first empty slot; none with a full bag. MUTATES `record`. */
export function grantTools(record: PlayerRecord): void {
  for (const tool of CLEARING_TOOLS) {
    if (!record.inventory.some((slot) => slot?.item === tool)) addItems(record.inventory, tool, 1)
  }
}
