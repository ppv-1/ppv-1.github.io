import { describe, expect, it, vi } from 'vitest'
import type * as constants from '../../engine/constants.ts'
import { PALETTE } from '../../assets/ids.ts'
import { cachesOf, objectAt, plainObject, tileIndex, tileOfIndex, tilesAround } from '../../engine/index.ts'
import type { FarmState } from '../../engine/index.ts'
import { addPlayer, emptySlots, makeState, setCrop, setPlot } from '../../engine/test-helpers.ts'
import { MAP_ELEMENTS, MAP_PX_H, MAP_PX_W, MAP_ROLES, mapFacts, mapLegend, mapPixels, mapRgba } from './map-panel.ts'
import type { MapElement } from './map-panel.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
}))

const G = 'ink'
/** The roles of a square of pixels whose top left is (left, top). */
function block(pixels: Uint8Array, left: number, top: number, size: number): string[] {
  return Array.from({ length: size * size }, (_, i) => MAP_ROLES[pixels[(top + Math.floor(i / size)) * MAP_PX_W + left + (i % size)] ?? 0] ?? '')
}
const at = (state: FarmState, x: number, y: number, me = 'p1') => block(mapPixels(state, me), x * 2, y * 2, 2)

describe('mapPixels (CL-AC-21)', () => {
  it('draws the terrain two pixels a tile', () => {
    const state = makeState({ settings: { overgrowth: 'off' } })
    expect(mapPixels(state, 'p1')).toHaveLength(MAP_PX_W * MAP_PX_H)
    expect(at(state, 20, 20)).toEqual(['straw', 'straw', 'straw', 'straw'])
    expect(at(state, 5, 4)).toEqual(['paper', 'paper', 'paper', 'paper'])
    expect(at(state, 45, 35)[0]).toBe('water-mid')
    expect(at(state, 95, 0)[0]).toBe('leaf-mid')
    expect(at(state, 95, 63)[0]).toBe('bark-light')
    expect(at(state, 2, 7)).toEqual([G, G, G, G])
  })

  it('puts objects, plots, crops, a channel and a chest at the right pixels', () => {
    const state = makeState()
    state.objects[String(tileIndex(8, 7))] = { kind: 'rock', hp: 1 }
    state.objects[String(tileIndex(9, 7))] = { kind: 'boulder', hp: 1 }
    state.objects[String(tileIndex(10, 7))] = { kind: 'weed', hp: 1 }
    expect(at(state, 8, 7)).toEqual([G, G, 'stone-mid', G])
    expect(at(state, 9, 7)).toEqual([G, 'stone-mid', 'stone-mid', 'stone-mid'])
    expect(at(state, 10, 7)).toEqual([G, 'leaf-mid', 'leaf-mid', G])
    setPlot(state, 1, 7)
    setPlot(state, 2, 7, { watered: true, crop: null })
    setCrop(state, 3, 7, { kind: 'dewbulb', days: 1 })
    setCrop(state, 4, 7, { kind: 'dewbulb', days: 3 }, true)
    setCrop(state, 5, 7, { kind: 'dewbulb', days: 1, withered: true })
    state.channels = [tileIndex(6, 7)]
    state.chests[String(tileIndex(7, 7))] = emptySlots()
    expect(at(state, 1, 7)).toEqual(['straw', G, G, G])
    expect(at(state, 2, 7)).toEqual(['water-mid', G, 'water-mid', G])
    expect(at(state, 3, 7)).toEqual(['sprout', G, G, 'sprout'])
    expect(at(state, 4, 7)).toEqual(['sun', G, 'sun', 'sun'])
    expect(at(state, 5, 7)).toEqual(['straw', G, G, G])
    expect(at(state, 6, 7)).toEqual(['water-light', 'water-light', G, G])
    expect(at(state, 7, 7)).toEqual(Array(4).fill('berry-light'))
  })

  it('draws the farmers over everything, the local one last', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 10, y: 8 } })
    addPlayer(state, 'p2', { tile: { x: 11, y: 8 } })
    const pixels = mapPixels(state, 'p1')
    expect(block(pixels, 19, 15, 4)).toEqual([...Array(5).fill('paper'), G, G, 'paper', 'paper', G, G, ...Array(5).fill('paper')])
    expect(block(pixels, 22, 16, 2)).toEqual(['paper', 'berry-light', 'paper', 'berry-light'])
    expect(block(mapPixels(state, 'p2'), 21, 15, 2)).toEqual(['paper', 'paper', 'paper', G])
  })
})

