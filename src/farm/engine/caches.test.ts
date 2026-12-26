import { describe, expect, it, vi } from 'vitest'
import { cacheAt, cacheObject, cachesOf, foundCaches, giveSeedBack } from './caches.ts'
import { seedOf } from './common.ts'
import { CACHE_COUNT, HOME_H, MAP_H, MAP_W, OBJECTS, SEED_BACK_PERCENT, WILD_CROPS } from './constants.ts'
import type * as constants from './constants.ts'
import { advance, canUseItem } from './farm.ts'
import { isWalkable, spawnTile, tileAt, tileIndex, tileOfIndex, tilesAround } from './map.ts'
import { generatedObject, objectAt } from './objects.ts'
import { addPlayer, cloneState, emptySlots, eventsOfType, makeState, setCrop } from './test-helpers.ts'
import type { FarmState, InventorySlot, WildCropId, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<typeof constants>()), OVERGROWTH_ON: true, CLEARING_TOOLS_ON: true, WILD_SEEDS_ON: true }))

const NEAR_AND_MIDDLE = 7
const OVERGROWTHS: readonly WorldSettings['overgrowth'][] = ['off', 'light', 'wild']

/** Rule 16.5. */
const SEED_1: readonly (readonly [number, number, WildCropId, number])[] = [
  [43, 19, 'emberquill', 1],
  [41, 26, 'tawnyburr', 1],
  [74, 13, 'hushcap', 1],
  [42, 49, 'larkspindle', 2],
  [33, 55, 'emberquill', 1],
  [67, 15, 'tawnyburr', 2],
  [40, 60, 'hushcap', 1],
  [91, 18, 'larkspindle', 2],
  [83, 47, 'emberquill', 2],
  [89, 54, 'tawnyburr', 2],
  [62, 53, 'hushcap', 3],
  [69, 49, 'larkspindle', 3],
  [72, 38, 'emberquill', 3],
  [76, 50, 'tawnyburr', 3],
]

const WALKABLE: readonly boolean[] = Array.from({ length: MAP_W * MAP_H }, (_, tile) => {
  const { x, y } = tileOfIndex(tile)
  const terrain = tileAt(x, y)
  return terrain !== null && isWalkable(terrain)
})

