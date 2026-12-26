// Camera maths of specs/farm/ui.md rule 4. Pure and integer-only: the view follows the focus hard (no
// smoothing, Assumption 2), so a sprite at an integer zoom never lands on a sub-pixel.
import { MAP_H, MAP_W, UNITS_PER_TILE, type TileXY } from '../engine/index.ts'
import { TOP_OVERSCAN_ROWS } from '../render/camera-type.ts'

/** Art px per tile (art.md rule 1); `render/sprites.ts` keeps an equal copy. */
export const TILE_PX = 16
/** Tiles always visible at the chosen zoom. */
export const MIN_VIEW_TILES_W = 24
export const MIN_VIEW_TILES_H = 14
/** The largest zoom in CSS px for one art px, so a tile is at most 64 CSS px at any screen density. */
export const MAX_ZOOM = 4

/** All values in canvas backing px. A screen point is `artX * zoom - offsetX`. */
export interface CameraView {
  zoom: number
  offsetX: number
  offsetY: number
  widthPx: number
  heightPx: number
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi)
}

/** Largest integer zoom that keeps MIN_VIEW_TILES_W x MIN_VIEW_TILES_H tiles visible, in 1..floor(MAX_ZOOM * scale). `scale` is the backing px in one CSS px. */
export function zoomFor(widthPx: number, heightPx: number, scale = 1): number {
  const fit = Math.floor(Math.min(widthPx / (MIN_VIEW_TILES_W * TILE_PX), heightPx / (MIN_VIEW_TILES_H * TILE_PX)))
  return clamp(fit, 1, Math.max(1, Math.floor(MAX_ZOOM * scale)))
}

/** Engine units to art px: `round(units * TILE_PX / UNITS_PER_TILE)`. */
export function artPos(units: number): number {
  return Math.round((units * TILE_PX) / UNITS_PER_TILE)
}

function axisOffset(focusArt: number, zoom: number, viewPx: number, mapPx: number, minOffset = 0): number {
  if (mapPx >= viewPx) return clamp(focusArt * zoom - Math.floor(viewPx / 2), minOffset, mapPx - viewPx)
  // `0 - x` rather than `-x` so a zero gap gives 0, not -0.
  return 0 - Math.floor((viewPx - mapPx) / 2)
}

/**
 * The view for a canvas of `widthPx` x `heightPx` backing px centred on `focus` (the local player's feet in art
 * px, `artPos` of its units), clamped so the map edge is never passed; null focuses the map centre. An axis
 * where the map is smaller than the view is centred. `scale` as in `zoomFor`.
 */
export function computeCamera(widthPx: number, heightPx: number, focus: { x: number; y: number } | null, scale = 1): CameraView {
  const zoom = zoomFor(widthPx, heightPx, scale)
  const f = focus ?? { x: (MAP_W * TILE_PX) / 2, y: (MAP_H * TILE_PX) / 2 }
  return {
    zoom,
    offsetX: axisOffset(f.x, zoom, widthPx, MAP_W * TILE_PX * zoom),
    // y may scroll up over the decorative tree rows drawn above row 0, so the HUD strip lies over them (rule 4.4).
    offsetY: axisOffset(f.y, zoom, heightPx, MAP_H * TILE_PX * zoom, -TOP_OVERSCAN_ROWS * TILE_PX * zoom),
    widthPx,
    heightPx,
  }
}

/** The map tile under a canvas point in backing px, or null outside the map. */
export function screenToTile(camera: CameraView, px: number, py: number): TileXY | null {
  const size = camera.zoom * TILE_PX
  const x = Math.floor((px + camera.offsetX) / size)
  const y = Math.floor((py + camera.offsetY) / size)
  if (!(x >= 0 && y >= 0 && x < MAP_W && y < MAP_H)) return null
  return { x, y }
}
