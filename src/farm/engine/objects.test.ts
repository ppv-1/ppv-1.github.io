// CL-AC-14, 15, 17, 18 and the overgrowth half of 42: what stands on a tile, and the weeds that come back (specs/farm/clearing.md rule 3),
// also with the fixtures of stock.md rule 1.11 (SK-AC-2).
import { describe, expect, it, vi } from 'vitest'
import { nextDate } from './clock.ts'
import { DECOR_IDS } from './common.ts'
import { CLEAR_ROWS, HOME_H, HOME_W, MAP_H, MAP_W, MS_PER_DAY, OBJECTS, REGROW_GAP, REGROW_TRIES, TICK_MS } from './constants.ts'
import { advance, canUseItem, createFarm } from './farm.ts'
import { hashState } from './hash.ts'
import { tileAt, tileIndex, tileOfIndex, tilesAround } from './map.ts'
import { generatedObject, objectAt, plainObject, regrowWeeds } from './objects.ts'
import { replay } from './replay.ts'
import { fromSave, toSave } from './save.ts'
import { addPlayer, cloneState, emptySlots, eventsOfType, joinIntent, makeState, setPlot, slotsWith } from './test-helpers.ts'
import type { FarmState, FieldObject, Intent, ObjectKind, OrchardTree, Pen, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), OVERGROWTH_ON: true, CLEARING_TOOLS_ON: true, STORAGE_ON: true, WILD_SEEDS_ON: true, PENS_ON: true, ORCHARD_ON: true, DECOR_ON: true }))

type Overgrowth = WorldSettings['overgrowth']
const KINDS = Object.keys(OBJECTS) as ObjectKind[]
const TILES = Array.from({ length: MAP_W * MAP_H }, (_, tile) => tile)
const SOIL = TILES.filter((tile) => tileAt(tileOfIndex(tile).x, tileOfIndex(tile).y) === 'soil')
/** Rule 3.13e, day index 1 of seed 1. */
const FIRST_NIGHT = [[10, 24], [77, 45], [31, 47], [58, 31], [76, 13], [23, 46], [71, 24], [91, 32]] as const
/** The seed sweeps take one or two seconds alone, more while the whole suite runs. */
const SWEEP_MS = 30000
/** Rule 3.4g, percent of the tiles over many seeds: weed, log, rock, stump, boulder. */
const SHARES = {
  light: { home: [4, 2, 2, 0, 0], newLand: [24, 8.5, 10.5, 3.5, 3.5] },
  wild: { home: [8, 3.5, 4.5, 0, 0], newLand: [34, 11.5, 14.5, 5, 5] },
} as const
const WEED: FieldObject = { kind: 'weed', hp: 1 }

const inHome = (tile: number): boolean => tileOfIndex(tile).x < HOME_W && tileOfIndex(tile).y < HOME_H
const inClearRows = (tile: number): boolean => inHome(tile) && tileOfIndex(tile).y <= CLEAR_ROWS
const at = (x: number, y: number): string => String(tileIndex(x, y))

function farm(overgrowth: Overgrowth, seed = 1, clearHome = false): FarmState {
  return { ...makeState({ seed, settings: { overgrowth } }), clearHome }
}
/** A farm where every soil tile was cleared, on the morning of day index 1. */
function clearedFarm(overgrowth: Overgrowth): FarmState {
  const state = farm(overgrowth)
  state.day = 2
  for (const tile of SOIL) state.objects[String(tile)] = null
  return state
}
const emptyPen = (): Pen => ({ species: null, trough: 0, animals: [] })
const sapling = (): OrchardTree => ({ kind: 'veilpear', days: 0 })
const weeds = (state: FarmState): number[] => SOIL.filter((tile) => state.objects[String(tile)] != null)
function count(state: FarmState, read: typeof plainObject): number[] {
  const kinds = SOIL.map((tile) => read(state, tile)?.kind)
  return KINDS.map((kind) => kinds.filter((k) => k === kind).length)
}

