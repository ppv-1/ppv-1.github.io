// Every switch as shipped (no engine mocks): all the features share the chunks of clearing.md rule 2.
import { Container, Sprite } from 'pixi.js'
import { describe, expect, it } from 'vitest'
import { MAP_H, MAP_W, MACHINE_IDS, MAX_CHESTS, MAX_PENS, MAX_TREES, objectAt, penCover, tileAt } from '../engine/index.ts'
import type { FarmState, MachineId } from '../engine/index.ts'
import { makeState, setCrop } from '../engine/test-helpers.ts'
import { CHUNK_COUNT, CHUNK_KEEP_TILES, chunkInView, chunkOf } from './chunks.ts'
import { createField } from './field.ts'
import { createStock } from './stock.ts'
import { cameraAt, fakeTables } from './test-art.ts'

const PLOTS = 1500
const FENCE = 500
const MACHINES = 28

function sprites(node: Container): Sprite[] {
  return node instanceof Sprite ? [node] : node.children.flatMap((c) => sprites(c as Container))
}
const isSoil = (i: number): boolean => tileAt(i % MAP_W, Math.floor(i / MAP_W)) === 'soil'

/** A `wild` farm holding the most of everything at once, spread over the whole map. */
function fullFarm(): FarmState {
  const s = makeState({ settings: { overgrowth: 'wild' } })
  const used = new Set<number>()
  const soil = Array.from({ length: MAP_W * MAP_H }, (_, i) => i).filter(isSoil)
  /** `count` unused soil tiles, evenly spread. */
  const take = (count: number): number[] => {
    const free = soil.filter((i) => !used.has(i))
    const step = free.length / count
    const out = Array.from({ length: count }, (_, n) => free[Math.floor(n * step)])
    for (const i of out) used.add(i)
    return out
  }
  const anchors = soil.filter((i) => i % MAP_W < MAP_W - 2 && penCover(i).every(isSoil))
  for (let p = 0; p < MAX_PENS; p++) {
    const tile = anchors[Math.floor(((p + 0.5) * anchors.length) / MAX_PENS)]
    for (const c of penCover(tile)) used.add(c)
    const animal = { happiness: 80, tended: false, product: 'epic' as const }
    s.pens[tile] = { species: 'fennock', trough: 0, animals: [{ ...animal }, { ...animal }, { ...animal }] }
  }
  for (const i of take(MAX_TREES)) s.trees[i] = { kind: 'veilpear', days: 10, rarity: 'epic' }
  // The fence runs along rows, so most posts carry two arms.
  const rows = soil.filter((i) => !used.has(i) && Math.floor(i / MAP_W) % 8 === 7)
  expect(rows.length).toBeGreaterThanOrEqual(FENCE)
  for (const i of rows.slice(0, FENCE)) {
    used.add(i)
    s.decor[i] = 'railFence'
  }
  take(MACHINES).forEach((i, n) => {
    s.machines[i] = { kind: MACHINE_IDS[n % MACHINE_IDS.length] as MachineId, load: { item: 'dewbulb', rarity: 'epic', readyAt: 0 } }
  })
  for (const i of take(MAX_CHESTS)) s.chests[i] = []
  for (const i of take(PLOTS)) setCrop(s, i % MAP_W, Math.floor(i / MAP_W), { kind: 'dewbulb', days: 3, rarity: 'epic' })
  return s
}

describe('all features in one field (clearing.md rule 2, CL-AC-10)', () => {
  it('stays inside the chunk and sprite limits over the whole map and frees what leaves', () => {
    const state = fullFarm()
    expect(Object.keys(state.plots).length).toBe(PLOTS)
    expect(Object.keys(state.decor).length).toBe(FENCE)
    expect(Array.from({ length: MAP_W * MAP_H }, (_, i) => objectAt(state, i)).filter(Boolean).length).toBeGreaterThan(500)
    const field = createField(fakeTables())
    const sorted = new Container()
    const stock = createStock(fakeTables(), sorted)
    const peak = { chunks: 0, field: 0, made: 0, stock: 0, props: 0 }
    const sweep = (): void => {
      for (let y = 0; y <= MAP_H; y += 4) {
        for (let x = 0; x <= MAP_W; x += 4) {
          // Half a tile off the grid, so the view reaches three chunk rows as a walking camera does.
          const camera = cameraAt(x - 14.5, y - 0.5)
          field.update(state, camera)
          stock.update(state, field.isLive, 0, true)
          const attached = [...sprites(field.plots), ...sprites(field.crops)]
          const { liveChunks, fieldSprites } = field.counts()
          let plotsNear = 0
          for (const key in state.plots) {
            const i = Number(key)
            if (chunkInView(chunkOf(i % MAP_W, Math.floor(i / MAP_W)), camera, CHUNK_KEEP_TILES)) plotsNear++
          }
          expect(liveChunks).toBeLessThanOrEqual(12)
          expect(attached.length).toBeLessThanOrEqual(256 * liveChunks + 2 * plotsNear)
          expect(fieldSprites).toBeLessThanOrEqual(256 * 12 + 2 * PLOTS)
          // A sprite hangs only in a live chunk (tile = zIndex).
          expect(attached.every((s) => field.isLive(chunkOf(s.zIndex % MAP_W, Math.floor(s.zIndex / MAP_W))))).toBe(true)
          peak.chunks = Math.max(peak.chunks, liveChunks)
          peak.field = Math.max(peak.field, attached.length)
          peak.made = fieldSprites
          peak.stock = Math.max(peak.stock, sprites(sorted).length)
          peak.props = Math.max(peak.props, stock.props.length)
        }
      }
    }
    sweep()
    const first = peak.made
    sweep()
    expect(peak.made).toBe(first)
    field.update(state, cameraAt(10 * MAP_W, 10 * MAP_H))
    stock.update(state, field.isLive, 0, true)
    expect(Array.from({ length: CHUNK_COUNT }, (_, c) => field.isLive(c)).includes(true)).toBe(false)
    expect([...sprites(field.plots), ...sprites(field.crops)]).toEqual([])
    expect(stock.props).toEqual([])
    expect(sprites(sorted)).toEqual([])
    console.log('all-on peaks', JSON.stringify(peak))
  }, 120_000)
})
