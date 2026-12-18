import type { Sprite } from 'pixi.js'
import { getGhost, getPieceCells, getShapeCells } from '../engine/index.ts'
import type { GameState, PieceKind } from '../engine/index.ts'
import { BOARD_COLS, DRAWN_ROWS, HOLD_SLOT_ROWS, HOLD_USED_ALPHA, METER_MAX_ROWS, NEXT_COUNT, NEXT_SLOT_ROWS, PARTS, TOP_OUT_MARKER_CELLS, boardCellPx, meterRows, nextSlotRow, previewOffset } from './layout.ts'
import { BOARD_CODES, encodeBoard, forgetEncoded } from './diff.ts'
import type { Scene } from './playfield.ts'
import { slotForCell } from './slices.ts'

// Board, active, ghost, meter, hold and next layers with diffing (ui.md rules 5 and 7.4).
// `render` reads the state and keeps only scalar caches; sprites are touched only when a cache differs.

const UNSET = -1
const PIECE_CELLS = 4

export interface LayerCache {
  /** Scene layout version the caches describe; mismatch forces a full redraw. */
  seen: number
  empty: boolean
  codes: Uint8Array
  /** Code each board sprite shows (index y * 10 + x, rows 0..21). */
  shown: Uint8Array
  toppedOut: boolean
  activeOn: boolean
  activeSlot: number
  activeRotation: number
  activeX: number
  activeY: number
  ghostOn: boolean
  meter: number
  holdSlot: number
  holdUsed: boolean
  nextSlots: Int8Array
}

export function createLayerCache(): LayerCache {
  return {
    seen: UNSET,
    empty: false,
    codes: new Uint8Array(BOARD_CODES),
    shown: new Uint8Array(DRAWN_ROWS * BOARD_COLS),
    toppedOut: false,
    activeOn: false,
    activeSlot: UNSET,
    activeRotation: UNSET,
    activeX: UNSET,
    activeY: UNSET,
    ghostOn: false,
    meter: 0,
    holdSlot: UNSET,
    holdUsed: false,
    nextSlots: new Int8Array(NEXT_COUNT).fill(UNSET),
  }
}

/** Make the next update redraw everything (new game). */
export function invalidateLayers(cache: LayerCache): void {
  cache.seen = UNSET
}

function hide(sprites: readonly Sprite[], from = 0, to = sprites.length): void {
  for (let i = from; i < to; i++) sprites[i].visible = false
}

function resetCache(scene: Scene, c: LayerCache): void {
  hide(scene.board)
  hide(scene.active)
  hide(scene.ghost)
  hide(scene.cross)
  hide(scene.meter)
  hide(scene.hold)
  hide(scene.next)
  c.shown.fill(0)
  forgetEncoded(c.codes)
  c.toppedOut = false
  c.activeOn = false
  c.activeSlot = UNSET
  c.activeRotation = UNSET
  c.activeX = UNSET
  c.activeY = UNSET
  c.ghostOn = false
  c.meter = 0
  c.holdSlot = UNSET
  c.holdUsed = false
  c.nextSlots.fill(UNSET)
  c.seen = scene.layoutVersion
  c.empty = false
}

/** Put one piece sprite on a board cell, or hide it when the cell is outside the drawn rows. */
function placeOnBoard(s: Sprite, x: number, y: number, cellPx: number): void {
  if (x < 0 || x >= BOARD_COLS || y < 0 || y >= DRAWN_ROWS) {
    s.visible = false
    return
  }
  const p = boardCellPx(x, y, cellPx)
  s.position.set(p.x, p.y)
  s.visible = true
}

function drawPreview(
  scene: Scene,
  sprites: readonly Sprite[],
  first: number,
  kind: PieceKind,
  boxX: number,
  boxR: number,
  slotRows: number,
): void {
  const cells = getShapeCells(kind, 0)
  const off = previewOffset(cells, slotRows)
  const texture = scene.textures[slotForCell(kind, false)]
  const c = scene.cellPx
  for (let k = 0; k < PIECE_CELLS; k++) {
    const s = sprites[first + k]
    const cell = cells[k]
    s.position.set((boxX + off.col + (cell.x - off.minX)) * c, (boxR + off.row + (off.maxY - cell.y)) * c)
    s.texture = texture
    s.visible = true
  }
}

function showEmpty(scene: Scene, c: LayerCache): void {
  if (c.empty) return
  resetCache(scene, c)
  c.empty = true
}

function updateBoard(scene: Scene, c: LayerCache, state: Readonly<GameState>, topped: boolean): boolean {
  const changed = encodeBoard(state.board, c.codes, topped)
  if (!changed) return false
  for (let i = 0; i < c.shown.length; i++) {
    const code = c.codes[i]
    if (c.shown[i] === code) continue
    c.shown[i] = code
    const s = scene.board[i]
    if (code === 0) {
      s.visible = false
    } else {
      s.texture = scene.textures[code - 1]
      s.visible = true
    }
  }
  return true
}

