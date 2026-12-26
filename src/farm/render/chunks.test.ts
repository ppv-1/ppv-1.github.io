import { Sprite } from 'pixi.js'
import type { Container } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { MAP_H, MAP_W, tileAt } from '../engine/index.ts'
import type { FarmState, Season } from '../engine/index.ts'
import { addPlayer, makeState, setCrop } from '../engine/test-helpers.ts'
import type { Camera } from './camera-type.ts'
import { createActors } from './actors.ts'
import { CHUNK_COUNT, CHUNK_KEEP_TILES, CHUNK_TILES, chunkBounds, chunkInView } from './chunks.ts'
import { createEffects } from './effects.ts'
import { createField } from './field.ts'
import { countNodes } from './pool.ts'
import { chunkBake, createTerrainLayer, createWaterLayer } from './terrain.ts'
import { cameraAt, fakeTables } from './test-art.ts'

const tables = fakeTables()
const soil: [number, number][] = []
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tileAt(x, y) === 'soil') soil.push([x, y])

/** Sprites under a node, and those that would be drawn. */
function sprites(node: Container, shownOnly = false): Sprite[] {
  if (shownOnly && !node.visible) return []
  return node instanceof Sprite ? [node] : node.children.flatMap((c) => sprites(c as Container, shownOnly))
}

function planted(count: number): FarmState {
  const s = makeState()
  for (const [x, y] of soil.slice(0, count)) setCrop(s, x, y, { kind: 'dewbulb', days: 3, rarity: 'epic' })
  return s
}

const offMap = cameraAt(10 * MAP_W, 10 * MAP_H)

describe('chunks', () => {
  it('cover every tile once', () => {
    let tiles = 0
    for (let c = 0; c < CHUNK_COUNT; c++) {
      const b = chunkBounds(c)
      tiles += (b.x1 - b.x0) * (b.y1 - b.y0)
    }
    expect(tiles).toBe(MAP_W * MAP_H)
  })
  it('are in view when they touch the camera rectangle, grown by a margin', () => {
    const camera = cameraAt(CHUNK_TILES, 0, 64, 64)
    expect(chunkInView(0, camera)).toBe(false)
    expect(chunkInView(0, camera, CHUNK_KEEP_TILES)).toBe(true)
    expect(chunkInView(1, camera)).toBe(true)
  })
})

describe('field sprites (CL-AC-10)', () => {
  it('makes none for bare soil', () => {
    const field = createField(tables)
    // Overgrowth objects are field sprites too (clearing.md rule 3), so bare soil needs it off.
    field.update(makeState({ settings: { overgrowth: 'off' } }), cameraAt(0, 0))
    expect(sprites(field.plots)).toEqual([])
    expect(sprites(field.crops)).toEqual([])
  })
  it('makes them only for plots in use in chunks near the camera, and reuses them', () => {
    const field = createField(tables)
    const state = planted(soil.length)
    const made = new Set<Sprite>()
    const sweep = (): void => {
      for (let y = 0; y <= MAP_H; y += 4) {
        for (let x = 0; x <= MAP_W; x += 4) {
          const camera = cameraAt(x, y, 640, 360)
          field.update(state, camera)
          let near = 0
          for (const [tx, ty] of soil) {
            const c = Math.floor(ty / CHUNK_TILES) * Math.ceil(MAP_W / CHUNK_TILES) + Math.floor(tx / CHUNK_TILES)
            if (chunkInView(c, camera, CHUNK_KEEP_TILES)) near++
          }
          const alive = [...sprites(field.plots), ...sprites(field.crops)]
          expect(alive.length).toBeLessThanOrEqual(3 * near)
          for (const s of alive) made.add(s)
        }
      }
    }
    sweep()
    const first = made.size
    sweep()
    expect(made.size).toBe(first)
    field.update(state, offMap)
    expect(sprites(field.crops)).toEqual([])
  }, 30_000)
  it('hides a live chunk that is out of view', () => {
    const field = createField(tables)
    const state = planted(soil.length)
    const camera = cameraAt(0, 0, 640, 360)
    field.update(state, camera)
    const beside = cameraAt(CHUNK_TILES + 1, 0, 640, 360)
    field.update(state, beside)
    expect(sprites(field.plots).length).toBeGreaterThan(sprites(field.plots, true).length)
    for (const s of sprites(field.plots, true)) expect(s.x).toBeGreaterThan(CHUNK_TILES * 16)
  })
  it('keeps plots under crops, markers over crops and rows in order, and follows changes', () => {
    const field = createField(tables)
    const state = makeState({ settings: { overgrowth: 'off' } })
    const [x, y] = soil[0]
    setCrop(state, x, y + 1, { kind: 'dewbulb', days: 3, rarity: 'epic' })
    const camera = cameraAt(x, y)
    field.update(state, camera)
    setCrop(state, x, y, { kind: 'dewbulb', days: 3 })
    field.update(state, camera)
    const labels = sprites(field.crops).map((s) => [s.texture.label, s.y])
    for (const g of field.crops.children.flatMap((l) => l.children)) (g as Container).sortChildren()
    const sorted = sprites(field.crops).map((s) => [s.texture.label, s.y])
    expect(labels.length).toBe(3)
    expect(sorted).toEqual([
      ['crop.dewbulb.3', (y + 1) * 16],
      ['crop.dewbulb.3', (y + 2) * 16],
      ['rarity.epic', (y + 1) * 16 + 8],
    ])
    delete state.plots[String((y + 1) * MAP_W + x)]
    field.update(state, camera)
    expect(sprites(field.plots).length).toBe(1)
    expect(sprites(field.crops).length).toBe(1)
  })
})

