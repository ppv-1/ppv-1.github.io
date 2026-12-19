// Seeded streams for weather, orders, rarity and packs (specs/farm/almanac.md rule 1). Pure: never touches state.rng.
import { STREAM_STEP } from './constants.ts'

/** Rule 1.2: a fresh mulberry32 holder for (seed, index, salt); pass it to `nextInt`. */
export function stream(seed: number, index: number, salt: number): { rng: number } {
  return { rng: (seed ^ Math.imul(index + 1, STREAM_STEP) ^ salt) >>> 0 }
}
