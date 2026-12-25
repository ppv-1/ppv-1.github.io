// Tillwick's PixiJS renderer (specs/farm/ui.md rule 5). It only reads the game state and draws it.
import { Container } from 'pixi.js'
import type { Application } from 'pixi.js'
import { clockOf } from '../engine/index.ts'
import type { FarmState, GameEvent, TileXY } from '../engine/index.ts'
import { createActors } from './actors.ts'
import { bootApplication } from './app.ts'
import { loadAtlas } from './atlas.ts'
import type { Camera } from './camera-type.ts'
import { createEffects, ingestEvents } from './effects.ts'
import { createChannels } from './channels.ts'
import { createField } from './field.ts'
import { LAYERS } from './layers.ts'
import { createEffectSprites, createHighlights, createNight, createWeather } from './overlay.ts'
import { createPingLayer } from './ping-layer.ts'
import { createStock } from './stock.ts'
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
  /** Where the local player aims; a refused action is marked there. */
  target: TileXY | null
  /** Drawn with highlight.reach: every tile one action would change (almanac.md rule 9.4). */
  reach: readonly TileXY[]
  /** Drawn with highlight.aura: the tiles the faced pack crop helps (almanac.md rule 17.11). */
  aura: readonly TileXY[]
  /** Drawn with highlight.far when not in `reach`. */
  hovered: TileXY | null
  /** Drawn with highlight.far: every tile of a refused placement, such as a pen's 9 (stock.md rule 15.2). */
  refused?: readonly TileXY[]
  /** Ids of the players who wear the pennant (almanac.md rule 7.4). */
  pennants: ReadonlySet<string>
  /** Real now. */
  nowMs: number
  /** Since the previous render call. */
  events: readonly GameEvent[]
}

export interface RenderCounts {
  displayObjects: number
  textures: number
  /** Chunks whose field sprites exist now. */
  liveChunks?: number
  /** Field sprites made so far, the free list included (CL-AC-10). */
  fieldSprites?: number
}

export interface FarmRenderer {
  readonly canvas: HTMLCanvasElement
  readonly backend: string
  readonly widthPx: number
  readonly heightPx: number
  resize(widthPx: number, heightPx: number): void
  setReducedMotion(reduced: boolean): void
  render(frame: RenderFrame): void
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
    const channels = createChannels(tables)
    const highlights = createHighlights(tables)
    const actors = createActors(tables)
    const stock = createStock(tables, actors.sorted)
    const pings = createPingLayer(tables)
    actors.labels.addChild(pings.container)
    const effectSprites = createEffectSprites(tables)
    const night = createNight()
    const weather = createWeather(tables)
    const fx = createEffects()
    // LAYERS order, bottom to top; labels live outside the world so their text is not scaled.
    const layerNodes: Record<(typeof LAYERS)[number], Container> = {
      terrain: terrain.container,
      water: water.container,
      plots: field.plots,
      crops: field.crops,
      sorted: actors.sorted,
      weather: weather.container,
      highlight: highlights.container,
      effects: effectSprites.container,
      night: night.sprite,
      labels: actors.labels,
    }
    // The overscan ground sits under terrain, outside the map; it is part of the terrain band, not a new layer.
    world.addChild(overscan.container)
    for (const name of LAYERS) if (name !== 'labels') world.addChild(layerNodes[name])
    // Channels share the plots band: no plot ever sits on a channel tile (almanac.md rule 5.2).
    field.plots.addChild(channels.container)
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
      },
      render(frame) {
        if (destroyed) return
        const { state, camera, nowMs } = frame
        world.scale.set(camera.zoom)
        world.position.set(-camera.offsetX, -camera.offsetY)
        overscan.update(state.season, camera)
        terrain.update(state.season, camera)
        water.update(state.season, nowMs, reduced, camera)
        field.update(state, camera, reduced)
        field.twinkle(nowMs, reduced)
        channels.update(state, camera)
        ingestEvents(fx, frame.events, { localPlayerId: frame.localPlayerId, target: frame.target, nowMs, seed: state.seed })
        field.shake(fx, nowMs, reduced)
        highlights.update(frame.reach, frame.aura, frame.hovered, frame.refused)
        stock.update(state, field.isLive, nowMs, reduced)
        actors.update(state, camera, nowMs, fx, frame.pennants, stock.props, reduced)
        pings.update(state, frame.events, camera, nowMs, reduced, actors.heads)
        effectSprites.update(fx, nowMs, reduced)
        weather.update(state, nowMs, reduced, camera)
        night.update(clockOf(state).dayMinute, reduced, camera)
        app.render()
      },
      debugCounts() {
        return {
          displayObjects: countNodes(app.stage) + countNodes(terrain.bakeRoot),
          textures: frameCount + terrain.textureCount(),
          ...field.counts(),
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
