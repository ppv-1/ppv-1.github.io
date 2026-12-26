// Small primitives shared by every module: id and range guards, player lookup, own-key writes, reach test, record copy.
// Depends on: constants, rarity (rarityOf, withRarity).
import { CROPS, FISH, MACHINES, MAP_H, MAP_W, MAX_TALLY, PRODUCTS, REACH, SPECIES, TREES, UNITS_PER_TILE, UPGRADE_PRICES } from './constants.ts'
import { rarityOf, withRarity } from './rarity.ts'
import type {
  CompostKind,
  CrateId,
  CropId,
  DecorId,
  Facing,
  FarmState,
  FishId,
  ItemId,
  ItemStack,
  MachineId,
  MaterialId,
  Player,
  PlayerRecord,
  ProduceId,
  ProductId,
  RawId,
  SaplingId,
  SeedId,
  ShopCropId,
  ShopItemId,
  SpeciesId,
  StockItemId,
  StockProductId,
  Tally,
  TileXY,
  ToolId,
  TreeId,
  UpgradeLine,
} from './types.ts'

/** Every crop id, in rule-9 table order (the key order of CROPS). */
export const CROP_IDS: readonly CropId[] = Object.keys(CROPS) as CropId[]

/** The crops whose seeds the shop sells, in table order. The others are the pack and the wild crops. */
export const SHOP_CROP_IDS: readonly ShopCropId[] = CROP_IDS.filter((c): c is ShopCropId => CROPS[c].seedPrice !== null)

/** Every upgrade line, in the order of UPGRADE_PRICES. */
export const UPGRADE_LINES: readonly UpgradeLine[] = Object.keys(UPGRADE_PRICES) as UpgradeLine[]

/** Every tool. */
export const TOOL_IDS: readonly ToolId[] = ['hoe', 'wateringCan', 'tanglehook', 'rubblemaul', 'withyRod']

/** Every material (clearing.md rule 5). */
export const MATERIAL_IDS: readonly MaterialId[] = ['wood', 'stone', 'fibre']

/** Every seed id, in rule-9 table order. */
export const SEED_IDS: readonly SeedId[] = CROP_IDS.map((c) => seedOf(c))

/** Every species, in the order of stock.md rule 3.1. */
export const SPECIES_IDS: readonly SpeciesId[] = Object.keys(SPECIES) as SpeciesId[]

/** Every orchard tree, in the order of stock.md rule 6.1. Also every fruit id. */
export const TREE_IDS: readonly TreeId[] = Object.keys(TREES) as TreeId[]

/** Every animal product, in the order of SPECIES. */
export const STOCK_PRODUCT_IDS: readonly StockProductId[] = SPECIES_IDS.map((s) => SPECIES[s].product)

/** Every fence, gate and slab, in the order of stock.md rule 1.1. */
export const DECOR_IDS: readonly DecorId[] = ['railFence', 'fieldGate', 'paver']

/** Every fish, in the order of pantry.md rule 4.3. */
export const FISH_IDS: readonly FishId[] = Object.keys(FISH) as FishId[]

/** Every machine, in the order of pantry.md rule 6.1. */
export const MACHINE_IDS: readonly MachineId[] = Object.keys(MACHINES) as MachineId[]

/** Largest u32, the range of `seed` and `rng`. */
export const U32_MAX = 0xffffffff

/** A safe integer in lo..hi inclusive. */
export function isIntIn(value: unknown, lo: number, hi: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= lo && value <= hi
}

/**
 * Writes an own enumerable key. Ids are arbitrary strings, and a plain assignment with the key '__proto__' would
 * replace the prototype instead of adding an entry.
 */
export function setOwn<V>(record: Record<string, V>, key: string, value: V): void {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true })
}

/** The present player with this id, or null. Own keys only: an id like `'constructor'` must not hit the prototype. */
export function getPlayer(state: FarmState, playerId: string): Player | null {
  return Object.hasOwn(state.players, playerId) ? (state.players[playerId] ?? null) : null
}

/** The absent record with this id, or null. Reads only. */
export function getAbsent(state: FarmState, playerId: string): PlayerRecord | null {
  return Object.hasOwn(state.absent, playerId) ? (state.absent[playerId] ?? null) : null
}

/** Keys in ascending UTF-16 code-unit order (rule 18.5); the default sort compares code units. */
export function sortedKeys(record: object): string[] {
  const keys = Object.keys(record)
  return keys.length > 1 ? keys.sort() : keys // a solo walk asks on every tick
}