describe('seed mounds on the map (CL-AC-51)', () => {
  /** The picture of the plain draw alone, for the 9 tiles around each cache. */
  const expectPlain = (state: FarmState) => {
    const pixels = mapPixels(state, 'p1')
    for (const { tile } of cachesOf(state.seed)) {
      for (const i of [tile, ...tilesAround(tile)]) {
        const kind = plainObject(state, i)?.kind as Exclude<MapElement, 'found'> | undefined
        const { x, y } = tileOfIndex(i)
        const { role, pattern } = MAP_ELEMENTS[kind ?? 'ground']
        expect(block(pixels, x * 2, y * 2, 2), `${x},${y}`).toEqual([...pattern].map((bit) => (bit === '1' ? role : G)))
      }
    }
  }

  it.each(['off', 'light', 'wild'] as const)('gives none away with overgrowth %s, also when one is damaged', (overgrowth) => {
    const state = makeState({ settings: { overgrowth } })
    expectPlain(state)
    state.objects[String(cachesOf(1)[0]?.tile)] = { kind: 'cache', hp: 1 }
    expectPlain(state)
  })

  it('shows a mark on the ring as it is', () => {
    const state = makeState()
    const ring = tilesAround(cachesOf(1)[13]?.tile ?? 0)[1] ?? 0
    expect(objectAt(state, ring)?.kind).toBe('boulder')
    state.objects[String(ring)] = null
    const { x, y } = tileOfIndex(ring)
    expect(at(state, x, y)).toEqual([G, G, G, G])
  })

  it('paints a found one in foam, also under a crop, and counts it', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    const first = cachesOf(1)[0]?.tile ?? 0
    expect(mapFacts(state, 'p1')).toEqual(['You are in the home field.', '0 crops are ripe.', '0 of 14 seed mounds found.'])
    state.objects[String(first)] = null
    const { x, y } = tileOfIndex(first)
    setCrop(state, x, y, { kind: 'dewbulb', days: 3 })
    expect(at(state, x, y)).toEqual(Array(4).fill('foam'))
    expect(mapFacts(state, 'p1').slice(1)).toEqual(['1 crop is ripe.', '1 of 14 seed mounds found.'])
  })
})

describe('roles, patterns and legend', () => {
  const luminance = (hex: string) =>
    [1, 3, 5]
      .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0)

  it('CL-AC-52: at least 3:1 against the ground, and no pattern but 1111 twice', () => {
    for (const role of MAP_ROLES.slice(1)) expect((luminance(PALETTE[role]) + 0.05) / (luminance(PALETTE.ink) + 0.05), role).toBeGreaterThanOrEqual(3)
    const patterns = Object.values(MAP_ELEMENTS).map((e) => e.pattern as string).filter((p) => p !== '1111')
    expect(new Set(patterns).size).toBe(patterns.length)
  })

  // With the kinds of stock.md rule 15.12 and the machine of pantry.md rule 7.10.
  it('names every element of rule 9.4 in order, each swatch with its own pattern', () => {
    const legend = mapLegend()
    expect(legend.map((e) => e.label)).toEqual([
      'Open ground', 'Path', 'Water', 'Tree', 'Fence', 'Building', 'Weed', 'Log', 'Rock', 'Stump', 'Boulder', 'Dry plot', 'Wet plot', 'Growing crop', 'Ripe crop',
      'Channel', 'Chest', 'Pen', 'Orchard tree', 'Ripe orchard tree', 'Field gate', 'Paving slab', 'Machine', 'Found seeds', 'You', 'Another farmer',
    ])
    expect(legend.every((e) => e.pixels.length === e.size * e.size)).toBe(true)
    expect([...(legend[8]?.pixels ?? [])]).toEqual([0, 0, MAP_ROLES.indexOf('stone-mid'), 0])
  })

  it('turns roles into the bytes of the palette', () => {
    expect([...mapRgba(Uint8Array.of(0, 1))]).toEqual([0x2b, 0x21, 0x18, 255, 0xd9, 0xb2, 0x6a, 255])
  })

  it('tells the new land from the home field', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 40, y: 5 } })
    expect(mapFacts(state, 'p1')[0]).toBe('You are in the new land.')
  })
})
