// The seed sweeps of clearing.md rule 16. Apart from caches.test.ts because constants under `vi.mock` read about ten times slower.
import { describe, expect, it } from 'vitest'
import { cacheObject, cachesOf } from './caches.ts'
import { CACHE_COUNT, CACHE_GAP, HOME_H, HOME_W, MAP_H, MAP_ROWS, MAP_W, OBJECTS, WILD_CROPS } from './constants.ts'
import { isWalkable, spawnTile, tileAt, tileIndex, tileOfIndex, tilesAround } from './map.ts'
import { plainObject } from './objects.ts'
import { makeState } from './test-helpers.ts'

const NEAR_AND_MIDDLE = 7
const LEVEL = 2
const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919)

const depth = (tile: number): number => {
  const { x, y } = tileOfIndex(tile)
  return Math.abs(x - 5) + Math.abs(y - 4)
}

const WALKABLE: readonly boolean[] = Array.from({ length: MAP_W * MAP_H }, (_, tile) => {
  const { x, y } = tileOfIndex(tile)
  const terrain = tileAt(x, y)
  return terrain !== null && isWalkable(terrain)
})

/** How many caches come into reach with both tools at LEVEL, on a new farm: a flood fill from spawn over open and clearable tiles. */
function reached(seed: number, overgrowth: 'light' | 'wild'): number {
  const state = makeState({ seed, settings: { overgrowth } })
  const spawn = spawnTile(0)
  const queue = [tileIndex(spawn.x, spawn.y)]
  const seen = new Set(queue)
  for (const tile of queue) {
    for (const next of [tile - MAP_W, tile - 1, tile + 1, tile + MAP_W]) {
      if (seen.has(next) || WALKABLE[next] !== true) continue
      seen.add(next) // each tile is judged once
      const object = cacheObject(state, next) ?? plainObject(state, next) // rule 3.4 without the switches
      if (object === null || OBJECTS[object.kind].level <= LEVEL) queue.push(next)
    }
  }
  const stood = new Set(queue)
  return cachesOf(seed).filter(({ tile }) => tilesAround(tile).some((t) => stood.has(t))).length
}

describe('every farm (rules 16.1 to 16.4)', () => {
  it('CL-AC-46 on every seed: 14, in their bands, apart, on 9 soil tiles of the new land, 3 or 4 of each crop, the right counts', () => {
    for (const seed of SEEDS) {
      const caches = cachesOf(seed)
      expect(caches).toHaveLength(CACHE_COUNT)
      expect(caches.map(({ tile }) => (depth(tile) < 60 ? 'n' : depth(tile) < 100 ? 'm' : 'f')).join('')).toBe('nnmmmmmfffffff')
      caches.forEach(({ tile, count }, i) => {
        const { x, y } = tileOfIndex(tile)
        const earlier = caches.slice(0, i).map((c) => tileOfIndex(c.tile))
        expect(earlier.filter((o) => Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) <= CACHE_GAP)).toEqual([])
        const around = [tile, ...tilesAround(tile)].map(tileOfIndex)
        expect(around.filter((p) => MAP_ROWS[p.y]?.[p.x] === '.' && !(p.x < HOME_W && p.y < HOME_H))).toHaveLength(9)
        expect(i < NEAR_AND_MIDDLE ? [1, 2] : [2, 3]).toContain(count)
      })
      for (const crop of WILD_CROPS) expect([3, 4]).toContain(caches.filter((c) => c.crop === crop).length)
    }
  }, 60_000)

  it('CL-AC-47 with both at level 2, all 14 on each of 300 seeds', () => {
    for (const seed of SEEDS) {
      for (const overgrowth of ['light', 'wild'] as const) expect(reached(seed, overgrowth)).toBe(CACHE_COUNT)
    }
  }, 60_000)
})
