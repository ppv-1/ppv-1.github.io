// What the counter sells of the Stock update, and the materials it asks for (specs/farm/stock.md rules 1.1, 1.10, 3.2, 4.1, 6.1 and 7.1).
// economy.ts and materials.ts call these.
import { SPECIES_IDS, TREE_IDS } from './common.ts'
import {
  COMPOST_FIBRE,
  COMPOST_ON,
  COMPOST_PRICE,
  DECOR_ON,
  FEED_PRICE,
  FENCE_PRICE,
  FENCE_WOOD,
  GATE_PRICE,
  GATE_WOOD,
  ORCHARD_ON,
  PAVER_PRICE,
  PAVER_STONE,
  PEN_PRICE,
  PEN_STONE,
  PEN_WOOD,
  PENS_ON,
  SPECIES,
  TREES,
} from './constants.ts'
import type { MaterialCost } from './constants.ts'
import type { FarmState, ShopItemId, ShopOffer, StockItemId } from './types.ts'

/** Materials for one of each; an item that is not listed costs gold only. */
const MATERIALS: Readonly<Partial<Record<StockItemId, MaterialCost>>> = {
  pen: { wood: PEN_WOOD, stone: PEN_STONE },
  richCompost: { fibre: COMPOST_FIBRE },
  quickCompost: { fibre: COMPOST_FIBRE },
  railFence: { wood: FENCE_WOOD },
  fieldGate: { wood: GATE_WOOD },
  paver: { stone: PAVER_STONE },
}

/** Materials for one `item`, before rule 1.10 (none with `overgrowth` off). Pure. */
export function stockMaterials(item: ShopItemId): MaterialCost {
  return (MATERIALS as Partial<Record<ShopItemId, MaterialCost>>)[item] ?? {}
}

/** The offers of every feature that is on, all year, in ITEM_NAMES order. Rich compost is not sold with `rarity` off (rule 7.1). Reads only. */
export function stockOffers(state: Pick<FarmState, 'settings'>): ShopOffer[] {
  const offers: ShopOffer[] = []
  if (PENS_ON) {
    offers.push({ item: 'pen', price: PEN_PRICE })
    for (const id of SPECIES_IDS) offers.push({ item: `${id}Crate`, price: SPECIES[id].price })
  }
  if (ORCHARD_ON) for (const id of TREE_IDS) offers.push({ item: `${id}Sapling`, price: TREES[id].saplingPrice })
  if (PENS_ON) offers.push({ item: 'feedMix', price: FEED_PRICE })
  if (COMPOST_ON) {
    if (state.settings.rarity !== 'off') offers.push({ item: 'richCompost', price: COMPOST_PRICE })
    offers.push({ item: 'quickCompost', price: COMPOST_PRICE })
  }
  if (DECOR_ON) offers.push({ item: 'railFence', price: FENCE_PRICE }, { item: 'fieldGate', price: GATE_PRICE }, { item: 'paver', price: PAVER_PRICE })
  return offers
}