describe('the draw (rule 3.4)', () => {
  it('CL-AC-14 gives the vectors of rule 3.13a to c', () => {
    const row = (overgrowth: Overgrowth, y: number) => Array.from({ length: 13 }, (_, i) => generatedObject(farm(overgrowth), tileIndex(40 + i, y))?.kind ?? null)
    expect(row('light', 7)).toEqual(['weed', 'weed', 'stump', 'weed', 'weed', 'weed', 'weed', 'rock', 'rock', null, null, 'weed', null])
    expect(row('light', 20)).toEqual(['log', 'log', 'stump', 'log', 'weed', 'weed', null, 'weed', null, 'weed', null, null, null])
    expect(row('wild', 20)).toEqual(['log', 'log', 'stump', 'log', 'weed', 'weed', 'weed', 'weed', 'weed', 'weed', 'stump', 'log', 'weed'])
    const home = SOIL.filter((tile) => inHome(tile) && generatedObject(farm('light'), tile) !== null).slice(0, 4)
    expect(home.map((tile) => [generatedObject(farm('light'), tile)?.kind, tileOfIndex(tile)])).toEqual([
      ['weed', { x: 12, y: 11 }],
      ['rock', { x: 28, y: 11 }],
      ['rock', { x: 8, y: 12 }],
      ['rock', { x: 9, y: 12 }],
    ])
  })

  it('CL-AC-14 gives the whole-map counts of rule 3.13d, plain and with caches and rings', () => {
    expect(count(farm('light'), plainObject)).toEqual([1000, 372, 463, 152, 169, 0])
    expect(count(farm('light'), generatedObject)).toEqual([983, 363, 460, 174, 195, 14])
  })

  it.each(['light', 'wild'] as const)('CL-AC-14 %s: over 100 seeds each share is within 0.5 points of rule 3.4g, at full hit points', (overgrowth) => {
    const drawn = SOIL.filter((tile) => !inClearRows(tile))
    const totals = { home: new Map<string, number>(), newLand: new Map<string, number>() }
    for (let seed = 0; seed < 100; seed++) {
      const state = farm(overgrowth, seed)
      for (const tile of drawn) {
        const object = plainObject(state, tile)
        if (object === null) continue
        if (object.hp !== OBJECTS[object.kind].hp) throw new Error(`${object.kind} at ${object.hp}`)
        const region = totals[inHome(tile) ? 'home' : 'newLand']
        region.set(object.kind, (region.get(object.kind) ?? 0) + 1)
      }
    }
    for (const region of ['home', 'newLand'] as const) {
      const tiles = 100 * drawn.filter((tile) => inHome(tile) === (region === 'home')).length
      SHARES[overgrowth][region].forEach((share, i) => {
        const drawnShare = (100 * (totals[region].get(KINDS[i] ?? '') ?? 0)) / tiles
        expect(Math.abs(drawnShare - share)).toBeLessThan(0.5)
        if (share === 0) expect(drawnShare).toBe(0)
      })
    }
  }, SWEEP_MS)

  it('CL-AC-14 the clear rows, everything but soil, and the home field with clearHome have nothing; off has only caches', () => {
    const soil = new Set(SOIL)
    for (let seed = 0; seed < 20; seed++) {
      const wild = farm('wild', seed)
      expect(TILES.filter((tile) => (inClearRows(tile) || !soil.has(tile)) && generatedObject(wild, tile) !== null)).toEqual([])
      const migrated = farm('light', seed, true)
      expect(SOIL.filter((tile) => inHome(tile) && generatedObject(migrated, tile) !== null)).toEqual([])
      const newLand = SOIL.filter((tile) => !inHome(tile))
      expect(newLand.map((tile) => generatedObject(migrated, tile))).toEqual(newLand.map((tile) => generatedObject(farm('light', seed), tile)))
      expect(SOIL.filter((tile) => plainObject(farm('off', seed), tile) !== null)).toEqual([])
      expect(SOIL.map((tile) => generatedObject(farm('off', seed), tile)?.kind ?? 'cache').every((kind) => kind === 'cache')).toBe(true)
    }
  }, SWEEP_MS)

  // An even scatter of the same amounts gave, on these seeds: `light` 0.14 to 0.17, 0.03 to 0.05 and 0.03 to 0.04; `wild` 0.21 to 0.23, 0.24 to 0.26 and 0.
  it.each([['light', 0.3, 0.2, 0.2], ['wild', 0.35, 0.4, 0.05]] as const)('CL-AC-14 %s: the land lies in patches of one kind with glades between, on five seeds', (overgrowth, same, thick, open) => {
    for (const seed of [1, 2, 3, 42, 1234]) {
      const state = farm(overgrowth, seed)
      const land = new Map(SOIL.filter((tile) => !inHome(tile)).map((tile) => [tile, plainObject(state, tile)?.kind ?? null]))
      const places = [...land].map(([tile, kind]) => ({ kind, around: tilesAround(tile).filter((t) => land.has(t)).map((t) => land.get(t)) })).filter(({ around }) => around.length === 8)
      const objects = places.filter(({ kind }) => kind !== null)
      const alike = objects.reduce((n, { kind, around }) => n + around.filter((k) => k === kind).length, 0) / (8 * objects.length)
      const share = (test: (n: number) => boolean) => places.filter(({ around }) => test(around.filter((k) => k !== null).length)).length / places.length
      expect(alike).toBeGreaterThan(same)
      expect(share((n) => n >= 7)).toBeGreaterThan(thick)
      expect(share((n) => n <= 1)).toBeGreaterThan(open)
    }
  })

  it('every object of `light` stands on `wild` too, so the setting adds and never moves', () => {
    for (const seed of [1, 2, 3, 42, 1234]) {
      const [light, wild] = [farm('light', seed), farm('wild', seed)]
      const objects = SOIL.filter((tile) => plainObject(light, tile) !== null)
      expect(objects.map((tile) => plainObject(wild, tile))).toEqual(objects.map((tile) => plainObject(light, tile)))
    }
  })

  it('a save round trip keeps every object, touched or not', () => {
    const state = farm('light')
    const [cleared, hit] = [tileIndex(40, 7), tileIndex(46, 17)]
    state.objects = { [String(cleared)]: null, [String(hit)]: { kind: 'boulder', hp: 2 } }
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(state))))
    if (loaded === null) throw new Error('refused')
    expect(TILES.map((tile) => objectAt(loaded, tile))).toEqual(TILES.map((tile) => objectAt(state, tile)))
    expect([objectAt(loaded, cleared), objectAt(loaded, hit)]).toEqual([null, { kind: 'boulder', hp: 2 }])
  })

  it('the same seed gives the same land, another seed another', () => {
    const land = (seed: number) => JSON.stringify(SOIL.map((tile) => generatedObject(farm('light', seed), tile)))
    expect(land(7)).toBe(land(7))
    expect(land(7)).not.toBe(land(8))
  })
})

