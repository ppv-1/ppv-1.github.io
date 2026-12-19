// Mystery seed bags (specs/farm/almanac.md rule 17.3).
import { PACK_BAG, PACK_SALT } from './constants.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { FarmState, PackCropId, PackSize, SeedId } from './types.ts'

const PACK_CROPS = Object.keys(PACK_BAG) as PackCropId[]
const BAG_SIZE = PACK_CROPS.reduce((n, c) => n + PACK_BAG[c], 0)

/** Rule 17.3a: bag number `bag`, the table repeated and shuffled from the back. */
export function bagOf(seed: number, bag: number): SeedId[] {
  const seeds = PACK_CROPS.flatMap((c) => Array<SeedId>(PACK_BAG[c]).fill(`${c}Seed`))
  const rng = stream(seed, bag, PACK_SALT)
  for (let i = BAG_SIZE - 1; i > 0; i--) {
    const j = nextInt(rng, i + 1)
    const tmp = seeds[i] as SeedId
    seeds[i] = seeds[j] as SeedId
    seeds[j] = tmp
  }
  return seeds
}

/** Rule 17.3b: the next `size` seeds after `packDraws` draws; a pack may run into the next bag. */
export function drawSeeds(seed: number, packDraws: number, size: PackSize): SeedId[] {
  const bags = new Map<number, SeedId[]>()
  return Array.from({ length: size }, (_, k) => {
    const at = packDraws + k
    const bag = Math.floor(at / BAG_SIZE)
    if (!bags.has(bag)) bags.set(bag, bagOf(seed, bag))
    return (bags.get(bag) as SeedId[])[at % BAG_SIZE] as SeedId
  })
}

/** Rule 17.9: what is left in the current bag. */
export function bagLeft(state: Pick<FarmState, 'seed' | 'packDraws'>): Record<PackCropId, number> {
  const left = Object.fromEntries(PACK_CROPS.map((c) => [c, 0])) as Record<PackCropId, number>
  for (const s of bagOf(state.seed, Math.floor(state.packDraws / BAG_SIZE)).slice(state.packDraws % BAG_SIZE)) {
    left[s.slice(0, -'Seed'.length) as PackCropId]++
  }
  return left
}