/** Plot indices in ascending numeric order (rule 18.5). */
export function sortedPlotIndices(state: FarmState): number[] {
  return Object.keys(state.plots)
    .map(Number)
    .sort((a, b) => a - b)
}

/**
 * The first two checks most intents share (rule 15.2): `unknownPlayer` if the id is not present, else `asleep`
 * if the player sleeps, else null. Not for `join`, `leave` or `wake`, whose rows differ.
 */
export function checkAwakeActor(state: FarmState, playerId: string): 'unknownPlayer' | 'asleep' | null {
  const player = getPlayer(state, playerId)
  if (player === null) return 'unknownPlayer'
  return player.asleep ? 'asleep' : null
}

/** Tile under a point in units: (floor(x / UNITS_PER_TILE), floor(y / UNITS_PER_TILE)). */
export function tileOfPoint(x: number, y: number): TileXY {
  return { x: Math.floor(x / UNITS_PER_TILE), y: Math.floor(y / UNITS_PER_TILE) }
}

/** Unit offset of each facing; y grows downwards. */
export const FACING_OFFSET: Readonly<Record<Facing, TileXY>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/** Rule 6.1: a player between two tile centres. A step always runs along `facing`, so only that axis is read. */
export function isStepping(player: Player): boolean {
  const along = player.facing === 'left' || player.facing === 'right' ? player.x : player.y
  return along % UNITS_PER_TILE !== UNITS_PER_TILE / 2
}

/** Rule 6.2: the tile the player stands on, or while stepping the tile of the next centre along `facing`. Pure. */
export function claimedTile(player: Player): TileXY {
  const tile = tileOfPoint(player.x, player.y)
  const half = UNITS_PER_TILE / 2
  const d = FACING_OFFSET[player.facing]
  // How far the feet are past the centre of the tile under them, in the facing direction.
  const past = (player.x - tile.x * UNITS_PER_TILE - half) * d.x + (player.y - tile.y * UNITS_PER_TILE - half) * d.y
  if (past > 0) {
    tile.x += d.x
    tile.y += d.y
  }
  return tile
}

/** True if (tx, ty) lies inside the map. */
export function inMap(tx: number, ty: number): boolean {
  return Number.isInteger(tx) && Number.isInteger(ty) && tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H
}

/** Rule 7: (tx, ty) is within Chebyshev distance REACH of the player's claimed tile. Does not check the map bounds. */
export function playerInReach(player: Player, tx: number, ty: number): boolean {
  const p = claimedTile(player)
  return Math.max(Math.abs(tx - p.x), Math.abs(ty - p.y)) <= REACH
}

/** A new stack with the same item, count and rarity; unknown fields dropped. Pure. */
export function copyStack(stack: ItemStack): ItemStack {
  return withRarity({ item: stack.item, count: stack.count }, rarityOf(stack))
}

/** Deep copy of the PlayerRecord fields of a record or a present player (transient fields dropped). */
export function copyRecord(record: PlayerRecord): PlayerRecord {
  return {
    id: record.id,
    name: record.name,
    inventory: record.inventory.map((s) => (s === null ? null : copyStack(s))),
    selectedSlot: record.selectedSlot,
    energy: record.energy,
    today: copyTally(record.today),
    thisSeason: copyTally(record.thisSeason),
    casts: record.casts,
    thisYear: copyTally(record.thisYear),
    coat: record.coat,
  }
}

/** A new tally of zeros. */
export function zeroTally(): Tally {
  return { earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }
}

/** A new object with the tally fields only. Pure. */
function copyTally(tally: Tally): Tally {
  const { earned, tilled, planted, watered, harvested, cleared, tended, collected, fished, made } = tally
  return { earned, tilled, planted, watered, harvested, cleared, tended, collected, fished, made }
}

/** almanac.md rule 6.1: adds `amount` to one field of all three tallies, capped at MAX_TALLY. MUTATES `record`. */
export function addTally(record: PlayerRecord, field: keyof Tally, amount: number): void {
  for (const tally of [record.today, record.thisSeason, record.thisYear]) tally[field] = Math.min(MAX_TALLY, tally[field] + amount)
}

/** Seed item of a crop: 'dewbulb' gives 'dewbulbSeed'. */
export function seedOf(crop: CropId): SeedId {
  return `${crop}Seed`
}