describe('objectAt (rule 3.2)', () => {
  it('CL-AC-15 a mark wins over the seed, and what is placed hides both', () => {
    const state = farm('light')
    const tile = tileIndex(46, 17) // a boulder of a rock field
    const key = String(tile)
    expect(objectAt(state, tile)).toEqual({ kind: 'boulder', hp: 6 })
    state.objects[key] = { kind: 'boulder', hp: 2 }
    expect(objectAt(state, tile)).toEqual({ kind: 'boulder', hp: 2 })
    state.objects[key] = null
    expect(objectAt(state, tile)).toBeNull()
    for (const marked of [true, false]) {
      if (marked) state.objects[key] = { ...WEED }
      else delete state.objects[key]
      for (const cover of [{ plots: { [key]: { watered: false, crop: null } } }, { channels: [tile] }, { chests: { [key]: emptySlots() } }, { trees: { [key]: sapling() } }, ...DECOR_IDS.map((id) => ({ decor: { [key]: id } }))]) {
        expect(objectAt({ ...state, ...cover }, tile)).toBeNull()
      }
      // Any of a pen's 9 tiles.
      for (let i = 0; i < 9; i++) expect(objectAt({ ...state, pens: { [at(46 - (i % 3), 17 - Math.floor(i / 3))]: emptyPen() } }, tile)).toBeNull()
      expect(objectAt(state, tile)).not.toBeNull()
    }
  })

  it('is null off soil, also with a mark there', () => {
    const state = farm('wild')
    state.objects[at(20, 20)] = { ...WEED }
    expect(objectAt(state, tileIndex(20, 20))).toBeNull()
  })
})

