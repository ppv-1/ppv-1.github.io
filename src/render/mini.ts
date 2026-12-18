import { Container } from 'pixi.js'
import type { Graphics, Sprite, Texture } from 'pixi.js'
import { getPieceCells } from '../engine/index.ts'
import type { GameState } from '../engine/index.ts'
import { encodeBoard, forgetEncoded, BOARD_CODES } from './diff.ts'
import { BOARD_COLS, PARTS, TOP_OUT_MARKER_CELLS, VISIBLE_ROWS, miniCellPx, miniPx } from './layout.ts'
import { SLOT_CROSS, SLOT_SIZE, slotForCell } from './slices.ts'
import { makeSpriteIn } from './sprites.ts'

// Opponent mini view (ui.md rule 5.7): board rows y 0..19, the active piece and the topped-out style.
// No ghost, hold, queue, meter, flash or shake.

const MINI_CELLS = BOARD_COLS * VISIBLE_ROWS
const PIECE_CELLS = 4
const UNSET = -1

export interface MiniScene {
  readonly layer: Container
  readonly textures: readonly Texture[]
  /** Index y * 10 + x for y 0..19. */
  readonly board: Sprite[]
  readonly active: Sprite[]
  readonly cross: Sprite[]
  readonly codes: Uint8Array
  readonly shown: Uint8Array
  cellPx: number
  version: number
  /** Layout version the cache was built for; -1 forces a full redraw. */
  seen: number
  empty: boolean
  toppedOut: boolean
  activeOn: boolean
  slot: number
  rotation: number
  x: number
  y: number
}

export function createMiniScene(stage: Container, textures: readonly Texture[]): MiniScene {
  const layer = new Container()
  stage.addChild(layer)
  const board: Sprite[] = []
  for (let i = 0; i < MINI_CELLS; i++) board.push(makeSpriteIn(layer, textures[0]))
  const active: Sprite[] = []
  for (let i = 0; i < PIECE_CELLS; i++) active.push(makeSpriteIn(layer, textures[0]))
  const cross: Sprite[] = []
  for (let i = 0; i < TOP_OUT_MARKER_CELLS.length; i++) cross.push(makeSpriteIn(layer, textures[SLOT_CROSS]))
  return {
    layer,
    textures,
    board,
    active,
    cross,
    codes: new Uint8Array(BOARD_CODES),
    shown: new Uint8Array(MINI_CELLS),
    cellPx: 0,
    version: 0,
    seen: UNSET,
    empty: false,
    toppedOut: false,
    activeOn: false,
    slot: UNSET,
    rotation: UNSET,
    x: UNSET,
    y: UNSET,
  }
}

/** The mini well, drawn with the other panels. */
export function drawMiniPanel(g: Graphics, cellPx: number, color: number): void {
  const m = miniPx(cellPx)
  g.rect(PARTS.mini.x * cellPx, PARTS.mini.r * cellPx, BOARD_COLS * m, VISIBLE_ROWS * m).fill(color)
}

export function layoutMini(mini: MiniScene, cellPx: number): void {
  mini.cellPx = cellPx
  mini.version++
  const m = miniPx(cellPx)
  const k = m / SLOT_SIZE
  for (let y = 0; y < VISIBLE_ROWS; y++) {
    for (let x = 0; x < BOARD_COLS; x++) {
      const s = mini.board[y * BOARD_COLS + x]
      const p = miniCellPx(x, y, cellPx)
      s.position.set(p.x, p.y)
      s.scale.set(k)
    }
  }
  for (const s of mini.active) s.scale.set(k)
  for (let i = 0; i < mini.cross.length; i++) {
    const c = TOP_OUT_MARKER_CELLS[i]
    const p = miniCellPx(c.x, c.y, cellPx)
    mini.cross[i].position.set(p.x, p.y)
    mini.cross[i].scale.set(k)
  }
}

/** Forget every cache so the next update redraws all sprites. */
export function invalidateMini(mini: MiniScene): void {
  mini.seen = UNSET
}

function hideAll(mini: MiniScene): void {
  for (let i = 0; i < mini.board.length; i++) mini.board[i].visible = false
  for (let i = 0; i < mini.active.length; i++) mini.active[i].visible = false
  for (let i = 0; i < mini.cross.length; i++) mini.cross[i].visible = false
  mini.shown.fill(0)
  forgetEncoded(mini.codes)
  mini.toppedOut = false
  mini.activeOn = false
  mini.slot = UNSET
  mini.rotation = UNSET
  mini.x = UNSET
  mini.y = UNSET
}

export function updateMini(mini: MiniScene, state: Readonly<GameState> | null): void {
  if (mini.seen !== mini.version) {
    hideAll(mini)
    mini.seen = mini.version
    mini.empty = false
  }
  if (state === null) {
    if (!mini.empty) {
      hideAll(mini)
      mini.empty = true
    }
    return
  }
  mini.empty = false

  const topped = state.toppedOut
  if (topped !== mini.toppedOut) {
    mini.toppedOut = topped
    for (let i = 0; i < mini.cross.length; i++) mini.cross[i].visible = topped
  }

  // Board: the codes carry the topped-out recolour, so the sprites follow them.
  if (encodeBoard(state.board, mini.codes, topped)) {
    for (let i = 0; i < MINI_CELLS; i++) {
      const code = mini.codes[i]
      if (mini.shown[i] === code) continue
      mini.shown[i] = code
      const s = mini.board[i]
      if (code === 0) {
        s.visible = false
      } else {
        s.texture = mini.textures[code - 1]
        s.visible = true
      }
    }
  }

  const a = topped ? null : state.active
  if (a === null) {
    if (mini.activeOn) {
      for (let i = 0; i < mini.active.length; i++) mini.active[i].visible = false
      mini.activeOn = false
      mini.slot = UNSET
    }
    return
  }
  const slot = slotForCell(a.kind, false)
  if (mini.activeOn && slot === mini.slot && a.rotation === mini.rotation && a.x === mini.x && a.y === mini.y) return
  mini.activeOn = true
  mini.slot = slot
  mini.rotation = a.rotation
  mini.x = a.x
  mini.y = a.y
  const cells = getPieceCells(a)
  for (let i = 0; i < mini.active.length; i++) {
    const s = mini.active[i]
    const c = cells[i]
    if (c.y < 0 || c.y >= VISIBLE_ROWS || c.x < 0 || c.x >= BOARD_COLS) {
      s.visible = false
      continue
    }
    const p = miniCellPx(c.x, c.y, mini.cellPx)
    s.position.set(p.x, p.y)
    s.texture = mini.textures[slot]
    s.visible = true
  }
}
