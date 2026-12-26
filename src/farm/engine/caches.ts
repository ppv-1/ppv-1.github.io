// Seed caches, their rings and the seed a wild crop gives back (specs/farm/clearing.md rule 16).
// objects.ts imports this file, so it must not import objects.ts.
import { seedOf } from './common.ts'
import {
  CACHE_COUNT,
  CACHE_DEPTHS,
  CACHE_GAP,
  CACHE_MIN_SEEDS,
  CACHE_SALT,
  CACHES_PER_BAND,
  HOME_H,
  HOME_W,
  MAP_H,
  MAP_W,
  OBJECTS,
  SEED_BACK_PERCENT,
  SEED_BACK_SALT,
  WILD_CROPS,
} from './constants.ts'
import { addItems } from './inventory.ts'
import { DOOR_TILE, tileAt, tileOfIndex, tilesAround } from './map.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { CropId, FarmState, FieldObject, InventorySlot, ObjectKind, WildCropId } from './types.ts'
import { dayIndexOf } from './weather.ts'

const PERCENT = 100
/** Rule 16.4a: a cache holds its band's fewest seeds or one more. */
const SEED_SPREAD = 2

/** One seed cache of a farm. */
export interface SeedCache {
  /** Tile index. */ tile: number
  crop: WildCropId
  /** Seeds in it. */ count: number
}

function isNewLandSoil(tile: number): boolean {
  const { x, y } = tileOfIndex(tile)
  return tileAt(x, y) === 'soil' && !(x < HOME_W && y < HOME_H)
}

/** Rule 16.2: 0 near, 1 middle, 2 far, by the steps from the house door. */
function bandOf(tile: number): number {
  const { x, y } = tileOfIndex(tile)
  const depth = Math.abs(x - DOOR_TILE.x) + Math.abs(y - DOOR_TILE.y)
  return CACHE_DEPTHS.filter((from) => depth >= from).length
}

/** Rule 16.2a: the tiles of each band that can hold a cache, ascending. */
const BAND_TILES: readonly (readonly number[])[] = (() => {
  const bands: number[][] = CACHES_PER_BAND.map(() => [])
  for (let tile = 0; tile < MAP_W * MAP_H; tile++) {
    if (isNewLandSoil(tile) && tilesAround(tile).every(isNewLandSoil)) bands[bandOf(tile)]?.push(tile)
  }
  return bands
})()

function distance(a: number, b: number): number {
  const p = tileOfIndex(a)
  const q = tileOfIndex(b)
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))
}

interface CacheMap {
  seed: number
  list: readonly SeedCache[]
  byTile: ReadonlyMap<number, SeedCache>
  /** Stump or boulder of the far caches' rings, by tile (rule 16.3). */ rings: ReadonlyMap<number, ObjectKind>
}

function build(seed: number): CacheMap {
  const list: SeedCache[] = []
  const rings = new Map<number, ObjectKind>()
  const offset = nextInt(stream(seed, CACHE_COUNT, CACHE_SALT), WILD_CROPS.length)
  CACHES_PER_BAND.forEach((caches, band) => {
    const tiles = BAND_TILES[band] as readonly number[]
    for (let k = 0; k < caches; k++) {
      const i = list.length
      const rng = stream(seed, i, CACHE_SALT)
      let at = nextInt(rng, tiles.length)
      while (list.some((c) => distance(c.tile, tiles[at] as number) <= CACHE_GAP)) at = (at + 1) % tiles.length
      const tile = tiles[at] as number
      const count = (CACHE_MIN_SEEDS[band] as number) + nextInt(rng, SEED_SPREAD)
      list.push({ tile, crop: WILD_CROPS[(i + offset) % WILD_CROPS.length] as WildCropId, count })
      if (band < CACHES_PER_BAND.length - 1) continue
      const { x, y } = tileOfIndex(tile)
      for (const t of tilesAround(tile)) {
        const p = tileOfIndex(t)
        rings.set(t, p.x === x || p.y === y ? 'boulder' : 'stump')
      }
    }
  })
  return { seed, list, byTile: new Map(list.map((c) => [c.tile, c])), rings }
}

/** Rule 16.2d: the last seed's result. It follows from the seed alone, so it is no state. */
let last: CacheMap | null = null

function cachesFor(seed: number): CacheMap {
  if (last === null || last.seed !== seed) last = build(seed)
  return last
}

/** Rules 16.2 and 16.4: the CACHE_COUNT caches of a farm, near band first. Follows from the seed alone. */
export function cachesOf(seed: number): readonly SeedCache[] {
  return cachesFor(seed).list
}

/** Rule 16.4c: what the cache on this tile holds, found or not, or null where none lies. */
export function cacheAt(seed: number, tile: number): Pick<SeedCache, 'crop' | 'count'> | null {
  const cache = cachesFor(seed).byTile.get(tile)
  return cache === undefined ? null : { crop: cache.crop, count: cache.count }
}

/**
 * Rules 3.4a and 3.4b: `cache` on a cache tile whatever the settings are, a ring's stump or boulder unless `overgrowth` is off, else null;
 * at full hit points.
 */
export function cacheObject(state: Pick<FarmState, 'seed' | 'settings'>, tile: number): FieldObject | null {
  const { byTile, rings } = cachesFor(state.seed)
  const kind = byTile.has(tile) ? 'cache' : state.settings.overgrowth === 'off' ? undefined : rings.get(tile)
  return kind === undefined ? null : { kind, hp: OBJECTS[kind].hp }
}

/** Rule 16.8: the caches that were cleared, in the order of `cachesOf`. A damaged one is not found. Reads only. */
export function foundCaches(state: Pick<FarmState, 'seed' | 'objects'>): readonly SeedCache[] {
  return cachesOf(state.seed).filter(({ tile }) => {
    const key = String(tile)
    // null, or a weed that grew there later; a `cache` mark is only damaged.
    return Object.hasOwn(state.objects, key) && state.objects[key]?.kind !== 'cache'
  })
}

/**
 * Rule 16.7: after a harvest of a wild crop on `tile`, maybe puts one seed of it in `bag`; true if it did. False for any other crop. Never
 * draws `state.rng`. MUTATES only `bag`, which is a copy when a client looks ahead.
 */
export function giveSeedBack(state: FarmState, tile: number, crop: CropId, bag: InventorySlot[]): boolean {
  if (!(WILD_CROPS as readonly CropId[]).includes(crop)) return false
  const index = dayIndexOf(state, state.settings) * MAP_W * MAP_H + tile
  return nextInt(stream(state.seed, index, SEED_BACK_SALT), PERCENT) < SEED_BACK_PERCENT && addItems(bag, seedOf(crop), 1)
}
