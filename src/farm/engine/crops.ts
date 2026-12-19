// Crop table access, growth stages, ripeness, season fit and sell prices (specs/farm/game.md rule 9).
// Owner: Group A, task FE4. Depends on: constants, common (isCropId).
import { isCropId } from './common.ts'
import { CROPS, GROWTH_STAGES } from './constants.ts'
import type { CropDef, CropId, CropStage, CropState, ItemId, Season } from './types.ts'

/** `CROPS[id]`. Pure. */
export function cropDef(id: CropId): CropDef {
  return CROPS[id]
}

/**
 * Rule 9.4: `days == 0` gives 0; `days >= growthDays` gives GROWTH_STAGES - 1; otherwise
 * `1 + floor((GROWTH_STAGES - 2) * (days - 1) / (growthDays - 1))`. Ignores `withered`. Pure.
 */
export function cropStage(crop: CropState): CropStage {
  const growthDays = CROPS[crop.kind].growthDays
  if (crop.days <= 0) return 0
  if (crop.days >= growthDays) return (GROWTH_STAGES - 1) as CropStage
  // Stages 1..GROWTH_STAGES-2 spread evenly over days 1..growthDays-1.
  return (1 + Math.floor(((GROWTH_STAGES - 2) * (crop.days - 1)) / (growthDays - 1))) as CropStage
}

/** Definitions: `days == growthDays && !withered`. Pure. */
export function isRipe(crop: CropState): boolean {
  return crop.days === CROPS[crop.kind].growthDays && !crop.withered
}

/** True if `season` is in `CROPS[crop].seasons` (plant, shop stock, wither, save validation). Pure. */
export function growsIn(crop: CropId, season: Season): boolean {
  return CROPS[crop].seasons.includes(season)
}

/** Bin price of one item: the crop's `sellPrice` for produce; null for tools and seeds (rule 11.3). Pure. */
export function sellPrice(item: ItemId): number | null {
  return isCropId(item) ? CROPS[item].sellPrice : null
}