/** Positions in `cachesOf` that a player can stand next to: a flood fill from spawn over open tiles and tiles these levels can clear. */
function reachable(state: FarmState, hook: number, maul: number): number[] {
  const open = (tile: number): boolean => {
    if (WALKABLE[tile] !== true) return false
    const object = objectAt(state, tile)
    if (object === null) return true
    const { tool, level } = OBJECTS[object.kind]
    return level <= (tool === 'tanglehook' ? hook : maul)
  }
  const spawn = spawnTile(0)
  const queue = [tileIndex(spawn.x, spawn.y)]
  const seen = new Set(queue)
  for (const tile of queue) {
    for (const next of [tile - MAP_W, tile - 1, tile + 1, tile + MAP_W]) {
      if (!seen.has(next) && open(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return cachesOf(state.seed).flatMap(({ tile }, i) => (tilesAround(tile).some((t) => seen.has(t)) ? [i] : []))
}

const ALL = Array.from({ length: CACHE_COUNT }, (_, i) => i)

describe('cachesOf (rules 16.1 to 16.5)', () => {
  it('CL-AC-46 gives the vector of seed 1', () => {
    expect(cachesOf(1)).toEqual(SEED_1.map(([x, y, crop, count]) => ({ tile: tileIndex(x, y), crop, count })))
  })

  it('gives the same list again after another seed, and seeds differ', () => {
    const first = structuredClone(cachesOf(1))
    expect(cachesOf(2)).not.toEqual(first)
    expect(cachesOf(1)).toEqual(first)
  })
})

describe('cacheAt and cacheObject (rules 3.4, 16.3, 16.4)', () => {
  it('cacheAt names the crop and count on the 14 tiles and is null on every other', () => {
    const at = Array.from({ length: MAP_W * MAP_H }, (_, tile) => tile).filter((tile) => cacheAt(1, tile) !== null)
    expect(at).toEqual(cachesOf(1).map((c) => c.tile).sort((a, b) => a - b))
    expect(cacheAt(1, tileIndex(43, 19))).toEqual({ crop: 'emberquill', count: 1 })
  })

  it('CL-AC-46 a full mound stands on every cache tile, whatever the settings and `clearHome` are', () => {
    for (const overgrowth of OVERGROWTHS) {
      for (const clearHome of [false, true]) {
        const state = { ...makeState({ settings: { overgrowth } }), clearHome }
        for (const { tile } of cachesOf(1)) expect(objectAt(state, tile)).toEqual({ kind: 'cache', hp: 3 })
      }
    }
  })

  it('only a far cache has a ring: boulders on the sides, stumps on the corners, none on `off`', () => {
    for (const overgrowth of OVERGROWTHS) {
      const state = makeState({ settings: { overgrowth } })
      cachesOf(1).forEach(({ tile }, i) => {
        const ring = tilesAround(tile).map((t) => cacheObject(state, t))
        const [s, b] = [{ kind: 'stump', hp: 5 }, { kind: 'boulder', hp: 6 }]
        const none = i < NEAR_AND_MIDDLE || overgrowth === 'off'
        expect(ring).toEqual(none ? ring.map(() => null) : [s, b, s, b, b, s, b, s])
      })
    }
  })

  it('gives a new object each time, so a hit cannot damage the kept one', () => {
    const state = makeState()
    const object = cacheObject(state, tileIndex(43, 19))
    if (object !== null) object.hp = 1
    expect(cacheObject(state, tileIndex(43, 19))).toEqual({ kind: 'cache', hp: 3 })
  })
})

describe('reaching the caches (rule 16.3)', () => {
  it('CL-AC-47 seed 1: level 1 tools reach exactly the 7 near and middle ones, one level 2 tool reaches all 14', () => {
    for (const overgrowth of ['light', 'wild'] as const) {
      const state = makeState({ settings: { overgrowth } })
      expect(reachable(state, 1, 1)).toEqual(ALL.slice(0, NEAR_AND_MIDDLE))
      expect(reachable(state, 2, 1)).toEqual(ALL)
      expect(reachable(state, 1, 2)).toEqual(ALL)
    }
  })

  it('CL-AC-47 on `off`, all 14 with no clearing at all', () => {
    expect(reachable(makeState({ settings: { overgrowth: 'off' } }), 0, 0)).toEqual(ALL)
  })

  it('a migrated farm has the same mounds and rings', () => {
    const state = { ...makeState(), clearHome: true }
    for (const { tile } of cachesOf(1)) {
      for (const t of [tile, ...tilesAround(tile)]) expect(generatedObject(state, t)).toEqual(generatedObject(makeState(), t))
    }
  })
})

describe('clearing a mound (rule 16.4)', () => {
  it('CL-AC-48 takes 3 hits, gives its seeds once, refuses the maul and a full bag, and a later weed gives fibre only', () => {
    const state = makeState()
    const tile = tileIndex(42, 49) // 2 larkspindle seeds
    const inventory: InventorySlot[] = emptySlots().map(() => ({ item: 'stone', count: 99 }))
    inventory[0] = { item: 'tanglehook', count: 1 }
    inventory[1] = { item: 'rubblemaul', count: 1 }
    const player = addPlayer(state, 'p1', { tile: { x: 42, y: 50 }, facing: 'up', inventory })
    const hit = (): void => {
      advance(state, [{ type: 'useItem', t: state.time, playerId: 'p1', tx: 42, ty: 49 }], state.time + 10)
    }
    player.selectedSlot = 1
    expect(canUseItem(state, 'p1', 42, 49)).toBe('wrongTool')
    player.selectedSlot = 0
    hit()
    hit()
    expect(canUseItem(state, 'p1', 42, 49)).toBe('inventoryFull')
    hit()
    expect(state.objects[String(tile)]).toEqual({ kind: 'cache', hp: 1 })
    expect(foundCaches(state)).toEqual([])
    player.inventory[5] = null
    hit()
    expect(player.inventory[5]).toEqual({ item: 'larkspindleSeed', count: 2 })
    expect(state.objects[String(tile)]).toBeNull()
    expect(foundCaches(state)).toEqual([{ tile, crop: 'larkspindle', count: 2 }])
    state.objects[String(tile)] = { kind: 'weed', hp: 1 }
    player.inventory[6] = null
    hit()
    expect([player.inventory[5], player.inventory[6]]).toEqual([{ item: 'larkspindleSeed', count: 2 }, { item: 'fibre', count: 1 }])
    expect(foundCaches(state)).toHaveLength(1)
  })
})

describe('foundCaches (rule 16.8)', () => {
  it('lists cleared mounds in cache order, also under a new weed; never an untouched or a damaged one, nor a cleared ring', () => {
    const state = makeState()
    expect(foundCaches(state)).toEqual([])
    const [a, b, c] = cachesOf(1)
    const far = cachesOf(1)[13]
    if (a === undefined || b === undefined || c === undefined || far === undefined) throw new Error('no caches')
    state.objects[String(c.tile)] = null
    state.objects[String(a.tile)] = { kind: 'weed', hp: 1 }
    state.objects[String(b.tile)] = { kind: 'cache', hp: 1 }
    state.objects[String(far.tile + 1)] = null
    expect(foundCaches(state)).toEqual([a, c])
  })
})

describe('giveSeedBack (rule 16.7)', () => {
  const give = (state: FarmState, tile: number, bag = emptySlots()): boolean => giveSeedBack(state, tile, 'larkspindle', bag)

  it('CL-AC-50 gives the vector of seed 1, day index 2, and changes only the bag', () => {
    const state = makeState({ day: 3 })
    const before = cloneState(state)
    expect([1, 2, 8, 9, 17].map((x) => give(state, tileIndex(x, 7)))).toEqual([true, false, true, true, true])
    expect(state).toEqual(before)
    const bag = emptySlots()
    give(state, tileIndex(1, 7), bag)
    expect(bag.filter((s) => s !== null)).toEqual([{ item: 'larkspindleSeed', count: 1 }])
  })

  it('CL-AC-50 without room there is no seed, and other crops never give one', () => {
    const state = makeState({ day: 3 })
    const full: InventorySlot[] = emptySlots().map(() => ({ item: 'wood', count: 99 }))
    expect(give(state, tileIndex(1, 7), full)).toBe(false)
    expect(full.every((s) => s?.item === 'wood')).toBe(true)
    for (const crop of ['dewbulb', 'gildplum'] as const) expect(giveSeedBack(state, tileIndex(1, 7), crop, emptySlots())).toBe(false)
  })

  it('CL-AC-50 over 1,000 tiles the share is within 4 points of 75, and the same on replay', () => {
    const run = (): boolean[] => Array.from({ length: 1000 }, (_, i) => give(makeState({ day: 5 }), HOME_H * MAP_W + i))
    const first = run()
    expect(Math.abs(first.filter(Boolean).length / 10 - SEED_BACK_PERCENT)).toBeLessThanOrEqual(4)
    expect(run()).toEqual(first)
  })

  it('CL-AC-50 a real harvest reports it, for each wild crop, and leaves `state.rng` one bonus draw on, as for any crop', () => {
    const harvest = (kind: 'dewbulb' | WildCropId, x: number): FarmState & { seedBack: boolean | undefined } => {
      const state = makeState({ day: 3 })
      addPlayer(state, 'p1', { tile: { x, y: 8 }, inventory: emptySlots(), facing: 'up' })
      setCrop(state, x, 7, { kind, days: { dewbulb: 3, larkspindle: 4, emberquill: 5, tawnyburr: 6, hushcap: 3 }[kind] })
      const events = advance(state, [{ type: 'harvest', t: 0, playerId: 'p1', tx: x, ty: 7 }], 10)
      return { ...state, seedBack: eventsOfType(events, 'harvested')[0]?.seedBack }
    }
    const plain = harvest('dewbulb', 8)
    expect(plain.seedBack).toBe(false)
    for (const crop of WILD_CROPS) {
      const got = harvest(crop, 8)
      expect([got.seedBack, got.rng]).toEqual([true, plain.rng])
      expect(got.players['p1']?.inventory.find((s) => s?.item === seedOf(crop))?.count).toBe(1)
      expect(harvest(crop, 2).seedBack).toBe(false)
    }
  })
})
