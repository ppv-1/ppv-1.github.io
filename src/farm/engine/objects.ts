// What stands on a soil tile, and the weeds that come back (specs/farm/clearing.md rule 3).
// Depends on: constants, caches (cacheObject), channels (hasChannel), fixtures, map, rng, stream, weather (dayIndexOf).
import { cacheObject } from './caches.ts'
import { hasChannel } from './channels.ts'
import {
  CLEAR_ROWS,
  HOME_H,
  HOME_W,
  MAP_H,
  MAP_W,
  OBJECT_SALT,
  OBJECTS,
  OVERGROWTH_ON,
  PATCH_CELL,
  PATCH_FILL,
  PATCH_ROW,
  PATCH_SALT,
  PATCH_SLOPE,
  PATCHES,
  REGROW_GAP,
  REGROW_SALT,
  REGROW_TRIES,
  WILD_SEEDS_ON,
} from './constants.ts'
import { fixtureAt } from './fixtures.ts'
import type { FixtureSource } from './fixtures.ts'
import { tileAt, tileIndex, tileOfIndex } from './map.ts'
import { nextInt, nextU32 } from './rng.ts'
import { stream } from './stream.ts'
import type { FarmState, FieldObject, ObjectKind } from './types.ts'
import { dayIndexOf } from './weather.ts'

const PER_MILLE = 1000
const PERCENT = 100
const U16 = 65536
/** Rule 3.1 order without `cache`: the kinds of the plain draw. */
const PLAIN_KINDS = (Object.keys(OBJECTS) as ObjectKind[]).filter((kind) => kind !== 'cache')
/** True for each soil tile, by index: read once, since the draw runs for every tile the renderer bakes. */
const SOIL: readonly boolean[] = Array.from({ length: MAP_W * MAP_H }, (_, tile) => {
  const { x, y } = tileOfIndex(tile)
  return tileAt(x, y) === 'soil'
})
const isSoil = (tile: number): boolean => SOIL[tile] === true
/** Rule 3.10a: every soil tile, ascending. */
const SOIL_TILES = [...SOIL.keys()].filter(isSoil)

const inHome = (x: number, y: number): boolean => x < HOME_W && y < HOME_H

/** What the seed and the settings alone decide. */
export type ObjectSource = Pick<FarmState, 'seed' | 'settings' | 'clearHome'>

/**
 * Rule 3.4d: the u32 of one corner of the slanted grid, both fields in it. Corners that are diagonal neighbours in a block of four are each
 * other's opposite, so every farm has its share of patches and glades.
 */
function corner(seed: number, cu: number, cv: number): number {
  const pair = ((cv >> 1) * PATCH_ROW + (cu >> 1)) * 2 + ((cu + cv) & 1)
  const drawn = nextU32(stream(seed, pair, PATCH_SALT))
  return (cu & 1) === 0 ? drawn : ~drawn >>> 0
}

/** Rule 3.4d: the two smooth fields at a tile, 0 to 999: how overgrown the place is, and which patch it lies in. */
function patchAt(seed: number, x: number, y: number): { fullness: number; patch: number } {
  const u = 2 * x + y
  const v = 2 * y - x + MAP_W
  const [cu, cv] = [Math.floor(u / PATCH_CELL), Math.floor(v / PATCH_CELL)]
  const [fu, fv] = [u % PATCH_CELL, v % PATCH_CELL]
  let fullness = 0
  let patch = 0
  for (let i = 0; i < 4; i++) {
    const [du, dv] = [i & 1, i >> 1]
    const weight = (du === 1 ? fu : PATCH_CELL - fu) * (dv === 1 ? fv : PATCH_CELL - fv)
    const h = corner(seed, cu + du, cv + dv)
    fullness += weight * (h >>> 16)
    patch += weight * (h % U16)
  }
  const scale = (sum: number): number => Math.floor((sum * PER_MILLE) / (PATCH_CELL * PATCH_CELL * U16))
  return { fullness: scale(fullness), patch: scale(patch) }
}

/** Rule 3.4f: the home field never needs a level 2 tool. */
const HOME_KIND: Readonly<Partial<Record<ObjectKind, ObjectKind>>> = { stump: 'log', boulder: 'rock' }