describe('tilling and placing (rule 3.9)', () => {
  const useAt = (tx: number, ty: number): Intent => ({ type: 'useItem', t: 0, playerId: 'p1', tx, ty })

  it.each(['hoe', 'channel', 'chest'] as const)('CL-AC-17 %s on an object is refused with overgrown and changes nothing', (item) => {
    const state = farm('light')
    addPlayer(state, 'p1', { tile: { x: 46, y: 16 }, inventory: slotsWith({ 0: { item, count: 1 } }) })
    expect(canUseItem(state, 'p1', 46, 17)).toBe('overgrown')
    const before = cloneState(state)
    expect(eventsOfType(advance(state, [useAt(46, 17)], TICK_MS), 'rejected').map((e) => e.reason)).toEqual(['overgrown'])
    expect(state).toEqual({ ...before, time: TICK_MS, clockMs: TICK_MS })
  })

  it('CL-AC-17 a wide hoe skips an object at its side', () => {
    const state = farm('light')
    state.upgrades.hoe = 2
    state.objects[at(12, 9)] = { kind: 'rock', hp: 2 }
    addPlayer(state, 'p1', { tile: { x: 11, y: 8 }, facing: 'down' })
    advance(state, [useAt(11, 9)], TICK_MS)
    expect(Object.keys(state.plots)).toEqual([at(10, 9), at(11, 9)])
    expect(objectAt(state, tileIndex(12, 9))).toEqual({ kind: 'rock', hp: 2 })
  })
})

describe('weeds come back (rule 3.10)', () => {
  it('CL-AC-18 on bare land draws the tiles of rule 3.13e and leaves state.rng alone', () => {
    const state = clearedFarm('light')
    const { rng } = state
    regrowWeeds(state)
    expect(weeds(state)).toEqual(FIRST_NIGHT.map(([x, y]) => tileIndex(x, y)).sort((a, b) => a - b))
    expect(state.objects[at(10, 24)]).toEqual(WEED)
    expect(state.rng).toBe(rng)
  })

  it.each<[string, (s: FarmState, x: number, y: number) => void]>([
    ['a plot', (s: FarmState, x: number, y: number) => void setPlot(s, x, y)],
    ['a channel', (s: FarmState, x: number, y: number) => void s.channels.push(tileIndex(x, y))],
    ['a chest', (s: FarmState, x: number, y: number) => void (s.chests[at(x, y)] = emptySlots())],
    ['a tree', (s: FarmState, x: number, y: number) => void (s.trees[at(x, y)] = sapling())],
    ...DECOR_IDS.map((id) => [id, (s: FarmState, x: number, y: number) => void (s.decor[at(x, y)] = id)] as [string, (s: FarmState, x: number, y: number) => void]),
  ])('CL-AC-18 SK-AC-2 %s stops a weed at 3 tiles in every direction, and not at 4', (_, place) => {
    const [x, y] = FIRST_NIGHT[1]
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [0, 0]] as const) {
      for (const gap of [REGROW_GAP, REGROW_GAP + 1]) {
        const state = clearedFarm('light')
        place(state, x + dx * gap, y + dy * gap)
        regrowWeeds(state)
        const grows = gap > REGROW_GAP && (dx !== 0 || dy !== 0)
        expect(state.objects[at(x, y)]).toEqual(grows ? WEED : null)
      }
    }
  })

  it('SK-AC-2 a pen stops a weed at 3 tiles from its nearest tile in every direction, and not at 4', () => {
    const [x, y] = FIRST_NIGHT[1]
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [0, 0]] as const) {
      for (const gap of [REGROW_GAP, REGROW_GAP + 1]) {
        const state = clearedFarm('light')
        // The middle of the pen is one tile past its near side, and its key one tile up and left of that.
        state.pens[at(x + dx * (gap + 1) - 1, y + dy * (gap + 1) - 1)] = emptyPen()
        regrowWeeds(state)
        expect(state.objects[at(x, y)]).toEqual(gap > REGROW_GAP && (dx !== 0 || dy !== 0) ? WEED : null)
      }
    }
  })

  it('the gap does not reach round the edge of the map', () => {
    const state = clearedFarm('light')
    const [x, y] = FIRST_NIGHT[7] // (91,32)
    setPlot(state, 1, y + 1)
    regrowWeeds(state)
    expect(state.objects[at(x, y)]).toEqual(WEED)
  })

  it('CL-AC-18 a draw on an object changes nothing, damaged or as the seed says', () => {
    const state = clearedFarm('light')
    state.objects[at(10, 24)] = { kind: 'log', hp: 1 }
    regrowWeeds(state)
    expect(state.objects[at(10, 24)]).toEqual({ kind: 'log', hp: 1 })
    const untouched = farm('wild')
    untouched.day = 2
    regrowWeeds(untouched)
    for (const key of Object.keys(untouched.objects)) expect(generatedObject(untouched, Number(key))).toBeNull()
  })

  it('CL-AC-18 off never grows a weed', () => {
    const state = clearedFarm('off')
    regrowWeeds(state)
    expect(weeds(state)).toEqual([])
  })

  it.each(['light', 'wild'] as const)('%s: 28 nights stay inside the rules', (overgrowth) => {
    const state = clearedFarm(overgrowth)
    for (let x = 3; x < 18; x++) setPlot(state, x, 20)
    state.channels = [tileIndex(70, 30), tileIndex(71, 30)]
    state.chests[at(80, 40)] = emptySlots()
    const used = [...Object.keys(state.plots).map(Number), ...state.channels, tileIndex(80, 40)].map(tileOfIndex)
    let grown = 0
    for (let night = 0; night < 28; night++) {
      const before = new Set(weeds(state))
      regrowWeeds(state)
      const fresh = weeds(state).filter((tile) => !before.has(tile))
      expect(fresh.length).toBeLessThanOrEqual(REGROW_TRIES[overgrowth])
      for (const tile of fresh) {
        const { x, y } = tileOfIndex(tile)
        expect(state.objects[String(tile)]).toEqual(WEED)
        expect(inClearRows(tile)).toBe(false)
        expect(used.every((u) => Math.max(Math.abs(u.x - x), Math.abs(u.y - y)) > REGROW_GAP)).toBe(true)
      }
      expect(before.size + fresh.length).toBe(weeds(state).length)
      grown += fresh.length
      Object.assign(state, nextDate(state, state.settings))
    }
    // Few draws are lost on this almost empty farm.
    expect(grown).toBeGreaterThan(28 * REGROW_TRIES[overgrowth] * 0.8)
  })
})

