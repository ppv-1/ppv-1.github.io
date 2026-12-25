// Layers 1 and 2 (ui.md rule 5.4): the terrain, baked per chunk, and the animated water (clearing.md rule 2).
import { Container, RenderTexture, Sprite } from 'pixi.js'
import type { Renderer, Texture } from 'pixi.js'
import { MAP_W, tileAt } from '../engine/index.ts'
import type { Season, Terrain } from '../engine/index.ts'
import { TOP_OVERSCAN_ROWS } from './camera-type.ts'
import type { Camera } from './camera-type.ts'
import { CHUNK_COUNT, CHUNK_TILES, CHUNKS_X, chunkBounds, chunkInView, inView } from './chunks.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { overscanTiles } from './overscan.ts'
import { shoreOverlays } from './shore.ts'
import type { ShoreDir } from './shore.ts'
import { FENCE_RAILS, GROUND_VARIANTS, TILE_PX, WATER_FRAMES } from './sprites.ts'
import { seasonIndex } from './textures.ts'
import type { Tables } from './textures.ts'

const CHUNK_PX = CHUNK_TILES * TILE_PX
/** The shimmer of water: one frame per 400 ms. */
export const WATER_FRAME_MS = 400

const RAIL_DELTA: Readonly<Record<(typeof FENCE_RAILS)[number], readonly [number, number]>> = {
  n: [0, -1],
  e: [1, 0],
  s: [0, 1],
  w: [-1, 0],
}

function terrainOf(x: number, y: number): Terrain | null {
  return tileAt(x, y)
}

export interface WaterLayer {
  readonly container: Container
  /** Texture swaps only, on the chunks in view; reduced motion holds frame 0. */
  update(season: Season, nowMs: number, reduced: boolean, camera: Camera): void
}

interface WaterChunk {
  chunk: number
  group: Container
  waters: Sprite[]
  overlays: { sprite: Sprite; dir: ShoreDir }[]
  season: Season | null
  frame: number
}

export function createWaterLayer(tables: Tables): WaterLayer {
  const container = new Container()
  const chunks: WaterChunk[] = []
  const isWater = (x: number, y: number): boolean => terrainOf(x, y) === 'water'
  for (let chunk = 0; chunk < CHUNK_COUNT; chunk++) {
    const { x0, y0, x1, y1 } = chunkBounds(chunk)
    const group = new Container()
    const waters: Sprite[] = []
    const overlays: WaterChunk['overlays'] = []
    const tiles: [number, number][] = []
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (isWater(x, y)) tiles.push([x, y])
    if (tiles.length === 0) continue
    for (const [x, y] of tiles) {
      const s = makeSprite(group, tables.water[0][0])
      s.position.set(tileFootX(x), tileFootY(y))
      waters.push(s)
    }
    // Shore pieces sit on water tiles, so they are drawn above the water sprites.
    for (const [x, y] of tiles) {
      for (const dir of shoreOverlays(x, y, isWater)) {
        const s = makeSprite(group, tables.shore.spring[dir])
        s.position.set(tileFootX(x), tileFootY(y))
        overlays.push({ sprite: s, dir })
      }
    }
    container.addChild(group)
    chunks.push({ chunk, group, waters, overlays, season: null, frame: -1 })
  }
  return {
    container,
    update(season, nowMs, reduced, camera) {
      const frame = reduced ? 0 : Math.floor(nowMs / WATER_FRAME_MS) % WATER_FRAMES
      for (const c of chunks) {
        c.group.visible = chunkInView(c.chunk, camera)
        if (!c.group.visible) continue
        if (season !== c.season) {
          for (const o of c.overlays) setTexture(o.sprite, tables.shore[season][o.dir])
          c.frame = -1
          c.season = season
        }
        if (frame !== c.frame) {
          const tex = tables.water[seasonIndex(season)][frame]
          for (const w of c.waters) setTexture(w, tex)
          c.frame = frame
        }
      }
    },
  }
}

export interface OverscanGround {
  /** Ground under the decorative tree rows above row 0; drawn below the terrain layer. */
  readonly container: Container
  update(season: Season, camera: Camera): void
}