/**
 * Rules 3.4c to f, the plain draw: what the seed puts on a tile without caches and rings, at full hit points, or null. The map panel draws it
 * on caches that are not found (rule 16.8). Pure.
 */
export function plainObject(state: ObjectSource, tile: number): FieldObject | null {
  const { overgrowth } = state.settings
  const { x, y } = tileOfIndex(tile)
  const home = inHome(x, y)
  if (overgrowth === 'off' || (home && (state.clearHome || y <= CLEAR_ROWS)) || !isSoil(tile)) return null
  const { less, least, most, homePercent } = PATCH_FILL[overgrowth]
  const draws = stream(state.seed, tile, OBJECT_SALT)
  const r = nextInt(draws, PER_MILLE)
  if (r >= most) return null // no place is fuller, so the fields need no look
  const { fullness, patch } = patchAt(state.seed, x, y)
  const fill = Math.min(most, Math.max(least, PATCH_SLOPE * fullness - less))
  if (r >= (home ? Math.floor((fill * homePercent) / PERCENT) : fill)) return null
  const shares = PATCHES.find(({ under }) => patch < under)
  let left = nextInt(draws, PERCENT)
  for (const drawn of PLAIN_KINDS) {
    left -= shares?.[drawn] ?? 0
    if (left >= 0) continue
    const kind = (home ? HOME_KIND[drawn] : undefined) ?? drawn
    return { kind, hp: OBJECTS[kind].hp }
  }
  return null
}

/** Rule 3.4: a cache or its ring (rule 16), else the plain draw. Marks, plots, channels and chests are the caller's concern. Pure. */
export function generatedObject(state: ObjectSource, tile: number): FieldObject | null {
  return (WILD_SEEDS_ON ? cacheObject(state, tile) : null) ?? plainObject(state, tile)
}

/** Rule 3.2: the object on a tile, or null: none off soil or under a plot, channel, chest or fixture; else the mark; else what the seed says. Reads only. */
export function objectAt(state: ObjectSource & Pick<FarmState, 'plots' | 'channels' | 'chests' | 'objects'> & FixtureSource, tile: number): FieldObject | null {
  if (!OVERGROWTH_ON || !isSoil(tile)) return null
  const key = String(tile)
  if (Object.hasOwn(state.plots, key) || Object.hasOwn(state.chests, key)) return null
  const object = Object.hasOwn(state.objects, key) ? (state.objects[key] ?? null) : generatedObject(state, tile)
  // Last, because these search: tiles without an object, channels among them, never pay for it.
  return object === null || hasChannel(state, tile) || fixtureAt(state, tile) !== null ? null : object
}

/** Rule 3.10b: true if a plot, a channel, a chest or a fixture (stock.md rule 1.11) lies within REGROW_GAP tiles. */
function nearUsedLand(state: FarmState, tile: number): boolean {
  const { x, y } = tileOfIndex(tile)
  for (let ty = y - REGROW_GAP; ty <= y + REGROW_GAP; ty++) {
    for (let tx = x - REGROW_GAP; tx <= x + REGROW_GAP; tx++) {
      if (tx < 0 || tx >= MAP_W) continue // it would name a tile of the next row
      const near = tileIndex(tx, ty)
      const key = String(near)
      if (Object.hasOwn(state.plots, key) || Object.hasOwn(state.chests, key) || fixtureAt(state, near) !== null) return true
    }
  }
  return state.channels.some((channel) => {
    const c = tileOfIndex(channel)
    return Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) <= REGROW_GAP
  })
}

/**
 * Rule 3.10: the weeds of one night. `endDay` calls it once the new date and the morning water are set, before the spawn. Never draws
 * `state.rng`. MUTATES `state.objects`.
 */
export function regrowWeeds(state: FarmState): void {
  const draws = stream(state.seed, dayIndexOf(state, state.settings), REGROW_SALT)
  for (let i = 0; i < REGROW_TRIES[state.settings.overgrowth]; i++) {
    const tile = SOIL_TILES[nextInt(draws, SOIL_TILES.length)]
    if (tile === undefined) continue
    const { x, y } = tileOfIndex(tile)
    if ((inHome(x, y) && y <= CLEAR_ROWS) || objectAt(state, tile) !== null || nearUsedLand(state, tile)) continue
    state.objects[String(tile)] = { kind: 'weed', hp: OBJECTS.weed.hp }
  }
}
