import type { GameEvent, GameState } from '../engine/index.ts'
import { createEffects } from './effects.ts'
import { createFxCache, invalidateFx, updateFx } from './fx-layer.ts'
import { createLayerCache, invalidateLayers, updateLayers } from './layers.ts'
import { CELL_PX_MAX, CELL_PX_MIN, canvasSize } from './layout.ts'
import { invalidateMini, updateMini } from './mini.ts'
import { bootScene, countScene, destroyScene, layoutScene } from './playfield.ts'

// Public renderer API (specs/tet/ui.md rule 8). Everything the UI may import from src/tet/render comes from here.

export interface PlayfieldOptions {
  /** Element the canvas is appended to. */ host: HTMLElement
  /** Integer backing pixels per board cell, 12..64. */ cellPx: number
  /** True to reserve and draw the opponent mini view (28 columns instead of 22). */ versus: boolean
  /** True to disable shake and soften the flash. */ reducedMotion: boolean
}

export interface FrameInput {
  /** Local state, or null to draw an empty well. */ own: Readonly<GameState> | null
  /** Opponent state for the mini view, or null. Ignored when `versus` is false. */ opponent: Readonly<GameState> | null
  /** Events of the local game since the last render call; may be an empty shared array. */ events: readonly GameEvent[]
  /** `performance.now()` at the frame, ms. */ nowMs: number
}

export interface Playfield {
  readonly canvas: HTMLCanvasElement
  /** Renderer back end name, 'webgl' expected. */ readonly backend: string
  /** Canvas bitmap size in backing pixels. */ readonly widthPx: number
  readonly heightPx: number
  /** Change the cell size; rebuilds panels, keeps sprites. */ resize(cellPx: number): void
  setReducedMotion(reduced: boolean): void
  /** Draw one frame. Call once per animation frame. */ render(frame: FrameInput): void
  /** Forget effects and diff caches (new game). */ reset(): void
  /** Counts of display objects and textures, for the performance check. */ debugCounts(): { displayObjects: number; textures: number }
  /** Idempotent. Safe while init is still pending in the caller. */ destroy(): void
}

export { LAYOUT, PARTS, GHOST_ALPHA, HOLD_USED_ALPHA, fitCell, miniPx, previewOffset, meterRows } from './layout.ts'
export { slotRect, slotForCell } from './slices.ts'
export { encodeBoard } from './diff.ts'
export { createEffects, flashAlpha, shakeOffset } from './effects.ts'

function checkCell(cellPx: number): void {
  if (!Number.isInteger(cellPx) || cellPx < CELL_PX_MIN || cellPx > CELL_PX_MAX) {
    throw new RangeError(`cellPx must be an integer in ${CELL_PX_MIN}..${CELL_PX_MAX}, got ${cellPx}`)
  }
}

export async function createPlayfield(options: PlayfieldOptions): Promise<Playfield> {
  checkCell(options.cellPx)
  const scene = await bootScene({ host: options.host, cellPx: options.cellPx, versus: options.versus })
  const effects = createEffects()
  effects.setReducedMotion(options.reducedMotion)
  const layers = createLayerCache()
  const fx = createFxCache()
  let destroyed = false
  let size = canvasSize(scene.cellPx, scene.versus)

  const playfield: Playfield = {
    canvas: scene.app.canvas,
    backend: scene.app.renderer.name,
    get widthPx() {
      return size.w
    },
    get heightPx() {
      return size.h
    },
    resize(cellPx) {
      if (destroyed) return
      checkCell(cellPx)
      if (cellPx === scene.cellPx) return
      layoutScene(scene, cellPx)
      size = canvasSize(cellPx, scene.versus)
    },
    setReducedMotion(reduced) {
      effects.setReducedMotion(reduced)
    },
    render(frame) {
      if (destroyed) return
      effects.handle(frame.events, frame.nowMs, scene.cellPx)
      updateLayers(scene, layers, frame.own)
      updateFx(scene, effects, fx, frame.nowMs)
      if (scene.mini !== null) updateMini(scene.mini, frame.opponent)
      scene.app.render()
    },
    reset() {
      if (destroyed) return
      effects.reset()
      invalidateLayers(layers)
      invalidateFx(fx)
      if (scene.mini !== null) invalidateMini(scene.mini)
    },
    debugCounts() {
      return countScene(scene)
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      destroyScene(scene)
    },
  }
  return playfield
}