/** Plain sprites (MAP_W per row) rather than baked, so the chunk textures cover only the map. Grouped by chunk column. */
export function createOverscanGround(tables: Tables): OverscanGround {
  const container = new Container()
  const columns = Array.from({ length: CHUNKS_X }, () => container.addChild(new Container()))
  const grounds: { sprite: Sprite; variant: number }[] = []
  for (const t of overscanTiles()) {
    const s = makeSprite(columns[Math.floor(t.x / CHUNK_TILES)], tables.ground[0][0])
    s.position.set(tileFootX(t.x), tileFootY(t.y))
    // Same variant as the row-0 tile below it, so the strip continues the map's pattern.
    grounds.push({ sprite: s, variant: t.x % GROUND_VARIANTS })
  }
  let cached: Season | null = null
  return {
    container,
    update(season, camera) {
      columns.forEach((c, i) => {
        c.visible = inView(camera, i * CHUNK_PX, -TOP_OVERSCAN_ROWS * TILE_PX, (i + 1) * CHUNK_PX, 0)
      })
      if (season === cached) return
      const si = seasonIndex(season)
      for (const g of grounds) setTexture(g.sprite, tables.ground[si][g.variant])
      cached = season
    },
  }
}

export interface TerrainLayer {
  /** One sprite per chunk, showing its baked texture. */
  readonly container: Container
  /** Shows the chunks in view; bakes one only if it is in view and not yet baked for this season. */
  update(season: Season, camera: Camera): void
  /** Display objects of the detached bake pool, for `debugCounts`. */
  readonly bakeRoot: Container
  /** Chunk textures made so far, for `debugCounts`. */
  textureCount(): number
  destroy(): void
}

interface BakeItem {
  x: number
  y: number
  texture: (season: number) => Texture
}

/** What to draw for one chunk, bottom to top, in map tiles. */
export function chunkBake(chunk: number, tables: Tables): BakeItem[] {
  const { x0, y0, x1, y1 } = chunkBounds(chunk)
  const items: BakeItem[] = []
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const t = terrainOf(x, y)
      if (t === null || t === 'water') continue
      const variant = (y * MAP_W + x) % GROUND_VARIANTS
      items.push({ x, y, texture: t === 'path' ? () => tables.path : (si) => tables.ground[si][variant] })
    }
  }
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (terrainOf(x, y) !== 'fence') continue
      items.push({ x, y, texture: () => tables.fencePost })
      for (const dir of FENCE_RAILS) {
        // The real neighbour on the map, also across a chunk edge, so no seam shows.
        const [dx, dy] = RAIL_DELTA[dir]
        if (terrainOf(x + dx, y + dy) === 'fence') items.push({ x, y, texture: () => tables.fenceRail[dir] })
      }
    }
  }
  return items
}

export function createTerrainLayer(renderer: Pick<Renderer, 'render'>, tables: Tables): TerrainLayer {
  const bakes = Array.from({ length: CHUNK_COUNT }, (_, c) => chunkBake(c, tables))
  // One pool, kept off the stage and large enough for the fullest chunk, serves every bake.
  const bakeRoot = new Container()
  const pool = Array.from({ length: Math.max(...bakes.map((b) => b.length)) }, () => makeSprite(bakeRoot, tables.path))
  const container = new Container()
  const sprites = Array.from({ length: CHUNK_COUNT }, (_, c) => {
    const s = container.addChild(new Sprite())
    const { x0, y0 } = chunkBounds(c)
    s.position.set(x0 * TILE_PX, y0 * TILE_PX)
    s.visible = false
    return s
  })
  const textures: (RenderTexture | null)[] = Array.from({ length: CHUNK_COUNT }, () => null)
  const baked: (Season | null)[] = Array.from({ length: CHUNK_COUNT }, () => null)

  function bake(c: number, season: Season): void {
    const si = seasonIndex(season)
    const { x0, y0 } = chunkBounds(c)
    pool.forEach((s, k) => {
      const item = bakes[c][k]
      s.visible = item !== undefined
      if (!item) return
      setTexture(s, item.texture(si))
      s.position.set(tileFootX(item.x - x0), tileFootY(item.y - y0))
    })
    const texture = (textures[c] ??= RenderTexture.create({
      width: CHUNK_PX,
      height: CHUNK_PX,
      resolution: 1,
      scaleMode: 'nearest',
      antialias: false,
    }))
    renderer.render({ container: bakeRoot, target: texture, clear: true, clearColor: [0, 0, 0, 0] })
    sprites[c].texture = texture
    baked[c] = season
  }

  return {
    container,
    bakeRoot,
    update(season, camera) {
      for (let c = 0; c < CHUNK_COUNT; c++) {
        sprites[c].visible = chunkInView(c, camera)
        if (sprites[c].visible && baked[c] !== season) bake(c, season)
      }
    },
    textureCount: () => textures.filter((t) => t !== null).length,
    destroy() {
      for (const t of textures) t?.destroy(true)
      textures.fill(null)
    },
  }
}
