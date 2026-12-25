// Test-only helpers. artPos copies the camera rounding rule (ui/camera.ts owns the real one; render may not import ui/).
import { Texture } from 'pixi.js'
import { UNITS_PER_TILE } from '../engine/index.ts'
import type { TextureBook } from './atlas.ts'
import type { Camera } from './camera-type.ts'
import { TILE_PX } from './sprites.ts'
import { buildTables } from './textures.ts'
import type { Tables } from './textures.ts'

export function artPos(units: number): number {
  return Math.round((units * TILE_PX) / UNITS_PER_TILE)
}

/** Stand-in textures for scene tests: every sprite name gets its own blank texture with the art's anchor. */
export function fakeTables(): Tables {
  const cache = new Map<string, Texture>()
  const book = new Proxy({} as TextureBook, {
    get: (_, name: string) => {
      let t = cache.get(name)
      if (!t) cache.set(name, (t = new Texture({ source: Texture.WHITE.source, label: name, defaultAnchor: { x: 0.5, y: 1 } })))
      return t
    },
  })
  return buildTables(book)
}

/** A camera over the tile rectangle that starts at (tx, ty), at zoom 4. */
export function cameraAt(tx: number, ty: number, widthPx = 1920, heightPx = 1080): Camera {
  return { zoom: 4, offsetX: tx * TILE_PX * 4, offsetY: ty * TILE_PX * 4, widthPx, heightPx }
}
