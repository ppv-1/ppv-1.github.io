// Crop table access, growth stages, ripeness, season fit and sell prices (specs/farm/game.md rule 9), and the growth
// step with its rarity roll (almanac.md rule 15).
// Owner: Group A, task FE4. Depends on: constants, common, rarity, skills (rareExtra), weather (dayIndexOf).
import { isCropId, isFishId, isProductId, isTreeId, sortedPlotIndices, SPECIES_IDS } from './common.ts'
import { COMPOST_DAYS, COMPOST_LUCK, COMPOST_ON, CROPS, FISH, GROWTH_STAGES, MACHINES, PRODUCTS, RARITIES, RARITY_PRICE_PERCENT, SPECIES, TREES } from './constants.ts'
import { rollRarity, settingsLuck } from './rarity.ts'
import { rareExtra } from './skills.ts'
import type { CropDef, CropId, CropStage, CropState, FarmState, ItemId, Rarity, Season } from './types.ts'
import { dayIndexOf } from './weather.ts'

const PERCENT = 100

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

/** almanac.md rule 17.6: planted, not ripe and not withered. Pure. */
export function isGrowing(crop: CropState): boolean {
  return crop.days < CROPS[crop.kind].growthDays && !crop.withered
}

/** True if `season` is in `CROPS[crop].seasons` (plant, shop stock, wither, save validation). Pure. */
export function growsIn(crop: CropId, season: Season): boolean {
  return CROPS[crop].seasons.includes(season)
}

/** Bin price at common rarity: a crop, a fruit, a fish, an animal product or what a machine makes (pantry.md rule 6.9), else null. */
function basePrice(item: ItemId): number | null {
  if (isCropId(item)) return CROPS[item].sellPrice
  if (isTreeId(item)) return TREES[item].sellPrice
  if (isFishId(item)) return FISH[item].sellPrice
  if (isProductId(item)) {
    const { machine, raw } = PRODUCTS[item]
    return Math.floor(((basePrice(raw) ?? 0) * MACHINES[machine].percent) / PERCENT)
  }
  const species = SPECIES_IDS.find((id) => SPECIES[id].product === item)
  return species === undefined ? null : SPECIES[species].sellPrice
}

/** Bin price of one item, rounded down (almanac.md rule 15.1); null for anything but produce (rule 11.3). Pure. */
export function sellPrice(item: ItemId, rarity: Rarity = 'common'): number | null {
  const price = basePrice(item)
  return price === null ? null : Math.floor((price * RARITY_PRICE_PERCENT[rarity]) / PERCENT)
}

/**
 * The only place where a crop grows ripe: adds `days` to a live crop, never past ripe. A crop that becomes ripe here rolls
 * its rarity with the farm's current date (almanac.md rule 15.2), so call it before the date advances. `luck` multiplies
 * the luck of the settings (rule 16.1); rollRarity caps the product at MAX_LUCK. Compost on the plot of `tile` acts here
 * and is used up (stock.md rules 7.3, 7.4): quick adds days to a growth that would not ripen the crop, rich adds luck to the roll. MUTATES `crop` and that plot.
 */
export function growCrop(state: FarmState, tile: number, crop: CropState, days: number, luck = 1): void {
  if (!isGrowing(crop)) return
  const { growthDays } = CROPS[crop.kind]
  const plot = COMPOST_ON ? state.plots[String(tile)] : undefined
  crop.days = Math.min(growthDays, crop.days + days)
  if (crop.days < growthDays && plot?.compost === 'quick') {
    crop.days = Math.min(growthDays, crop.days + COMPOST_DAYS)
    delete plot.compost
  }
  if (crop.days < growthDays) return
  const rich = plot?.compost === 'rich'
  if (rich) delete plot.compost
  const rarity = rollRarity(state.seed, dayIndexOf(state, state.settings), tile, settingsLuck(state.settings) * luck * (rich ? COMPOST_LUCK : 1), rareExtra(state, 'field'))
  if (rarity !== 'common') crop.rarity = rarity
}

/** almanac.md rule 15.12: the ripe crop above common to name: rarest, then dearest, then lowest tile; or null. Reads only.
 * Only ripe crops carry a rarity. */
export function bestRipe(state: FarmState): { tile: number; crop: CropId; rarity: Rarity } | null {
  let best: { tile: number; crop: CropId; rarity: Rarity } | null = null
  for (const tile of sortedPlotIndices(state)) {
    const crop = state.plots[String(tile)]?.crop ?? null
    if (crop === null || crop.rarity === undefined) continue
    const rarer = best === null ? 1 : RARITIES.indexOf(crop.rarity) - RARITIES.indexOf(best.rarity)
    const dearer = best !== null && CROPS[crop.kind].sellPrice > CROPS[best.crop].sellPrice
    if (rarer > 0 || (rarer === 0 && dearer)) best = { tile, crop: crop.kind, rarity: crop.rarity }
  }
  return best
}
