// Mystery packs as plain data and text for the shop, bag, guide and notices (specs/farm/almanac.md rule 17). Pure.
import { CHARM_LUCK, CROPS, ITEM_NAMES, PACK_BAG, PACK_PRICES, ZESTROOT_ENERGY, bagLeft, settingsLuck, validateIntent } from '../../engine/index.ts'
import type { CropId, FarmState, PackCropId, PackOpenedEvent, PackSize, RejectReason, SeedId, WorldSettings } from '../../engine/index.ts'
import { REJECT_MESSAGES } from '../messages.ts'

export const PACK_CROP_IDS = Object.keys(PACK_BAG) as PackCropId[]
export const PACK_SIZES = Object.keys(PACK_PRICES).map(Number) as PackSize[]
/** Seeds in a full bag. */
export const PACK_BAG_SIZE = PACK_CROP_IDS.reduce((n, crop) => n + PACK_BAG[crop], 0)
/** Rule 17.4: the gamble, said plainly. */
export const PACK_WARNING = 'Can sell for less than it costs.'

export interface PackRow {
  size: PackSize
  /** "Pack of 3 seeds". */ name: string
  price: number
  disabledReason: RejectReason | null
  disabledText: string | null
}

export function packRows(state: FarmState, playerId: string): PackRow[] {
  return PACK_SIZES.map((size) => {
    const reason = validateIntent(state, { type: 'buyPack', t: state.time, playerId, size })
    // A bag with a free slot can still be too full for a pack (rule 17.5), so "Your bag is full." would be wrong.
    const text = reason === 'inventoryFull' ? 'Your bag needs more room.' : reason === null ? null : REJECT_MESSAGES[reason]
    return { size, name: `Pack of ${size} seeds`, price: PACK_PRICES[size], disabledReason: reason, disabledText: text }
  })
}

/** "4 Mistcup, 3 Zestroot", in the order of the bag table; crops with none are left out. */
function countsText(count: (crop: PackCropId) => number): string {
  return PACK_CROP_IDS.flatMap((crop) => (count(crop) > 0 ? [`${count(crop)} ${CROPS[crop].name}`] : [])).join(', ')
}

/** Rule 17.9. The `hidden` seeds of a pack that still turns over count as in the bag, or the line would give them away. */
export function packLeftText(state: Pick<FarmState, 'seed' | 'packDraws'>, hidden = 0): string {
  const left = bagLeft({ seed: state.seed, packDraws: state.packDraws - hidden })
  return `Left in this bag: ${countsText((crop) => left[crop])}.`
}

function drawnText(seeds: readonly SeedId[]): string {
  return countsText((crop) => seeds.filter((seed) => seed === `${crop}Seed`).length)
}

/** The buyer's result line. */
export function packOpenedText(event: Pick<PackOpenedEvent, 'seeds'>): string {
  return `You opened a mystery pack: ${drawnText(event.seeds)}.`
}

/** Rule 17.8: the toast the other players get. */
export function packOpenedToast(event: Pick<PackOpenedEvent, 'seeds'>, buyer: string): string {
  return `${buyer} opened a mystery pack: ${drawnText(event.seeds)}.`
}

interface EffectText {
  /** The line on an open packet. */ short: string
  /** The cell of the table in How to play. */ long: string
}

/** What a pack crop does (rule 17.6); null for a shop crop. */
export function packCropText(crop: CropId, settings: Pick<WorldSettings, 'rarity'>): EffectText | null {
  const hasRarity = settingsLuck(settings) > 0
  switch (CROPS[crop].effect) {
    case 'waters':
      return { short: 'Waters the 8 tiles around it.', long: 'Waters itself and the 8 tiles around it each morning while it grows, even in frost.' }
    case 'refreshes':
      return { short: `Gives ${ZESTROOT_ENERGY} energy at harvest.`, long: `Gives you ${ZESTROOT_ENERGY} energy when you harvest it.` }
    case 'hurries':
      return { short: 'Hurries the crops around it.', long: 'When you harvest it, every growing crop on the 8 tiles around it grows 1 day at once.' }
    case 'luck':
      return hasRarity
        ? { short: 'Brings luck to the crops around it.', long: `On each night it is growing and watered, crops that ripen on the 8 tiles around it are ${CHARM_LUCK} times as likely to be rare.` }
        : { short: 'Has no effect on this farm.', long: 'Has no effect on this farm, because rare crops are off.' }
    case 'copies':
      return { short: 'Copies the best crop beside it.', long: `When it ripens, it turns into the best shop crop on the 8 tiles around it${hasRarity ? ', at least rare' : ''}.` }
    case null:
      return crop === 'gildplum' ? { short: `Sells for ${CROPS[crop].sellPrice} gold.`, long: 'No effect, just a very good price.' } : null
  }
}

/** One packet of an opened pack. */
export interface Packet {
  /** Atlas frame of the seed packet. */ frame: string
  /** "Mistcup seeds". */ name: string
  line: string
  /** The gildplum gets a bright card. */ jackpot: boolean
}

export function packets(seeds: readonly SeedId[], settings: Pick<WorldSettings, 'rarity'>): Packet[] {
  return seeds.map((seed) => {
    const crop = seed.slice(0, -'Seed'.length) as CropId
    return { frame: `item.${seed}`, name: ITEM_NAMES[seed], line: packCropText(crop, settings)?.short ?? '', jackpot: crop === 'gildplum' }
  })
}

export interface PackCropRow {
  crop: PackCropId
  name: string
  inBag: number
  ripeIn: string
  sellPrice: number
  effect: string
}

/** The table of the six in How to play (rule 17.11). */
export function packCropRows(settings: Pick<WorldSettings, 'rarity'>): PackCropRow[] {
  return PACK_CROP_IDS.map((crop) => ({
    crop,
    name: CROPS[crop].name,
    inBag: PACK_BAG[crop],
    ripeIn: `${CROPS[crop].growthDays} days`,
    sellPrice: CROPS[crop].sellPrice,
    effect: packCropText(crop, settings)?.long ?? '',
  }))
}
