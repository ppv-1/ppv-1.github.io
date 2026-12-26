import { Application, Container, Graphics } from 'pixi.js'
import type { Sprite, Texture } from 'pixi.js'
import { loadSlotTextures } from './assets.ts'
import {
  BOARD_COLS,
  DRAWN_ROWS,
  METER_MAX_ROWS,
  NEXT_COUNT,
  PARTS,
  TOP_OUT_MARKER_CELLS,
  boardCellPx,
  canvasSize,
} from './layout.ts'
import { GHOST_ALPHA } from './layout.ts'
import { createMiniScene, drawMiniPanel, layoutMini } from './mini.ts'
import type { MiniScene } from './mini.ts'
import { SLOT_CROSS, SLOT_FLASH, SLOT_GARBAGE, SLOT_SIZE } from './slices.ts'
import { FLASH_POOL } from './effects.ts'
import { makeSpriteIn } from './sprites.ts'

// Playfield boot (ui.md rules 7.2 and 8.2): the Application, strip textures, sprite pools and panels.
// Every display object is created here, once; later frames only touch them.

export const BACKGROUND = '#0d1017'

const WELL_COLOR = 0x161b26
const BUFFER_COLOR = 0x0a0d13
const BOX_COLOR = 0x121722
const LINE_COLOR = 0x2a3142
const MINO_PIECE_SPRITES = 4

export interface BootOptions {
  host: HTMLElement
  cellPx: number
  versus: boolean
}

export interface Scene {
  readonly app: Application
  readonly textures: readonly Texture[]
  readonly versus: boolean
  cellPx: number
  /** Bumped by every layout; caches compare it to know their sprites were moved. */
  layoutVersion: number
  readonly panels: Graphics
  /** Shaken as one: board, ghost, active, flash and the top-out crosses. */
  readonly boardLayer: Container
  /** Index y * 10 + x for rows y 0..21. */
  readonly board: Sprite[]
  readonly ghost: Sprite[]
  readonly active: Sprite[]
  /** FLASH_POOL records of 10 sprites, index record * 10 + x. */
  readonly flash: Sprite[]
  readonly cross: Sprite[]
  readonly meter: Sprite[]
  readonly hold: Sprite[]
  /** Index slot * 4 + k. */
  readonly next: Sprite[]
  readonly mini: MiniScene | null
}

function makeSprites(parent: Container, texture: Texture, count: number): Sprite[] {
  const out: Sprite[] = []
  for (let i = 0; i < count; i++) out.push(makeSpriteIn(parent, texture))
  return out
}

function setCanvasCss(canvas: HTMLCanvasElement, w: number, h: number): void {
  const dpr = window.devicePixelRatio || 1
  canvas.style.width = `${w / dpr}px`
  canvas.style.height = `${h / dpr}px`
  canvas.style.display = 'block'
}

export function drawPanels(g: Graphics, cellPx: number, versus: boolean): void {
  const c = cellPx
  g.clear()
  const box = (p: { x: number; r: number; w: number; h: number }, color: number): void => {
    g.rect(p.x * c, p.r * c, p.w * c, p.h * c).fill(color)
  }
  box(PARTS.hold, BOX_COLOR)
  box(PARTS.meter, BOX_COLOR)
  box(PARTS.board, WELL_COLOR)
  box(PARTS.buffer, BUFFER_COLOR)
  g.rect(PARTS.buffer.x * c, PARTS.board.r * c - 1, PARTS.buffer.w * c, 1).fill(LINE_COLOR)
  g.rect(PARTS.next.x * c, PARTS.next.r * c, PARTS.next.w * c, NEXT_COUNT * PARTS.next.h * c).fill(BOX_COLOR)
  if (versus) drawMiniPanel(g, c, BOX_COLOR)
}

function setScale(sprites: readonly Sprite[], px: number): void {
  const k = px / SLOT_SIZE
  for (let i = 0; i < sprites.length; i++) sprites[i].scale.set(k)
}

