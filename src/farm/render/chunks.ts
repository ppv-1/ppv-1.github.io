// The map in chunks, and which of them the camera shows (clearing.md rule 2). Pure.
import { MAP_H, MAP_W } from '../engine/index.ts'
import type { Camera } from './camera-type.ts'
import { TILE_PX } from './sprites.ts'

export const CHUNK_TILES = 16
/** A live chunk stays live until it leaves the view grown by this many tiles. */
export const CHUNK_KEEP_TILES = 4
export const CHUNKS_X = Math.ceil(MAP_W / CHUNK_TILES)
export const CHUNK_COUNT = CHUNKS_X * Math.ceil(MAP_H / CHUNK_TILES)

export function chunkOf(x: number, y: number): number {
  return Math.floor(y / CHUNK_TILES) * CHUNKS_X + Math.floor(x / CHUNK_TILES)
}

/** The tiles of a chunk, clipped to the map; x1 and y1 are exclusive. */
export function chunkBounds(chunk: number): { x0: number; y0: number; x1: number; y1: number } {
  const x0 = (chunk % CHUNKS_X) * CHUNK_TILES
  const y0 = Math.floor(chunk / CHUNKS_X) * CHUNK_TILES
  return { x0, y0, x1: Math.min(x0 + CHUNK_TILES, MAP_W), y1: Math.min(y0 + CHUNK_TILES, MAP_H) }
}

/** Whether a box in art px overlaps the camera rectangle grown by `grow` art px on each side. */
export function inView(camera: Camera, left: number, top: number, right: number, bottom: number, grow = 0): boolean {
  const viewLeft = camera.offsetX / camera.zoom
  const viewTop = camera.offsetY / camera.zoom
  return (
    right > viewLeft - grow &&
    left < viewLeft + camera.widthPx / camera.zoom + grow &&
    bottom > viewTop - grow &&
    top < viewTop + camera.heightPx / camera.zoom + grow
  )
}

/** Whether a chunk touches the camera rectangle grown by `growTiles` on each side. */
export function chunkInView(chunk: number, camera: Camera, growTiles = 0): boolean {
  const { x0, y0, x1, y1 } = chunkBounds(chunk)
  return inView(camera, x0 * TILE_PX, y0 * TILE_PX, x1 * TILE_PX, y1 * TILE_PX, growTiles * TILE_PX)
}
