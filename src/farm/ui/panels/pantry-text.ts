// Words and numbers of fish, the rod and the machines (specs/farm/pantry.md rules 4.3, 6.1, 7.2, 7.5 and 7.6). Pure; every number comes from the engine.
import {
  ENERGY_CAST,
  FISH,
  FISH_IDS,
  isFishId,
  isMachineId,
  isRawId,
  ITEM_NAMES,
  MACHINE_IDS,
  machineMinutes,
  MACHINES,
  MACHINES_ON,
  MINUTES_PER_HOUR,
  productOf,
  SEASONS,
  sellPrice,
} from '../../engine/index.ts'
import type { FarmState, FishId, ItemId, MachineId, ProductId, Rarity, ShopItemId } from '../../engine/index.ts'
import { rarityFrame } from './rarity-text.ts'
import type { StockPoint } from './stock-points.ts'

/** An atlas frame with the rarity marker that `ItemIcon` draws over it. */
export interface Icon {
  frame: string
  marker: string | null
}

export type PantryItemId = 'withyRod' | MachineId

export function isPantryItem(item: ItemId | ShopItemId | null | undefined): item is PantryItemId {
  return item === 'withyRod' || isMachineId(item)
}

export function itemIcon(item: ItemId, rarity: Rarity = 'common'): Icon {
  return { frame: `item.${item}`, marker: rarityFrame(rarity) }
}

/** `verb` for the key's text, `short` for the question before it is lifted. */
export const MACHINE_WORDS: Readonly<Record<MachineId, { verb: string; short: string }>> = {
  pulpPress: { verb: 'Press', short: 'press' },
  sunRack: { verb: 'Dry', short: 'rack' },
  paddleChurn: { verb: 'Churn', short: 'churn' },
  emberBox: { verb: 'Smoke', short: 'ember box' },
}

const TAKES = {
  plant: { short: 'any crop or fruit', long: 'Any crop or orchard fruit' },
  animal: { short: 'any animal product', long: 'Any animal product' },
  fish: { short: 'any fish', long: 'Any fish' },
} as const

/** "any crop or fruit"; `long` is "Any crop or orchard fruit". */
export function takesText(kind: MachineId, form: 'short' | 'long' = 'short'): string {
  return TAKES[MACHINES[kind].takes][form]
}

/** The product in one or two plain words: "cordial", "dried food", "custard", "smoked fish". */
export function productWord(kind: MachineId, product: ProductId): string {
  switch (MACHINES[kind].suffix) {
    case 'Cordial':
      return 'cordial'
    case 'Dried':
      return 'dried food'
    case 'Smoked':
      return 'smoked fish'
    case 'Churned':
      // "Lumbrel butter": each of the three has a name of its own.
      return ITEM_NAMES[product].split(' ').at(-1) ?? ''
  }
}

/** Rule 7.2: a full bag at a machine that is done. */
export function staysText(kind: MachineId, product: ProductId): string {
  return `Your bag is full. The ${productWord(kind, product)} stays here.`
}

/** "+40 %". */
export const gainText = (kind: MachineId): string => `+${MACHINES[kind].percent - 100} %`
type Skilled = Pick<FarmState, 'skills'>

/** "6 h", "5 h 42 min": the time of a load put in now on this farm (ledger.md rule 2.5). */
export function hoursText(farm: Skilled, kind: MachineId): string {
  const minutes = machineMinutes(farm, kind)
  const rest = minutes % MINUTES_PER_HOUR
  return `${Math.floor(minutes / MINUTES_PER_HOUR)} h${rest === 0 ? '' : ` ${rest} min`}`
}

/** "spring and summer", "spring, summer and autumn". */
const andList = (words: readonly string[]): string => words.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** When and where a fish bites, each as a table cell. */
export function fishWhen(fish: FishId): { seasons: string; weather: string; time: string; pond: string } {
  const { seasons, weather, time, pond } = FISH[fish]
  return {
    seasons: seasons.length === SEASONS.length ? 'every season' : andList(seasons),
    weather: weather === 'any' ? 'any weather' : andList(weather),
    time: { any: 'day and night', day: 'day', night: 'night' }[time],
    pond: { both: 'both ponds', home: 'home pond', far: 'far pond' }[pond],
  }
}

/** The machines that take the item, in table order, with what they make of it. */
function made(item: ItemId): { kind: MachineId; product: ProductId }[] {
  if (!isRawId(item)) return []
  return MACHINE_IDS.flatMap((kind) => {
    const product = productOf(kind, item)
    return product === null ? [] : [{ kind, product }]
  })
}

/** Rule 7.6: what the bag says about an item besides its price; "" for nothing. Prices are those of the stack's rarity. */
export function pantryFacts(farm: Skilled, item: ItemId, rarity: Rarity = 'common'): string {
  if (isPantryItem(item)) return pantryPoints(farm, item).map(({ word, text }) => `${word}: ${text}.`).join(' ')
  const parts: string[] = []
  if (isFishId(item)) {
    const { seasons, weather, time, pond } = fishWhen(item)
    parts.push(`Bites in ${seasons}, ${weather}, ${time}, ${pond}.`)
  }
  if (MACHINES_ON) for (const { kind, product } of made(item)) parts.push(`${ITEM_NAMES[kind]}: ${ITEM_NAMES[product]}, ${sellPrice(product, rarity) ?? 0} gold.`)
  return parts.join(' ')
}

/** Rule 7.5b: the facts of the open item without its price and its limit. */
export function pantryPoints(farm: Skilled, item: PantryItemId): StockPoint[] {
  if (item === 'withyRod') {
    return [
      { word: 'Catches', text: 'Fish in any pond' },
      { word: 'Energy', text: `${ENERGY_CAST} a cast` },
    ]
  }
  return [
    { word: 'Takes', text: takesText(item, 'long') },
    { word: 'Time', text: `${hoursText(farm, item)} a load, nights too` },
    { word: 'Value', text: gainText(item) },
  ]
}

export interface PantryExample {
  from: Icon
  to: Icon
  /** "Dewbulb 50 gold". */ fromText: string
  /** "Cordial 70 gold". */ toText: string
  /** "Dewbulb 50 gold becomes Cordial 70 gold". */ text: string
}

const EXAMPLE_RAW = { plant: 'dewbulb', animal: 'lumbrelCream', fish: FISH_IDS[0] ?? 'siltwink' } as const

/** Rule 7.5b: one load of the machine in gold. */
export function machineExample(kind: MachineId): PantryExample | null {
  const raw = EXAMPLE_RAW[MACHINES[kind].takes]
  const product = productOf(kind, raw)
  if (product === null) return null
  const word = productWord(kind, product)
  const fromText = `${ITEM_NAMES[raw]} ${sellPrice(raw) ?? 0} gold`
  const toText = `${word.charAt(0).toUpperCase()}${word.slice(1)} ${sellPrice(product) ?? 0} gold`
  return { from: itemIcon(raw), to: itemIcon(product), fromText, toText, text: `${fromText} becomes ${toText}` }
}
