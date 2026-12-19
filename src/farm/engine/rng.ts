// Seeded mulberry32 RNG (specs/farm/game.md rule 14). Owner: Group A, task FE2.
// Depends on: constants. The RNG state is the u32 `rng` field of FarmState; nothing else holds RNG state.
import { RNG_INCREMENT } from './constants.ts'
import type { FarmState } from './types.ts'

/** Anything that carries the RNG state; a FarmState qualifies, and tests may pass `{ rng: seed >>> 0 }`. */
export type RngHolder = Pick<FarmState, 'rng'>

/** 2^32: maps a u32 onto [0, 1) in nextInt. */
const U32_RANGE = 4294967296

/**
 * Rule 14.1: one mulberry32 step. Reads and MUTATES `holder.rng` (adds RNG_INCREMENT mod 2^32), returns the next
 * u32. Vectors: rng 0 gives 1144304738, 1416247, 958946056; rng 1 gives 2693262067, 11749833, 2265367787.
 */
export function nextU32(holder: RngHolder): number {
  const s = (holder.rng + RNG_INCREMENT) >>> 0
  holder.rng = s
  // The shift and multiply constants below are the mulberry32 algorithm itself (rule 14.1), not game numbers.
  let t = s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return (t ^ (t >>> 14)) >>> 0
}

/**
 * Rule 14.2: `Math.floor(nextU32(holder) * n / 4294967296)`, an integer in 0..n-1 for integer n in 1..2^21.
 * MUTATES `holder.rng` by exactly one step. Vectors for n = 100: rng 0 gives 26,0,22,14,46,54,61,64;
 * rng 1 gives 62,0,52,98,96,28,61,72.
 */
export function nextInt(holder: RngHolder, n: number): number {
  // Exact: a u32 times n <= 2^21 stays below 2^53.
  return Math.floor((nextU32(holder) * n) / U32_RANGE)
}