describe('replay (CL-AC-42)', () => {
  it('a log that clears a log and sees 28 nights gives the same state in one call, in chunks and through a clone', () => {
    const seed = 1
    const until = 28 * MS_PER_DAY + 5000
    const { settings } = makeState()
    const step = (t: number, dx: -1 | 0 | 1, dy: -1 | 0 | 1): Intent => ({ type: 'move', t, playerId: 'ana', dx, dy, run: false })
    const hit = (t: number): Intent => ({ type: 'useItem', t, playerId: 'ana', tx: 13, ty: 18 })
    const log: Intent[] = [
      joinIntent(0, 'ana'),
      step(100, 1, 0), // turns
      step(110, 1, 0), // row 5 from x = 4 to 13
      step(2200, 0, 1), // down to y = 17; the log at (13,18) stops the walk
      step(6000, 0, 0),
      { type: 'selectSlot', t: 6010, playerId: 'ana', slot: 3 },
      hit(6100),
      hit(6200),
      hit(6300),
    ]
    const { state, events } = replay(seed, log, until, settings)
    expect(eventsOfType(events, 'dayEnded')).toHaveLength(28)
    expect(eventsOfType(events, 'objectHit').map((e) => [e.tx, e.ty, e.left])).toEqual([[13, 18, 2], [13, 18, 1], [13, 18, 0]])
    expect(weeds(state).length).toBeGreaterThan(0)

    let chunked = createFarm(seed, settings)
    const seen = []
    for (let t = 1000; ; t = Math.min(t + 700_000, until)) {
      const from = chunked.time
      seen.push(...advance(chunked, log.filter((i) => (from === 0 || i.t > from) && i.t <= t), t))
      chunked = cloneState(chunked)
      if (t === until) break
    }
    expect(chunked).toEqual(state)
    expect(hashState(chunked)).toBe(hashState(state))
    expect(seen).toEqual(events)
  })
})
