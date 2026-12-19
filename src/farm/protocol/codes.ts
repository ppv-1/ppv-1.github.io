// Wire code tables (specs/farm/sync.md rule 5). Index = code; index 0 of items and crops is null.
import { PACK_PRICES, RARITIES } from '../engine/index.ts'
import type { CropId, Facing, ItemId, PackSize, Rarity, Season } from '../engine/index.ts'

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
]

/** Code -> season, in SEASONS order. */
export const SEASON_CODES: readonly Season[] = ['spring', 'summer', 'autumn', 'winter']

/** Code -> facing. Default schema facing is 1 (down). */
export const FACING_CODES: readonly Facing[] = ['up', 'down', 'left', 'right']

/** Pack sizes, ascending. */
export const PACK_SIZES = Object.keys(PACK_PRICES).map(Number) as readonly PackSize[]

/** Index of `value` in a code table; -1 only for a value outside its type. */
function codeOf<V>(table: readonly V[], value: V): number {
  return table.indexOf(value)
}

/** Table entry at `code`, or undefined for anything that is not a valid index. Never throws. */
function entryAt<V>(table: readonly V[], code: number): V | undefined {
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


/** Rarity -> wire code, its position in RARITIES; 0 for absent, because `common` is never written. */
export function encodeRarity(rarity: Rarity | undefined): number {
  return rarity === undefined ? 0 : RARITIES.indexOf(rarity)
}

/** Wire code -> rarity; undefined (absent, so common) for 0 and for any unknown code. Never throws. */
export function decodeRarity(code: number): Rarity | undefined {
  return code === 0 ? undefined : entryAt(RARITIES, code)
}
