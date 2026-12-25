// Wire code tables (specs/farm/sync.md rule 5). Index = code; index 0 of items and crops is null.
import { FISH_IDS, MACHINE_IDS, OBJECTS, PACK_PRICES, PRODUCTS, RARITIES } from '../engine/index.ts'
import type { CompostKind, CropId, DecorId, Facing, FieldObject, ItemId, MachineId, ObjectKind, PackSize, ProductId, Rarity, Season, SpeciesId, TreeId } from '../engine/index.ts'

/** Code -> item; code 0 is the empty slot. */
export const ITEM_CODES: readonly (ItemId | null)[] = [
  null,
  'hoe',
  'wateringCan',
  'dewbulbSeed',
  'sunpodSeed',
  'flarecurlSeed',
  'brindlehuskSeed',
  'duskgourdSeed',
  'snowknotSeed',
  'dewbulb',
  'sunpod',
  'flarecurl',
  'brindlehusk',
  'duskgourd',
  'snowknot',
  'channel',
  'mistcupSeed',
  'zestrootSeed',
  'hastebloomSeed',
  'charmwortSeed',
  'echopodSeed',
  'gildplumSeed',
  'mistcup',
  'zestroot',
  'hastebloom',
  'charmwort',
  'echopod',
  'gildplum',
  'tanglehook',
  'rubblemaul',
  'wood',
  'stone',
  'fibre',
  'chest',
  'larkspindleSeed',
  'emberquillSeed',
  'tawnyburrSeed',
  'hushcapSeed',
  'larkspindle',
  'emberquill',
  'tawnyburr',
  'hushcap',
  'pen',
  'quibbinCrate',
  'fennockCrate',
  'lumbrelCrate',
  'veilpearSapling',
  'rustquinceSapling',
  'frostmedlarSapling',
  'feedMix',
  'richCompost',
  'quickCompost',
  'railFence',
  'fieldGate',
  'paver',
  'quibbinEgg',
  'fennockFloss',
  'lumbrelCream',
  'veilpear',
  'rustquince',
  'frostmedlar',
  // Codes 61 to 126, in the order of the engine's tables (pantry.md rule 10.2).
  'withyRod',
  ...FISH_IDS,
  ...MACHINE_IDS,
  ...(Object.keys(PRODUCTS) as ProductId[]),
]

/** Code -> crop; code 0 is no crop. */
export const CROP_CODES: readonly (CropId | null)[] = [
  null,
  'dewbulb',
  'sunpod',
  'flarecurl',
  'brindlehusk',
  'duskgourd',
  'snowknot',
  'mistcup',
  'zestroot',
  'hastebloom',
  'charmwort',
  'echopod',
  'gildplum',
  'larkspindle',
  'emberquill',
  'tawnyburr',
  'hushcap',
]

/** Kind code of a synced object (clearing.md rule 12.4a), in rule 3.1 order; code 0 is a cleared tile. */
export const OBJECT_CODES: readonly (ObjectKind | null)[] = [null, 'weed', 'log', 'rock', 'stump', 'boulder', 'cache']

/** Codes of the Stock update (stock.md rules 12.2 and 12.3); code 0 is an empty pen, no tree, no decor and no compost. */
export const SPECIES_CODES: readonly (SpeciesId | null)[] = [null, 'quibbin', 'fennock', 'lumbrel']
export const TREE_CODES: readonly (TreeId | null)[] = [null, 'veilpear', 'rustquince', 'frostmedlar']
export const DECOR_CODES: readonly (DecorId | null)[] = [null, 'railFence', 'fieldGate', 'paver']
export const COMPOST_CODES: readonly (CompostKind | null)[] = [null, 'rich', 'quick']

/** Codes of placed machines (pantry.md rule 10.4); code 0 is no machine. */
export const MACHINE_CODES: readonly (MachineId | null)[] = [null, ...MACHINE_IDS]

/** Code -> season, in SEASONS order. */
export const SEASON_CODES: readonly Season[] = ['spring', 'summer', 'autumn', 'winter']

