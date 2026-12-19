// Tillwick's PixiJS renderer (specs/farm/ui.md rule 5). It only reads the game state and draws it.
import { Container } from 'pixi.js'
import type { Application } from 'pixi.js'
import { clockOf } from '../engine/index.ts'
import type { FarmState, GameEvent, TileXY } from '../engine/index.ts'
import { createActors } from './actors.ts'
import { bootApplication } from './app.ts'
import { loadAtlas } from './atlas.ts'
import type { Camera } from './camera-type.ts'
import { createEffects, ingestEvents, resetEffects } from './effects.ts'
import { createField } from './field.ts'
import { LAYERS } from './layers.ts'
import { createEffectSprites, createHighlights, createNight } from './overlay.ts'
import { countNodes } from './pool.ts'
import { createOverscanGround, createTerrainLayer, createWaterLayer } from './terrain.ts'
import { buildTables } from './textures.ts'

export type { Camera } from './camera-type.ts'
export { TOP_OVERSCAN_ROWS } from './camera-type.ts'
export { LAYERS } from './layers.ts'
export { REQUIRED_SPRITES, missingSprites } from './sprites.ts'
export { nightLevel } from './night.ts'
export { compareSorted } from './sort.ts'
export type { SortKey } from './sort.ts'

export interface FarmRendererOptions {
  host: HTMLElement
  widthPx: number
  heightPx: number
  reducedMotion: boolean
}

export interface RenderFrame {
  state: Readonly<FarmState>
  camera: Camera
  localPlayerId: string
  /** Drawn with highlight.reach. */
  target: TileXY | null
  /** Drawn with highlight.far when not equal to target. */
  hovered: TileXY | null
  /** Real now. */
  nowMs: number
  /** Since the previous render call. */
  events: readonly GameEvent[]
}

export interface RenderCounts {
  displayObjects: number
  textures: number
}

export interface FarmRenderer {
  readonly canvas: HTMLCanvasElement
  readonly backend: string
  readonly widthPx: number
  readonly heightPx: number
  resize(widthPx: number, heightPx: number): void
  setReducedMotion(reduced: boolean): void
  render(frame: RenderFrame): void
  reset(): void
  debugCounts(): RenderCounts
  destroy(): void
}

function backendName(app: Application): string {
  // 'webgl' for the WebGL renderer, 'webgpu' or 'canvas' otherwise.
  return app.renderer.name
}

export async function createFarmRenderer(options: FarmRendererOptions): Promise<FarmRenderer> {
  const app = await bootApplication(options.host, options.widthPx, options.heightPx)
  let terrainDestroy: (() => void) | null = null
  try {
    const book = await loadAtlas()
    const tables = buildTables(book)
    const frameCount = Object.keys(book).length

    const world = new Container()
    const terrain = createTerrainLayer(app.renderer, tables)
    terrainDestroy = () => terrain.destroy()
    const overscan = createOverscanGround(tables)
    const water = createWaterLayer(tables)
    const field = createField(tables)
    const highlights = createHighlights(tables)
    const actors = createActors(tables)
    const effectSprites = createEffectSprites(tables)
    const night = createNight()
    const fx = createEffects()
    // LAYERS order, bottom to top; labels live outside the world so their text is not scaled.
    const layerNodes: Record<(typeof LAYERS)[number], Container> = {
      terrain: terrain.sprite,
      water: water.container,
      plots: field.plots,
      crops: field.crops,
      highlight: highlights.container,
      sorted: actors.sorted,
      effects: effectSprites.container,
      night: night.sprite,
      labels: actors.labels,
    }
    // The overscan ground sits under terrain, outside the map; it is part of the terrain band, not a new layer.
    world.addChild(overscan.container)
    for (const name of LAYERS) if (name !== 'labels') world.addChild(layerNodes[name])
    app.stage.addChild(world)
    app.stage.addChild(actors.labels)

    let reduced = options.reducedMotion
    let widthPx = options.widthPx
    let heightPx = options.heightPx
    let destroyed = false

    return {
      canvas: app.canvas,
      backend: backendName(app),
      get widthPx() {
        return widthPx
      },
      get heightPx() {
        return heightPx
      },
      resize(w, h) {
        if (destroyed) return
        widthPx = w
        heightPx = h
        app.renderer.resize(w, h, 1)
      },
      setReducedMotion(r) {
        reduced = r
        water.forget()
      },
      render(frame) {
        if (destroyed) return
        const { state, camera, nowMs } = frame
        world.scale.set(camera.zoom)
        world.position.set(-camera.offsetX, -camera.offsetY)
        overscan.update(state.season)
        terrain.update(state.season)
        water.update(state.season, nowMs, reduced)
        field.update(state)
        ingestEvents(fx, frame.events, { localPlayerId: frame.localPlayerId, target: frame.target, nowMs })
        highlights.update(frame.target, frame.hovered)
        actors.update(state, camera, nowMs, fx, reduced)
        effectSprites.update(fx, nowMs, reduced)
        night.update(clockOf(state).dayMinute, reduced, camera)
        app.render()
      },
      reset() {
        if (destroyed) return
        resetEffects(fx)
        field.forget()
        water.forget()
        terrain.forget()
        overscan.forget()
        actors.forget()
      },
      debugCounts() {
        return {
          displayObjects: countNodes(app.stage) + countNodes(terrain.bakeRoot),
          textures: frameCount + (terrain.hasTexture() ? 1 : 0),
        }
      },
      destroy() {
        if (destroyed) return
        destroyed = true
        // The atlas textures stay in Assets for the next mount.
        app.destroy({ removeView: true }, { children: true })
        terrain.bakeRoot.destroy({ children: true })
        terrainDestroy?.()
      },
    }
  } catch (e) {
    try {
      terrainDestroy?.()
      app.destroy({ removeView: true }, { children: true })
    } catch {
      // already torn down
    }
    throw e
  }
}
