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
  OBJECT_PER_MILLE,
  OBJECT_SALT,
  OBJECTS,
  OVERGROWTH_ON,
  REGROW_GAP,
  REGROW_SALT,
  REGROW_TRIES,
  WILD_SEEDS_ON,
} from './constants.ts'
import { fixtureAt } from './fixtures.ts'
import type { FixtureSource } from './fixtures.ts'
import { tileAt, tileIndex, tileOfIndex } from './map.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { FarmState, FieldObject, ObjectKind } from './types.ts'
import { dayIndexOf } from './weather.ts'

const PER_MILLE = 1000
/** Rule 3.1 order without `cache`: the kinds of the plain draw. */
const PLAIN_KINDS = (Object.keys(OBJECTS) as ObjectKind[]).filter((kind) => kind !== 'cache')
/** Rule 3.10a: every soil tile, ascending. */
const SOIL_TILES = Array.from({ length: MAP_W * MAP_H }, (_, tile) => tile).filter((tile) => isSoil(tile))

function isSoil(tile: number): boolean {
  const { x, y } = tileOfIndex(tile)
  return tileAt(x, y) === 'soil'
}

const inHome = (x: number, y: number): boolean => x < HOME_W && y < HOME_H

/** What the seed and the settings alone decide. */
export type ObjectSource = Pick<FarmState, 'seed' | 'settings' | 'clearHome'>

/**
 * Rule 3.4c, the plain draw: what the seed puts on a tile without caches and rings, at full hit points, or null. The map panel draws it
 * on caches that are not found (rule 16.8). Pure.
 */
export function plainObject(state: ObjectSource, tile: number): FieldObject | null {
  const { overgrowth } = state.settings
  const { x, y } = tileOfIndex(tile)
  const home = inHome(x, y)
  if (overgrowth === 'off' || (home && (state.clearHome || y <= CLEAR_ROWS)) || !isSoil(tile)) return null
  const shares = OBJECT_PER_MILLE[overgrowth][home ? 'home' : 'newLand']
  const r = nextInt(stream(state.seed, tile, OBJECT_SALT), PER_MILLE)
  let total = 0
  for (const kind of PLAIN_KINDS) {
    total += shares[kind]
    if (total > r) return { kind, hp: OBJECTS[kind].hp }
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
