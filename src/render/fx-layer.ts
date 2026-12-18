import { FLASH_POOL } from './effects.ts'
import type { Effects, ShakeOffset } from './effects.ts'
import { BOARD_COLS, DRAWN_ROWS, boardCellPx } from './layout.ts'
import type { Scene } from './playfield.ts'

// Flash and shake layers (ui.md rule 6). The top-out recolour and crosses live in layers.ts
// because they depend only on the state; this file reads the pure Effects.

const UNSET = -1

export interface FxCache {
  seen: number
  rowShown: Int16Array
  alphaShown: Float32Array
  visible: Uint8Array
  shakeX: number
  shakeY: number
  readonly scratch: ShakeOffset
}

export function createFxCache(): FxCache {
  return {
    seen: UNSET,
    rowShown: new Int16Array(FLASH_POOL).fill(UNSET),
    alphaShown: new Float32Array(FLASH_POOL).fill(UNSET),
    visible: new Uint8Array(FLASH_POOL),
    shakeX: 0,
    shakeY: 0,
    scratch: { dx: 0, dy: 0 },
  }
}

export function invalidateFx(cache: FxCache): void {
  cache.seen = UNSET
}

function reset(scene: Scene, c: FxCache): void {
  for (let i = 0; i < scene.flash.length; i++) scene.flash[i].visible = false
  c.rowShown.fill(UNSET)
  c.alphaShown.fill(UNSET)
  c.visible.fill(0)
  scene.boardLayer.position.set(0, 0)
  c.shakeX = 0
  c.shakeY = 0
  c.seen = scene.layoutVersion
}

function updateFlash(scene: Scene, fx: Effects, c: FxCache, nowMs: number, i: number): void {
  const alpha = fx.flashAlphaAt(i, nowMs)
  const base = i * BOARD_COLS
  if (alpha <= 0) {
    if (c.visible[i] === 1) {
      for (let x = 0; x < BOARD_COLS; x++) scene.flash[base + x].visible = false
      c.visible[i] = 0
      c.alphaShown[i] = UNSET
    }
    return
  }
  const row = fx.flashRow(i)
  if (row < 0 || row >= DRAWN_ROWS) return // a cleared row above the drawn rows has nothing to show
  if (row !== c.rowShown[i]) {
    c.rowShown[i] = row
    for (let x = 0; x < BOARD_COLS; x++) {
      const p = boardCellPx(x, row, scene.cellPx)
      scene.flash[base + x].position.set(p.x, p.y)
    }
  }
  if (alpha !== c.alphaShown[i]) {
    c.alphaShown[i] = alpha
    for (let x = 0; x < BOARD_COLS; x++) scene.flash[base + x].alpha = alpha
  }
  if (c.visible[i] === 0) {
    for (let x = 0; x < BOARD_COLS; x++) scene.flash[base + x].visible = true
    c.visible[i] = 1
  }
}

export function updateFx(scene: Scene, fx: Effects, c: FxCache, nowMs: number): void {
  if (c.seen !== scene.layoutVersion) reset(scene, c)
  for (let i = 0; i < FLASH_POOL; i++) updateFlash(scene, fx, c, nowMs, i)
  const o = fx.shakeAt(nowMs, c.scratch)
  if (o.dx !== c.shakeX || o.dy !== c.shakeY) {
    c.shakeX = o.dx
    c.shakeY = o.dy
    scene.boardLayer.position.set(o.dx, o.dy)
  }
}
