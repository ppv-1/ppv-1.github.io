// mulberry32 (specs/tet/engine.md rule 3). The generator state is a plain u32 kept in GameState,
// so these are pure functions on numbers: no objects, no allocation per draw.
import { GARBAGE_SEED_SALT, RNG_INCREMENT } from './constants.ts'

const U32_RANGE = 4294967296

/** Advances a generator state by one draw. */
export function rngStep(s: number): number {
  return (s + RNG_INCREMENT) >>> 0
}

/** The output of the draw that produced the stepped state `s`. */
export function rngOutput(s: number): number {
  let t = s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return (t ^ (t >>> 14)) >>> 0
}

/** Maps a u32 output to 0..n-1. The product is below 2^53, so it is exact. */
export function rngInt(output: number, n: number): number {
  return Math.floor((output * n) / U32_RANGE)
}

export function bagSeed(seed: number): number {
  return seed >>> 0
}

export function garbageSeed(seed: number): number {
  return (seed ^ GARBAGE_SEED_SALT) >>> 0
}