describe('terrain (CL-AC-13)', () => {
  it('bakes a chunk only once it is in view, and once per season', () => {
    const render = vi.fn()
    const terrain = createTerrainLayer({ render }, tables)
    const count = countNodes(terrain.bakeRoot)
    const update = (season: Season, camera: Camera): void => terrain.update(makeState({ season }), camera, { world: season, tiles: [] })
    update('spring', offMap)
    expect(render).toHaveBeenCalledTimes(0)
    const corner = cameraAt(0, 0, 64, 64)
    update('spring', corner)
    update('spring', corner)
    expect(render).toHaveBeenCalledTimes(1)
    expect(sprites(terrain.container, true).length).toBe(1)
    update('summer', offMap)
    expect(render).toHaveBeenCalledTimes(1)
    update('summer', corner)
    expect(render).toHaveBeenCalledTimes(2)
    expect(terrain.textureCount()).toBe(1)
    expect(countNodes(terrain.bakeRoot)).toBe(count)
    terrain.destroy()
  })
  it('draws tall grass under overgrown tiles, and bakes again only the chunks a cleared one shows on', () => {
    const drawn: string[][] = []
    const render = vi.fn(() => void drawn.push(sprites(terrain.bakeRoot, true).map((s) => s.texture.label ?? '')))
    const terrain = createTerrainLayer({ render }, tables)
    const state = makeState({ settings: { overgrowth: 'off' } })
    const [x, y] = [2 * CHUNK_TILES, CHUNK_TILES + 4] // first column of a chunk: its grass hangs over the chunk to the left
    expect(tileAt(x, y)).toBe('soil')
    const tile = y * MAP_W + x
    state.objects[String(tile)] = { kind: 'weed', hp: 1 }
    const camera = cameraAt(CHUNK_TILES, CHUNK_TILES, 4 * 16 * 2 * CHUNK_TILES, 4 * 16 * CHUNK_TILES)
    const tall = (): number[] => drawn.map((d) => d.filter((l) => l.startsWith('ground.tall.')).length)
    terrain.update(state, camera, { world: 'w', tiles: [tile] })
    // Seed mounds stand on `off` farms too.
    const [left, right] = tall()
    expect(tall().length).toBe(2)
    terrain.update(state, camera, { world: 'w', tiles: [tile] })
    expect(render).toHaveBeenCalledTimes(2)
    state.objects[String(tile)] = null
    terrain.update(state, camera, { world: 'w', tiles: [tile] })
    expect(tall()).toEqual([left, right, left - 1, right - 1])
    state.objects[String(tile + 5)] = { kind: 'weed', hp: 1 }
    terrain.update(state, camera, { world: 'w', tiles: [tile + 5] })
    expect(tall().slice(4)).toEqual([right])
  })
  it('gives a chunk the rails a bake of the whole map would', () => {
    let posts = 0
    let rails = 0
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (tileAt(x, y) !== 'fence') continue
        posts++
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) if (tileAt(x + dx, y + dy) === 'fence') rails++
      }
    }
    const items = Array.from({ length: CHUNK_COUNT }, (_, c) => chunkBake(c, tables)).flat()
    const labels = items.map((i) => i.texture(0).label)
    expect(labels.filter((l) => l === 'fence.post').length).toBe(posts)
    expect(labels.filter((l) => l?.startsWith('fence.rail.')).length).toBe(rails)
  })
})

describe('water and trees (clearing.md rule 2.2)', () => {
  it('hides water out of view and leaves its frames alone', () => {
    const water = createWaterLayer(tables)
    water.update('spring', 0, false, offMap)
    expect(sprites(water.container, true)).toEqual([])
    water.update('summer', 400, false, cameraAt(0, 0, 4 * 16 * MAP_W, 4 * 16 * MAP_H))
    const shown = sprites(water.container, true)
    expect(shown.length).toBe(sprites(water.container).length)
    expect(shown[0].texture.label).toBe('water.summer.1')
  })
  it('hides trees out of view', () => {
    const actors = createActors(tables)
    const state = makeState()
    addPlayer(state, 'p')
    const trees = (): number => sprites(actors.sorted, true).filter((s) => s.texture.label?.startsWith('tree.')).length
    const draw = (camera: ReturnType<typeof cameraAt>): void => actors.update({ ...state, players: {} }, camera, 0, createEffects(), new Set())
    draw(offMap)
    expect(trees()).toBe(0)
    draw(cameraAt(0, -2, 4 * 16 * MAP_W, 4 * 16 * (MAP_H + 2)))
    const all = trees()
    draw(cameraAt(0, 0, 640, 360))
    expect(trees()).toBeGreaterThan(0)
    expect(trees()).toBeLessThan(all)
  })
})
