// Weather on the canvas (specs/farm/almanac.md rule 9.8): which drops fall, where each one is, and the sky tint.
// Pure: no Pixi, no clock. `nowMs` comes from the caller, and nothing here allocates per call.
import type { Season, Weather } from '../engine/index.ts'
import { TILE_PX } from './sprites.ts'

/** The most drop sprites at once (almanac.md rule 12). */
export const MAX_DROPS = 160

export type DropKind = 'rain' | 'storm' | 'snow'

export interface DropStyle {
  /** Sprites shown. */ count: number
  /** Fall speed, art px per second. */ speed: number
  /** Leftward drift, art px per art px fallen. */ slant: number
  /** Sprite tilt in radians on top of ART_LEAN, so the streaks follow the slant. */ angle: number
  /** Sideways wobble in art px. */ sway: number
}

/** The streaks of `fx.rain` already lean 1 px left over 4 px down. */
export const ART_LEAN = Math.atan(1 / 4)

export const DROP_STYLES: Readonly<Record<DropKind, DropStyle>> = {
  rain: { count: 90, speed: 110, slant: 0.12, angle: Math.atan(0.12) - ART_LEAN, sway: 0 },
  storm: { count: MAX_DROPS, speed: 190, slant: 0.5, angle: Math.atan(0.5) - ART_LEAN, sway: 0 },
  snow: { count: 70, speed: 24, slant: 0, angle: 0, sway: 4 },
}

/** Winter rain is snow; only rain, storm and snow have drops. */
export function dropKind(weather: Weather, season: Season): DropKind | null {
  if (weather === 'storm') return 'storm'
  if (weather === 'rain') return season === 'winter' ? 'snow' : 'rain'
  return null
}

/** Reduced motion shows no falling drops, only the tint. */
export function dropCount(kind: DropKind | null, reduced: boolean): number {
  return kind === null || reduced ? 0 : DROP_STYLES[kind].count
}

export interface DropPos {
  x: number
  y: number
}

const HASH_A = 0x9e3779b1
const HASH_B = 0x85ebca6b
const HASH_C = 0x2c1b3c6d
const U32_RANGE = 4294967296
const SWAY_HZ = 1.1

/** A fixed pseudo-random number in [0, 1) per drop and salt, so a drop keeps its column and phase. */
function unit(i: number, salt: number): number {
  let h = Math.imul(i + 1, HASH_A) ^ Math.imul(salt, HASH_B)
  h ^= h >>> 15
  h = Math.imul(h, HASH_C)
  h ^= h >>> 12
  return (h >>> 0) / U32_RANGE
}

/**
 * Writes the centre of drop `i` in view art px (0,0 is the view's top left) to `out`. The drop falls, drifts
 * with the slant, wraps to the top, and may sit one tile outside the view so it never pops in.
 */
export function placeDrop(i: number, nowMs: number, viewW: number, viewH: number, kind: DropKind, out: DropPos): void {
  const style = DROP_STYLES[kind]
  const spanY = viewH + 2 * TILE_PX
  const spanX = viewW + 2 * TILE_PX
  const travel = (unit(i, 1) * spanY + (nowMs * style.speed) / 1000) % spanY
  const sway = style.sway === 0 ? 0 : Math.sin((nowMs / 1000) * SWAY_HZ + i) * style.sway
  // One column per drop, so the drops spread over the whole view and do not bunch up.
  const x = ((i + unit(i, 2)) / style.count) * spanX - style.slant * travel + sway
  out.x = Math.round((((x % spanX) + spanX) % spanX) - TILE_PX)
  out.y = Math.round(travel - TILE_PX)
}

export interface SkyTint {
  color: number
  /** 0 means no tint. */ alpha: number
}

const NO_TINT: SkyTint = { color: 0xffffff, alpha: 0 }
const RAIN_TINT: SkyTint = { color: 0x4a5d78, alpha: 0.1 }
const SNOW_TINT: SkyTint = { color: 0xdfe8f5, alpha: 0.12 }
const STORM_TINT: SkyTint = { color: 0x1b2433, alpha: 0.3 }
const BRIGHT_TINT: SkyTint = { color: 0xffd98a, alpha: 0.12 }
const FROST_TINT: SkyTint = { color: 0xa9c8ff, alpha: 0.14 }

/** Warm on bright days, cool on frost, darker in a storm. Also drawn with reduced motion. */
export function skyTint(weather: Weather, season: Season): SkyTint {
  switch (weather) {
    case 'rain':
      return season === 'winter' ? SNOW_TINT : RAIN_TINT
    case 'storm':
      return STORM_TINT
    case 'bright':
      return BRIGHT_TINT
    case 'frost':
      return FROST_TINT
    default:
      return NO_TINT
  }
}
