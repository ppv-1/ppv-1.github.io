// Test-only copy of the camera rounding rule (ui/camera.ts owns the real one; render may not import ui/).
import { UNITS_PER_TILE } from '../engine/index.ts'
import { TILE_PX } from './sprites.ts'

export function artPos(units: number): number {
  return Math.round((units * TILE_PX) / UNITS_PER_TILE)
}
