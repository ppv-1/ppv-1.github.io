// Crop rarity rolls (specs/farm/almanac.md rules 15 and 16).
import { MAP_H, MAP_W, MAX_LUCK, RARITIES, RARITY_PER_MILLE, RARITY_SALT } from './constants.ts'
import { nextInt } from './rng.ts'
import { stream } from './stream.ts'
import type { Rarity, WorldSettings } from './types.ts'

const PER_MILLE = 1000
/** Rarest first: rule 15.2 counts thresholds from the top. */
const FROM_TOP: readonly Rarity[] = RARITIES.slice(1).reverse()

/** Absent means common. */
export function rarityOf(thing: { rarity?: Rarity }): Rarity {
  return thing.rarity ?? 'common'
}

/** Copy of `thing` with the rarity set; the key is left out for common. */
export function withRarity<T extends object>(thing: T, rarity: Rarity): T & { rarity?: Rarity } {
  const copy: T & { rarity?: Rarity } = { ...thing }
  if (rarity === 'common') delete copy.rarity
  else copy.rarity = rarity
  return copy
}

/** Rule 15.9: 0 for `off` (always common), 1 for `normal`, 2 for `lucky`. */
export function settingsLuck(settings: Pick<WorldSettings, 'rarity'>): number {
  return settings.rarity === 'off' ? 0 : settings.rarity === 'lucky' ? 2 : 1
}

/** Rule 15.2: the roll of one tile on one day. `luck` multiplies the rare chances, capped at MAX_LUCK; 0 is always common. */
export function rollRarity(seed: number, dayIndex: number, tileIndex: number, luck: number): Rarity {
  if (luck <= 0) return 'common'
  const r = nextInt(stream(seed, dayIndex * MAP_W * MAP_H + tileIndex, RARITY_SALT), PER_MILLE)
  const factor = Math.min(luck, MAX_LUCK)
  let limit = 0
  for (const rarity of FROM_TOP) {
    limit += RARITY_PER_MILLE[rarity] * factor
    if (r < limit) return rarity
  }
  return 'common'
}