/** Position the static sprites, scale everything, redraw panels. Dynamic sprites are repositioned by the layers. */
export function layoutScene(scene: Scene, cellPx: number): void {
  scene.cellPx = cellPx
  scene.layoutVersion++
  drawPanels(scene.panels, cellPx, scene.versus)
  for (let y = 0; y < DRAWN_ROWS; y++) {
    for (let x = 0; x < BOARD_COLS; x++) {
      const p = boardCellPx(x, y, cellPx)
      scene.board[y * BOARD_COLS + x].position.set(p.x, p.y)
    }
  }
  for (let i = 0; i < METER_MAX_ROWS; i++) {
    scene.meter[i].position.set(PARTS.meter.x * cellPx, (DRAWN_ROWS - 1 - i) * cellPx)
  }
  for (let i = 0; i < TOP_OUT_MARKER_CELLS.length; i++) {
    const m = TOP_OUT_MARKER_CELLS[i]
    const p = boardCellPx(m.x, m.y, cellPx)
    scene.cross[i].position.set(p.x, p.y)
  }
  for (const group of [scene.board, scene.ghost, scene.active, scene.flash, scene.cross, scene.meter, scene.hold, scene.next]) {
    setScale(group, cellPx)
  }
  if (scene.mini) layoutMini(scene.mini, cellPx)
  // Rounded integer layout; the screenshot and CSS size follow the bitmap size.
  const size = canvasSize(cellPx, scene.versus)
  scene.app.renderer.resize(size.w, size.h, 1)
  setCanvasCss(scene.app.canvas, size.w, size.h)
}

function buildScene(app: Application, textures: readonly Texture[], options: BootOptions): Scene {
  const stage = app.stage
  stage.eventMode = 'none'
  stage.interactiveChildren = false

  const panels = new Graphics()
  stage.addChild(panels)

  const boardLayer = new Container()
  stage.addChild(boardLayer)
  const board = makeSprites(boardLayer, textures[0], DRAWN_ROWS * BOARD_COLS)
  const ghost = makeSprites(boardLayer, textures[0], MINO_PIECE_SPRITES)
  for (const s of ghost) s.alpha = GHOST_ALPHA
  const active = makeSprites(boardLayer, textures[0], MINO_PIECE_SPRITES)
  const flash = makeSprites(boardLayer, textures[SLOT_FLASH], FLASH_POOL * BOARD_COLS)
  const cross = makeSprites(boardLayer, textures[SLOT_CROSS], TOP_OUT_MARKER_CELLS.length)

  const meter = makeSprites(stage, textures[SLOT_GARBAGE], METER_MAX_ROWS)
  const hold = makeSprites(stage, textures[0], MINO_PIECE_SPRITES)
  const next = makeSprites(stage, textures[0], NEXT_COUNT * MINO_PIECE_SPRITES)
  const mini = options.versus ? createMiniScene(stage, textures) : null

  return {
    app,
    textures,
    versus: options.versus,
    cellPx: options.cellPx,
    layoutVersion: 0,
    panels,
    boardLayer,
    board,
    ghost,
    active,
    flash,
    cross,
    meter,
    hold,
    next,
    mini,
  }
}

/** Boot Pixi and build the scene. If anything fails the partial app is destroyed and the error is thrown. */
export async function bootScene(options: BootOptions): Promise<Scene> {
  const size = canvasSize(options.cellPx, options.versus)
  const app = new Application()
  try {
    await app.init({
      preference: 'webgl',
      width: size.w,
      height: size.h,
      resolution: 1,
      autoDensity: false,
      antialias: false,
      roundPixels: true,
      autoStart: false,
      sharedTicker: false,
      background: BACKGROUND,
    })
  } catch (error) {
    // A failed init can leave nothing destroyable; ignore errors from the cleanup itself.
    try {
      app.destroy({ removeView: true }, { children: true })
    } catch {
      /* nothing was created */
    }
    throw error
  }
  let textures: Texture[] = []
  try {
    textures = await loadSlotTextures()
    const scene = buildScene(app, textures, options)
    layoutScene(scene, options.cellPx)
    options.host.appendChild(app.canvas)
    return scene
  } catch (error) {
    destroyApp(app, textures)
    throw error
  }
}

function destroyApp(app: Application, textures: readonly Texture[]): void {
  // releaseGlobalResources: a second Application in the same tab (StrictMode remount) must not reuse our pools.
  app.destroy({ removeView: true, releaseGlobalResources: true }, { children: true, context: true })
  // Sub-textures are ours; their source is the shared strip owned by Assets, so keep it.
  for (const t of textures) t.destroy(false)
}

export function destroyScene(scene: Scene): void {
  destroyApp(scene.app, scene.textures)
}

function countChildren(c: Container): number {
  let n = 0
  for (let i = 0; i < c.children.length; i++) n += 1 + countChildren(c.children[i])
  return n
}

/** Display objects under the stage and textures held by the playfield (slot textures plus the strip). */
export function countScene(scene: Scene): { displayObjects: number; textures: number } {
  return { displayObjects: countChildren(scene.app.stage), textures: scene.textures.length + 1 }
}