/** Crop of a seed item: 'dewbulbSeed' gives 'dewbulb'. */
export function cropOfSeed(seed: SeedId): CropId {
  return seed.slice(0, -'Seed'.length) as CropId
}

/** Runtime guard: a crop id. What can be sold is `isProduceId`. */
export function isCropId(value: unknown): value is CropId {
  return typeof value === 'string' && (CROP_IDS as readonly string[]).includes(value)
}

/** Runtime guard: a fruit, which is also the id of its tree. */
export function isTreeId(value: unknown): value is TreeId {
  return typeof value === 'string' && (TREE_IDS as readonly string[]).includes(value)
}

/** Runtime guard: an animal product. */
export function isStockProductId(value: unknown): value is StockProductId {
  return typeof value === 'string' && (STOCK_PRODUCT_IDS as readonly string[]).includes(value)
}

/** Runtime guard: a fish. */
export function isFishId(value: unknown): value is FishId {
  return typeof value === 'string' && Object.hasOwn(FISH, value)
}

/** Runtime guard: a machine, as an item or as a placed thing. */
export function isMachineId(value: unknown): value is MachineId {
  return typeof value === 'string' && Object.hasOwn(MACHINES, value)
}

/** Runtime guard: something a machine makes. */
export function isProductId(value: unknown): value is ProductId {
  return typeof value === 'string' && Object.hasOwn(PRODUCTS, value)
}

/** Runtime guard: something a machine can take. Which machine: `productOf`. */
export function isRawId(value: unknown): value is RawId {
  return isCropId(value) || isStockProductId(value) || isTreeId(value) || isFishId(value)
}

/** Runtime guard: what ships, sells and may have a rarity (stock.md rule 5.2). */
export function isProduceId(value: unknown): value is ProduceId {
  return isRawId(value) || isProductId(value)
}

/** pantry.md rules 6.1 and 6.8: what this machine makes of one `item`, or null when it does not take it. Pure. */
export function productOf(machine: MachineId, item: ItemId): ProductId | null {
  const id = `${item}${MACHINES[machine].suffix}`
  return isProductId(id) ? id : null
}

/** The species in a crate, or null for any other item. */
export function speciesOfCrate(item: unknown): SpeciesId | null {
  return SPECIES_IDS.find((s) => item === (`${s}Crate` satisfies CrateId)) ?? null
}

/** The tree of a sapling, or null for any other item. */
export function treeOfSapling(item: unknown): TreeId | null {
  return TREE_IDS.find((t) => item === (`${t}Sapling` satisfies SaplingId)) ?? null
}

/** The kind of a compost item, or null for any other item. */
export function compostOf(item: unknown): CompostKind | null {
  return item === 'richCompost' ? 'rich' : item === 'quickCompost' ? 'quick' : null
}

/** Runtime guard: a fence, gate or slab. */
export function isDecorId(value: unknown): value is DecorId {
  return typeof value === 'string' && (DECOR_IDS as readonly string[]).includes(value)
}

/** Runtime guard: an item the Stock update sells. */
export function isStockItemId(value: unknown): value is StockItemId {
  return value === 'pen' || value === 'feedMix' || speciesOfCrate(value) !== null || treeOfSapling(value) !== null || compostOf(value) !== null || isDecorId(value)
}

/** Runtime guard: a tool id. */
export function isToolId(value: unknown): value is ToolId {
  return typeof value === 'string' && (TOOL_IDS as readonly string[]).includes(value)
}

/** Runtime guard: a seed id. */
export function isSeedId(value: unknown): value is SeedId {
  return typeof value === 'string' && (SEED_IDS as readonly string[]).includes(value)
}

/** Runtime guard: what `buy` may name. What the shop does not sell today passes too; it refuses that as `notInStock`. */
export function isShopItemId(value: unknown): value is ShopItemId {
  return value === 'channel' || value === 'chest' || isSeedId(value) || isStockItemId(value) || value === 'withyRod' || isMachineId(value)
}

/** Runtime guard: a material id. */
export function isMaterialId(value: unknown): value is MaterialId {
  return typeof value === 'string' && (MATERIAL_IDS as readonly string[]).includes(value)
}

/** Runtime guard: any item id. */
export function isItemId(value: unknown): value is ItemId {
  return isToolId(value) || isShopItemId(value) || isProduceId(value) || isMaterialId(value)
}