/** Code -> facing. Default schema facing is 1 (down). */
export const FACING_CODES: readonly Facing[] = ['up', 'down', 'left', 'right']

/** Pack sizes, ascending. */
export const PACK_SIZES = Object.keys(PACK_PRICES).map(Number) as readonly PackSize[]

/** Index of `value` in a code table; -1 only for a value outside its type. */
export function codeOf<V>(table: readonly V[], value: V): number {
  return table.indexOf(value)
}

/** Table entry at `code`, or undefined for anything that is not a valid index. Never throws. */
export function entryAt<V>(table: readonly V[], code: number): V | undefined {
  if (typeof code !== 'number' || !Number.isInteger(code) || code < 0 || code >= table.length) return undefined
  return table[code]
}

/** Item (or null for an empty slot) -> ITEM_CODES index. */
export function encodeItem(item: ItemId | null): number {
  return codeOf(ITEM_CODES, item)
}

/** ITEM_CODES index -> item; null for 0; undefined for an unknown code. Never throws. */
export function decodeItem(code: number): ItemId | null | undefined {
  return entryAt(ITEM_CODES, code)
}

/** Crop (or null for no crop) -> CROP_CODES index. */
export function encodeCrop(crop: CropId | null): number {
  return codeOf(CROP_CODES, crop)
}

/** CROP_CODES index -> crop; null for 0; undefined for an unknown code. Never throws. */
export function decodeCrop(code: number): CropId | null | undefined {
  return entryAt(CROP_CODES, code)
}

/** Season -> SEASON_CODES index. */
export function encodeSeason(season: Season): number {
  return codeOf(SEASON_CODES, season)
}

/** SEASON_CODES index -> season; undefined for an unknown code. Never throws. */
export function decodeSeason(code: number): Season | undefined {
  return entryAt(SEASON_CODES, code)
}

/** Facing -> FACING_CODES index. */
export function encodeFacing(facing: Facing): number {
  return codeOf(FACING_CODES, facing)
}

/** FACING_CODES index -> facing; undefined for an unknown code. Never throws. */
export function decodeFacing(code: number): Facing | undefined {
  return entryAt(FACING_CODES, code)
}

/** An object code is `kind * OBJECT_KIND_STEP + hp` (clearing.md rule 12.4a). */
const OBJECT_KIND_STEP = 16

/** Mark -> wire code; 0 for a cleared tile. */
export function encodeObject(mark: FieldObject | null): number {
  return mark === null ? 0 : codeOf(OBJECT_CODES, mark.kind) * OBJECT_KIND_STEP + mark.hp
}

/** Wire code -> mark; null (cleared) for 0 and for any code that no object has, such as hits above the kind's. Never throws. */
export function decodeObject(code: number): FieldObject | null {
  const kind = entryAt(OBJECT_CODES, Math.floor(code / OBJECT_KIND_STEP))
  const hp = code % OBJECT_KIND_STEP
  return kind && Number.isInteger(hp) && hp >= 1 && hp <= OBJECTS[kind].hp ? { kind, hp } : null
}

/** Rarity -> wire code, its position in RARITIES; 0 for absent, because `common` is never written. */
export function encodeRarity(rarity: Rarity | undefined): number {
  return rarity === undefined ? 0 : RARITIES.indexOf(rarity)
}

/** Wire code -> rarity; undefined (absent, so common) for 0 and for any unknown code. Never throws. */
export function decodeRarity(code: number): Rarity | undefined {
  return code === 0 ? undefined : entryAt(RARITIES, code)
}

/** Waiting product of an animal -> wire code: 0 for none, else 1 + its position in RARITIES (stock.md rule 12.3). */
export function encodeProduct(product: Rarity | null): number {
  return product === null ? 0 : 1 + RARITIES.indexOf(product)
}

/** Wire code -> waiting product; null for 0 and for any unknown code. Never throws. */
export function decodeProduct(code: number): Rarity | null {
  return entryAt(RARITIES, code - 1) ?? null
}
