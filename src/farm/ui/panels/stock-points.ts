// The goods of the Stock tab in points: a bold word and a short fact each (specs/farm/stock.md rule 15.1f). Pure; every number comes from the engine.
import {
  COMPOST_DAYS,
  COMPOST_LUCK,
  ITEM_NAMES,
  PEN_ANIMALS,
  PEN_SIZE,
  SPECIES,
  speciesOfCrate,
  TREE_FRUIT_DAYS,
  TREE_GROWTH_DAYS,
  treeOfSapling,
  TREES,
} from '../../engine/index.ts'
import type { StockItemId } from '../../engine/index.ts'
import { likesText } from '../hud/stock-card.ts'

export interface StockPoint {
  /** Bold: "Holds". */ word: string
  text: string
}

const WORDS: readonly string[] = ['no', 'one', 'two', 'three']
const inWords = (n: number): string => WORDS[n] ?? String(n)
const FACTORS: Readonly<Record<number, string>> = { 2: 'double', 3: 'triple' }

/** One to three points; [] never happens for an item the shop sells. */
export function stockPoints(item: StockItemId): StockPoint[] {
  const crated = speciesOfCrate(item)
  if (crated !== null) {
    const species = SPECIES[crated]
    const product = ITEM_NAMES[species.product].replace(`${species.name} `, '')
    return [
      { word: 'Eats', text: `${species.servings} a night` },
      { word: 'Likes', text: likesText(species) },
      { word: 'Gives', text: `${product}, ${species.sellPrice} gold` },
    ]
  }
  const planted = treeOfSapling(item)
  if (planted !== null) {
    const { seasons, sellPrice } = TREES[planted]
    return [
      { word: 'Grows', text: `${TREE_GROWTH_DAYS} nights` },
      { word: 'Fruits', text: `${seasons.join(', ')}, every ${TREE_FRUIT_DAYS} nights` },
      { word: 'Sells for', text: `${sellPrice} gold` },
    ]
  }
  switch (item) {
    case 'pen':
      return [
        { word: 'Holds', text: `${PEN_ANIMALS} animals of one kind` },
        { word: 'Needs', text: `${PEN_SIZE} by ${PEN_SIZE} tiles of free soil` },
      ]
    case 'feedMix':
      return [{ word: 'Feeds', text: 'any animal, 1 serving each' }]
    case 'richCompost':
      return [{ word: 'Next crop', text: `${FACTORS[COMPOST_LUCK] ?? `${COMPOST_LUCK} times the`} luck for rarity` }, LASTS]
    case 'quickCompost':
      return [{ word: 'Next crop', text: `ripe ${inWords(COMPOST_DAYS)} ${COMPOST_DAYS === 1 ? 'day' : 'days'} sooner` }, LASTS]
    case 'railFence':
      return [
        { word: 'Blocks', text: 'the way for farmers' },
        { word: 'Joins', text: 'other fences and gates' },
      ]
    case 'fieldGate':
      return [{ word: 'Opens', text: 'for every farmer by itself' }]
    case 'paver':
      return [{ word: 'Only', text: 'for looks' }]
    default:
      return []
  }
}

const LASTS: StockPoint = { word: 'Lasts', text: 'one crop' }

/** The points as one line, for the bag: "Holds 3 animals of one kind. Needs 3 by 3 tiles of free soil." */
export function pointsText(item: StockItemId): string {
  return stockPoints(item).map(({ word, text }) => `${word} ${text}.`).join(' ')
}