function updateActive(scene: Scene, c: LayerCache, state: Readonly<GameState>, topped: boolean, boardChanged: boolean): void {
  const a = topped ? null : state.active
  if (a === null) {
    if (c.activeOn) {
      hide(scene.active)
      hide(scene.ghost)
      c.activeOn = false
      c.ghostOn = false
      c.activeSlot = UNSET
    }
    return
  }
  const slot = slotForCell(a.kind, false)
  const poseChanged =
    !c.activeOn || slot !== c.activeSlot || a.rotation !== c.activeRotation || a.x !== c.activeX || a.y !== c.activeY
  if (!poseChanged && !boardChanged) return

  const cellPx = scene.cellPx
  // The ghost is hidden when it sits where the active piece is.
  const ghost = getGhost(state)
  const ghostOn = ghost !== null && ghost.y !== a.y
  if (ghost !== null && ghostOn) {
    const cells = getPieceCells(ghost)
    const texture = scene.textures[slot]
    for (let i = 0; i < PIECE_CELLS; i++) {
      const s = scene.ghost[i]
      s.texture = texture
      placeOnBoard(s, cells[i].x, cells[i].y, cellPx)
    }
  } else if (c.ghostOn) {
    hide(scene.ghost)
  }
  c.ghostOn = ghostOn

  if (poseChanged) {
    const cells = getPieceCells(a)
    const texture = scene.textures[slot]
    for (let i = 0; i < PIECE_CELLS; i++) {
      const s = scene.active[i]
      s.texture = texture
      placeOnBoard(s, cells[i].x, cells[i].y, cellPx)
    }
    c.activeOn = true
    c.activeSlot = slot
    c.activeRotation = a.rotation
    c.activeX = a.x
    c.activeY = a.y
  }
}

function updateMeter(scene: Scene, c: LayerCache, state: Readonly<GameState>): void {
  const rows = meterRows(state.pendingGarbage)
  if (rows === c.meter) return
  for (let i = 0; i < METER_MAX_ROWS; i++) scene.meter[i].visible = i < rows
  c.meter = rows
}

function updateHold(scene: Scene, c: LayerCache, state: Readonly<GameState>): void {
  const kind = state.hold
  const slot = kind === null ? UNSET : slotForCell(kind, false)
  if (slot !== c.holdSlot) {
    c.holdSlot = slot
    if (kind === null) hide(scene.hold)
    else drawPreview(scene, scene.hold, 0, kind, PARTS.hold.x, PARTS.hold.r, HOLD_SLOT_ROWS)
    c.holdUsed = !state.holdUsed // force the alpha write below
  }
  if (kind !== null && state.holdUsed !== c.holdUsed) {
    c.holdUsed = state.holdUsed
    const alpha = state.holdUsed ? HOLD_USED_ALPHA : 1
    for (let i = 0; i < scene.hold.length; i++) scene.hold[i].alpha = alpha
  }
}

function updateNext(scene: Scene, c: LayerCache, state: Readonly<GameState>): void {
  const queue = state.queue
  for (let i = 0; i < NEXT_COUNT; i++) {
    const kind = i < queue.length ? queue[i] : null
    const slot = kind === null ? UNSET : slotForCell(kind, false)
    if (slot === c.nextSlots[i]) continue
    c.nextSlots[i] = slot
    if (kind === null) hide(scene.next, i * PIECE_CELLS, (i + 1) * PIECE_CELLS)
    else drawPreview(scene, scene.next, i * PIECE_CELLS, kind, PARTS.next.x, nextSlotRow(i), NEXT_SLOT_ROWS)
  }
}

function updateCrosses(scene: Scene, c: LayerCache, topped: boolean): void {
  if (topped === c.toppedOut) return
  c.toppedOut = topped
  for (let i = 0; i < TOP_OUT_MARKER_CELLS.length; i++) scene.cross[i].visible = topped
}

export function updateLayers(scene: Scene, c: LayerCache, state: Readonly<GameState> | null): void {
  if (c.seen !== scene.layoutVersion) resetCache(scene, c)
  if (state === null) {
    showEmpty(scene, c)
    return
  }
  c.empty = false
  const topped = state.toppedOut
  const boardChanged = updateBoard(scene, c, state, topped)
  updateCrosses(scene, c, topped)
  updateActive(scene, c, state, topped, boardChanged)
  updateMeter(scene, c, state)
  updateHold(scene, c, state)
  updateNext(scene, c, state)
}
