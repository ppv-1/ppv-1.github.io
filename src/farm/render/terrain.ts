// Layers 1 and 2 (ui.md rule 5.4): the baked terrain texture and the animated water.
import { Container, RenderTexture, Sprite } from 'pixi.js'
import type { Renderer } from 'pixi.js'
import { MAP_H, MAP_W, tileAt } from '../engine/index.ts'
import type { Season, Terrain } from '../engine/index.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { overscanTiles } from './overscan.ts'
import { shoreOverlays } from './shore.ts'
import type { ShoreDir } from './shore.ts'
import { FENCE_RAILS, GROUND_VARIANTS, TILE_PX, WATER_FRAMES } from './sprites.ts'
import { seasonIndex } from './textures.ts'
import type { Tables } from './textures.ts'

export const TERRAIN_W = MAP_W * TILE_PX
export const TERRAIN_H = MAP_H * TILE_PX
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
  /** Texture swaps only; reduced motion holds frame 0. */
  update(season: Season, nowMs: number, reduced: boolean): void
  forget(): void
}

export function createWaterLayer(tables: Tables): WaterLayer {
  const container = new Container()
  const waters: Sprite[] = []
  const overlays: { sprite: Sprite; dir: ShoreDir }[] = []
  const isWater = (x: number, y: number): boolean => terrainOf(x, y) === 'water'
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!isWater(x, y)) continue
      const s = makeSprite(container, tables.water[0][0])
      s.position.set(tileFootX(x), tileFootY(y))
      waters.push(s)
    }
  }
  // Shore pieces sit on water tiles, so they are drawn above the water sprites.
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!isWater(x, y)) continue
      for (const dir of shoreOverlays(x, y, isWater)) {
        const s = makeSprite(container, tables.shore.spring[dir])
        s.position.set(tileFootX(x), tileFootY(y))
        overlays.push({ sprite: s, dir })
      }
    }
  }
  let lastSeason: Season | null = null
  let lastFrame = -1
  return {
    container,
    update(season, nowMs, reduced) {
      const frame = reduced ? 0 : Math.floor(nowMs / WATER_FRAME_MS) % WATER_FRAMES
      if (season !== lastSeason) {
        for (const o of overlays) setTexture(o.sprite, tables.shore[season][o.dir])
        lastFrame = -1
        lastSeason = season
      }
      if (frame !== lastFrame) {
        const tex = tables.water[seasonIndex(season)][frame]
        for (const w of waters) setTexture(w, tex)
        lastFrame = frame
      }
    },
    forget() {
      lastSeason = null
      lastFrame = -1
    },
  }
}

export interface OverscanGround {
  /** Ground under the decorative tree rows above row 0; drawn below the terrain layer. */
  readonly container: Container
  update(season: Season): void
  forget(): void
}

/** Plain sprites (80 of them) rather than a bigger bake, so the terrain texture stays the map's 640 x 448. */
export function createOverscanGround(tables: Tables): OverscanGround {
  const container = new Container()
  const grounds: { sprite: Sprite; variant: number }[] = []
  for (const t of overscanTiles()) {
    const s = makeSprite(container, tables.ground[0][0])
    s.position.set(tileFootX(t.x), tileFootY(t.y))
    // Same variant as the row-0 tile below it, so the strip continues the map's pattern.
    grounds.push({ sprite: s, variant: t.x % GROUND_VARIANTS })
  }
  let cached: Season | null = null
  return {
    container,
    update(season) {
      if (season === cached) return
      const si = seasonIndex(season)
      for (const g of grounds) setTexture(g.sprite, tables.ground[si][g.variant])
      cached = season
    },
    forget() {
      cached = null
    },
  }
}

export interface TerrainLayer {
  /** One sprite showing the baked texture. */
  readonly sprite: Sprite
  /** Bakes again only when the season differs from the cached one. */
  update(season: Season): void
  forget(): void
  /** Display objects of the detached bake pool, for `debugCounts`. */
  readonly bakeRoot: Container
  hasTexture(): boolean
  destroy(): void
}

export function createTerrainLayer(renderer: Renderer, tables: Tables): TerrainLayer {
  // The bake pool is built once from the map and kept off the stage; only its textures change per season.
  const bakeRoot = new Container()
  const grounds: { sprite: Sprite; variant: number }[] = []
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const t = terrainOf(x, y)
      if (t === null || t === 'water') continue
      if (t === 'path') {
        const p = makeSprite(bakeRoot, tables.path)
        p.position.set(tileFootX(x), tileFootY(y))
        continue
      }
      const g = makeSprite(bakeRoot, tables.ground[0][0])
      g.position.set(tileFootX(x), tileFootY(y))
      grounds.push({ sprite: g, variant: (y * MAP_W + x) % GROUND_VARIANTS })
    }
  }
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (terrainOf(x, y) !== 'fence') continue
      const post = makeSprite(bakeRoot, tables.fencePost)
      post.position.set(tileFootX(x), tileFootY(y))
      for (const dir of FENCE_RAILS) {
        const [dx, dy] = RAIL_DELTA[dir]
        if (terrainOf(x + dx, y + dy) !== 'fence') continue
        const r = makeSprite(bakeRoot, tables.fenceRail[dir])
        r.position.set(tileFootX(x), tileFootY(y))
      }
    }
  }
  const sprite = new Sprite()
  let texture: RenderTexture | null = null
  let cachedSeason: Season | null = null
  return {
    sprite,
    bakeRoot,
    update(season) {
      if (season === cachedSeason && texture) return
      const si = seasonIndex(season)
      for (const g of grounds) setTexture(g.sprite, tables.ground[si][g.variant])
      const next = RenderTexture.create({
        width: TERRAIN_W,
        height: TERRAIN_H,
        resolution: 1,
        scaleMode: 'nearest',
        antialias: false,
      })
      renderer.render({ container: bakeRoot, target: next, clear: true, clearColor: [0, 0, 0, 0] })
      sprite.texture = next
      texture?.destroy(true)
      texture = next
      cachedSeason = season
    },
    forget() {
      cachedSeason = null
    },
    hasTexture: () => texture !== null,
    destroy() {
      texture?.destroy(true)
      texture = null
    },
  }
}
