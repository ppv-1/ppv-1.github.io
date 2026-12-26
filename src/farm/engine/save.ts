// Save, load, validation and migration (specs/farm/game.md rule 17). Owner: Group B, task FE11.
// Depends on: constants, common (id and range guards, U32_MAX, copyRecord, getPlayer, getAbsent, setOwn), map
// (tileAt for plot keys), crops (cropDef, growsIn, isRipe), inventory (maxStackOf), settings,
// board (boardOf, progressLength), channels (canHoldChannel), caches (cacheAt), clock (farmMinute), fixtures (penCover, machineLimit), rarity,
// skills (baseEnergy, maxEnergy), year-goals (currentGoals).
import { boardOf, progressLength } from './board.ts'
import { cacheAt } from './caches.ts'
import { canHoldChannel } from './channels.ts'
import { farmMinute } from './clock.ts'
import {
  copyRecord,
  copyStack,
  getAbsent,
  getPlayer,
  isCropId,
  isDecorId,
  isIntIn,
  isItemId,
  isMachineId,
  isProduceId,
  isRawId,
  isToolId,
  isTreeId,
  MACHINE_IDS,
  productOf,
  setOwn,
  SPECIES_IDS,
  U32_MAX,
  UPGRADE_LINES,
  zeroTally,
} from './common.ts'
import {
  CHEST_SLOTS,
  COAT_COLOURS,
  ENERGY_SLACK,
  FIRST_YEAR,
  GOALS_PER_YEAR,
  HAPPY_MAX,
  HOTBAR_SLOTS,
  HOUSE_COLOURS,
  INVENTORY_SLOTS,
  MACHINES,
  MAP_H,
  MAP_W,
  MAX_BIN_COUNT,
  MAX_CASTS,
  MAX_CHESTS,
  MAX_GOLD,
  MAX_LOG_COUNT,
  MAX_NAME_LENGTH,
  MAX_PACK_DRAWS,
  MAX_PENS,
  MAX_PLAYER_ID_LENGTH,
  MAX_PLAYERS,
  MAX_RIBBONS,
  MAX_STAMPS,
  MAX_TALLY,
  MAX_TIME,
  MAX_TREES,
  MAX_UPGRADE_LEVEL,
  MAX_YEAR,
  OBJECTS,
  PEN_ANIMALS,
  RARITIES,
  SAVE_MIGRATIONS,
  SAVE_VERSION,
  SEASONS,
  SETTING_VALUES,
  SKILL_LEVELS,
  SKILL_LINES,
  TICK_MS,
  TREE_FRUIT_DAYS,
  TREE_GROWTH_DAYS,
  TROUGH_MAX,
} from './constants.ts'
import { cropDef, growsIn, isRipe } from './crops.ts'
import { machineLimit, penCover, placedMachines } from './fixtures.ts'
import { maxStackOf } from './inventory.ts'
import { tileAt } from './map.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { copySettings, isWorldSettings, msPerDay } from './settings.ts'
import { baseEnergy, maxEnergy } from './skills.ts'
import type {
  Animal,
  CompostKind,
  CropState,
  DecorId,
  FarmSave,
  FarmState,
  FieldObject,
  GoalsState,
  HouseColour,
  InventorySlot,
  ItemStack,
  Machine,
  MachineId,
  MachineLoad,
  ObjectKind,
  OrchardTree,
  OrdersState,
  Pen,
  PlayerRecord,
  Plot,
  Rarity,
  SaveMigration,
  Season,
  SkillLine,
  SpeciesId,
  Tally,
} from './types.ts'
import { currentGoals } from './year-goals.ts'

/** A non-null, non-array object whose prototype is Object.prototype or null (what JSON.parse makes). */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** A string of lo..hi UTF-16 code units. */
function isStringIn(value: unknown, lo: number, hi: number): value is string {
  return typeof value === 'string' && value.length >= lo && value.length <= hi
}

function isSeason(value: unknown): value is Season {
  return typeof value === 'string' && (SEASONS as readonly string[]).includes(value)
}

/** An own data property of `obj`, or undefined when missing (never reads the prototype chain). */
function field(obj: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined
}

/** almanac.md rule 10.3: absent, or a listed rarity above common on something that may have one. */
function isRarityField(value: unknown, allowed: boolean): value is Rarity | undefined {
  return value === undefined || (allowed && value !== 'common' && (RARITIES as readonly unknown[]).includes(value))
}

/** A plain object whose own value for every key is an integer lo..hi. */
function hasInts(value: unknown, keys: readonly string[], lo: number, hi: number): value is Record<string, number> {
  return isPlainObject(value) && keys.every((key) => isIntIn(field(value, key), lo, hi))
}

const TALLY_FIELDS: readonly string[] = Object.keys(zeroTally())

function isTally(value: unknown): value is Tally {
  return hasInts(value, TALLY_FIELDS, 0, MAX_TALLY)
}

function isSlot(value: unknown): value is InventorySlot {
  if (value === null) return true
  if (!isPlainObject(value)) return false
  const item = field(value, 'item')
  if (!isItemId(item) || !isIntIn(field(value, 'count'), 1, maxStackOf(item))) return false
  return isRarityField(field(value, 'rarity'), isProduceId(item))
}

function isRecordUnsafe(value: unknown, energyLimit: number): value is PlayerRecord {
  if (!isPlainObject(value)) return false
  if (!isStringIn(field(value, 'id'), 1, MAX_PLAYER_ID_LENGTH)) return false
  if (!isStringIn(field(value, 'name'), 1, MAX_NAME_LENGTH)) return false
  const inventory = field(value, 'inventory')
  if (!Array.isArray(inventory) || inventory.length !== INVENTORY_SLOTS) return false
  // An index loop, not `every`, so holes in a sparse array are read as undefined and rejected.
  for (let i = 0; i < inventory.length; i++) if (!isSlot(inventory[i])) return false
  if (!isIntIn(field(value, 'selectedSlot'), 0, HOTBAR_SLOTS - 1)) return false
  if (!isTally(field(value, 'today')) || !isTally(field(value, 'thisSeason')) || !isTally(field(value, 'thisYear'))) return false
  if (!(COAT_COLOURS as readonly unknown[]).includes(field(value, 'coat'))) return false
  return isIntIn(field(value, 'energy'), 0, energyLimit) && isIntIn(field(value, 'casts'), 0, MAX_CASTS)
}

/** The most energy a record of any farm may have (ledger.md rule 9.6). */
const MAX_RECORD_ENERGY = Math.max(...SETTING_VALUES.energy) + ENERGY_SLACK
/** ledger.md rule 9.3a: XP above this is refused, XP above the last skill level is only cut. It is the most the wire holds. */
const MAX_SAVED_XP = 65535

/**
 * Rule 17.2 `isPlayerRecord`: a plain object with `id` string of 1..MAX_PLAYER_ID_LENGTH code units, `name` 1..
 * MAX_NAME_LENGTH, `inventory` an array of exactly INVENTORY_SLOTS entries each null or `{ item: ItemId,
 * count: integer 1..maxStackOf(item) }` (plus `rarity` above common on produce),
 * `selectedSlot` integer 0..HOTBAR_SLOTS-1, `energy` integer 0..MAX_RECORD_ENERGY (a join cuts it to the farm's own),
 * `today`, `thisSeason` and `thisYear` tallies, `casts` integer 0..MAX_CASTS, `coat` a listed coat. Extra fields are allowed (ignored). Never throws. Also used by intents.isIntent for
 * `join.record`.
 */
export function isPlayerRecord(value: unknown): value is PlayerRecord {
  try {
    return isRecordUnsafe(value, MAX_RECORD_ENERGY)
  } catch {
    // A hostile getter or proxy: not a record.
    return false
  }
}

/**
 * Rule 19: deep copy of the PlayerRecord fields (common.copyRecord) of the present player with this id, else of
 * the absent record, else null. Reads only.
 */
export function playerRecord(state: FarmState, playerId: string): PlayerRecord | null {
  const record = getPlayer(state, playerId) ?? getAbsent(state, playerId)
  return record === null ? null : copyRecord(record)
}

function copyPlot(plot: Plot): Plot {
  const { watered, crop, compost } = plot
  const rest = compost === undefined ? { watered } : { watered, compost }
  if (crop === null) return { ...rest, crop: null }
  return { ...rest, crop: withRarity({ kind: crop.kind, days: crop.days, withered: crop.withered }, rarityOf(crop)) }
}

/**
 * Rule 17.1: `{ version: SAVE_VERSION, seed, time, clockMs, year, season, day, gold, rng, plots, bin, players }`
 * and the almanac.md rule-10, clearing.md rule-11, stock.md rule-11, pantry.md rule-9 and ledger.md rule-9 fields, with deep copies, and `players` = the record fields of
 * every present player and every absent record, ascending by id. Exactly these keys; plain JSON. Reads only.
 */
export function toSave(state: FarmState): FarmSave {
  const plots: Record<string, Plot> = {}
  for (const index of Object.keys(state.plots).map(Number).sort((a, b) => a - b)) {
    const plot = state.plots[String(index)]
    if (plot !== undefined) plots[String(index)] = copyPlot(plot)
  }
  const ids = [...new Set([...Object.keys(state.players), ...Object.keys(state.absent)])].sort()
  const players: PlayerRecord[] = []
  for (const id of ids) {
    const record = playerRecord(state, id)
    if (record !== null) players.push(record)
  }
  return {
    version: SAVE_VERSION,
    seed: state.seed,
    time: state.time,
    clockMs: state.clockMs,
    year: state.year,
    season: state.season,
    day: state.day,
    gold: state.gold,
    rng: state.rng,
    plots,
    bin: state.bin.map(copyStack),
    players,
    settings: copySettings(state.settings),
    upgrades: { ...state.upgrades },
    channels: [...state.channels],
    orders: { size: state.orders.size, progress: [...state.orders.progress], animals: state.orders.animals, extras: { ...state.orders.extras } },
    ribbons: { ...state.ribbons },
    packDraws: state.packDraws,
    packBought: state.packBought,
    objects: Object.fromEntries(Object.entries(state.objects).map(([tile, o]) => [tile, o === null ? null : { kind: o.kind, hp: o.hp }])),
    chests: Object.fromEntries(Object.entries(state.chests).map(([tile, slots]) => [tile, slots.map((s) => (s === null ? null : copyStack(s)))])),
    clearHome: state.clearHome,
    pens: Object.fromEntries(
      Object.entries(state.pens).map(([tile, { species, trough, animals }]) => [
        tile,
        { species, trough, animals: animals.map(({ happiness, tended, product }) => ({ happiness, tended, product })) },
      ]),
    ),
    trees: Object.fromEntries(Object.entries(state.trees).map(([tile, tree]) => [tile, withRarity({ kind: tree.kind, days: tree.days }, rarityOf(tree))])),
    decor: { ...state.decor },
    machines: Object.fromEntries(
      Object.entries(state.machines).map(([tile, { kind, load }]) => [
        tile,
        { kind, load: load === null ? null : withRarity({ item: load.item, readyAt: load.readyAt }, rarityOf(load)) },
      ]),
    ),
    mostPlayers: state.mostPlayers,
    skills: { ...state.skills },
    log: state.log.map(copyStack),
    goals: { size: state.goals.size, progress: [...state.goals.progress] },
    stamps: state.stamps,
    house: state.house,
  }
}

/** Rule 17.2 to 17.4: `fromSaveWith(value, SAVE_MIGRATIONS)`. Never throws. */
export function fromSave(value: unknown): FarmState | null {
  return fromSaveWith(value, SAVE_MIGRATIONS)
}

/** Deep copy of plain objects and arrays; anything else is kept as is (validation rejects it later). */
function copyJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = []
    for (let i = 0; i < value.length; i++) out.push(copyJson(value[i]))
    return out
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value)) setOwn(out, key, copyJson(value[key]))
    return out
  }
  return value
}

/**
 * The internal migrator with an injectable table (G-AC-52). Returns null unless `value` is a plain object whose
 * `version` is an integer in 1..`migrations.length + 1`; applies `migrations[v - 1]` for v from the save's
 * version up to `migrations.length` in order (any throw gives null), then validates every rule-17.2 field
 * (`validateSave`). The final version must equal `migrations.length + 1`. Never throws; never mutates `value`.
 */
export function fromSaveWith(value: unknown, migrations: readonly SaveMigration[]): FarmState | null {
  try {
    if (!isPlainObject(value)) return null
    const version = field(value, 'version')
    const latest = migrations.length + 1
    if (!isIntIn(version, 1, latest)) return null
    let raw: Record<string, unknown> = value
    if (version < latest) {
      // Migrations may edit their input in place; work on a copy so the caller's value stays untouched.
      const copy = copyJson(value)
      if (!isPlainObject(copy)) return null
      raw = copy
      for (let v = version; v <= migrations.length; v++) {
        const step = migrations[v - 1]
        if (step === undefined) return null
        const next: unknown = step(raw)
        if (!isPlainObject(next)) return null
        raw = next
      }
    }
    if (field(raw, 'version') !== latest) return null
    return validateSave(raw)
  } catch {
    // A throwing migration (or a hostile getter) gives null, never an exception.
    return null
  }
}

/** Rule 17.2 plot key, also of marks and chests: the canonical decimal string of a soil tile index. */
function plotKeyIndex(key: string): number | null {
  const index = Number(key)
  if (!Number.isInteger(index) || index < 0 || index >= MAP_W * MAP_H || String(index) !== key) return null
  return tileAt(index % MAP_W, Math.floor(index / MAP_W)) === 'soil' ? index : null
}

function isCompostField(value: unknown): value is CompostKind | undefined {
  return value === undefined || value === 'rich' || value === 'quick'
}

function parsePlot(value: unknown, season: Season): Plot | null {
  if (!isPlainObject(value)) return null
  const watered = field(value, 'watered')
  if (typeof watered !== 'boolean') return null
  const compost = field(value, 'compost')
  if (!isCompostField(compost)) return null
  const soil = compost === undefined ? { watered } : { watered, compost }
  const crop = field(value, 'crop')
  if (crop === null) return { ...soil, crop: null }
  if (!isPlainObject(crop)) return null
  const kind = field(crop, 'kind')
  const days = field(crop, 'days')
  const withered = field(crop, 'withered')
  if (!isCropId(kind) || typeof withered !== 'boolean') return null
  if (!isIntIn(days, 0, cropDef(kind).growthDays)) return null
  if (!withered && !growsIn(kind, season)) return null
  const state: CropState = { kind, days, withered }
  const rarity = field(crop, 'rarity')
  if (!isRarityField(rarity, isRipe(state))) return null
  return { ...soil, crop: withRarity(state, rarity ?? 'common') }
}

function parsePlots(value: unknown, season: Season): Record<string, Plot> | null {
  if (!isPlainObject(value)) return null
  const entries: { index: number; plot: Plot }[] = []
  for (const key of Object.keys(value)) {
    const index = plotKeyIndex(key)
    if (index === null) return null
    const plot = parsePlot(value[key], season)
    if (plot === null) return null
    entries.push({ index, plot })
  }
  entries.sort((a, b) => a.index - b.index)
  const plots: Record<string, Plot> = {}
  for (const e of entries) plots[String(e.index)] = e.plot
  return plots
}

/** The bin, and the log of ledger.md rule 9.3b: products only, one entry for each item and rarity. */
function parseBin(value: unknown, maxCount: number): ItemStack[] | null {
  if (!Array.isArray(value)) return null
  const bin: ItemStack[] = []
  for (let i = 0; i < value.length; i++) {
    const entry: unknown = value[i]
    if (!isPlainObject(entry)) return null
    const item = field(entry, 'item')
    const count = field(entry, 'count')
    if (!isProduceId(item) || !isIntIn(count, 1, maxCount)) return null
    const rarity = field(entry, 'rarity')
    if (!isRarityField(rarity, true)) return null
    if (bin.some((e) => e.item === item && e.rarity === rarity)) return null
    bin.push(withRarity({ item, count }, rarity ?? 'common'))
  }
  return bin
}

/** almanac.md rule 10.3: strictly ascending tiles that can hold a channel, none of them with a plot. */
function parseChannels(value: unknown, plots: Record<string, Plot>): number[] | null {
  if (!Array.isArray(value)) return null
  const channels: number[] = []
  let previous = -1
  for (let i = 0; i < value.length; i++) {
    const tile: unknown = value[i]
    if (!isIntIn(tile, previous + 1, MAP_W * MAP_H - 1)) return null
    if (!canHoldChannel(tile) || Object.hasOwn(plots, String(tile))) return null
    channels.push(tile)
    previous = tile
  }
  return channels
}

/** clearing.md rule 11.4b: at most MAX_CHESTS on soil without a plot or channel, each with CHEST_SLOTS slots and no tool in them. */
function parseChests(value: unknown, plots: Record<string, Plot>, channels: readonly number[]): Record<string, InventorySlot[]> | null {
  if (!isPlainObject(value) || Object.keys(value).length > MAX_CHESTS) return null
  const chests: Record<string, InventorySlot[]> = {}
  for (const key of Object.keys(value)) {
    const index = plotKeyIndex(key)
    const slots = value[key]
    if (index === null || Object.hasOwn(plots, key) || channels.includes(index)) return null
    if (!Array.isArray(slots) || slots.length !== CHEST_SLOTS) return null
    const copy: InventorySlot[] = []
    for (let i = 0; i < slots.length; i++) {
      const slot: unknown = slots[i]
      if (!isSlot(slot) || (slot !== null && isToolId(slot.item))) return null
      copy.push(slot === null ? null : copyStack(slot))
    }
    chests[key] = copy
  }
  return chests
}

/** clearing.md rule 11.4a: one mark; undefined when it is not valid. A cache only where the farm has one, or an edited save could make seeds. */
function parseMark(value: unknown, seed: number, tile: number): FieldObject | null | undefined {
  if (value === null) return null
  if (!isPlainObject(value)) return undefined
  const kind = field(value, 'kind')
  const hp = field(value, 'hp')
  if (typeof kind !== 'string' || !Object.hasOwn(OBJECTS, kind)) return undefined
  if (!isIntIn(hp, 1, OBJECTS[kind as ObjectKind].hp)) return undefined
  if (kind === 'cache' && cacheAt(seed, tile) === null) return undefined
  return { kind: kind as ObjectKind, hp }
}

/** clearing.md rules 11.4a and 11.4d: every mark must be valid; on a `covered` tile only a null one is kept. */
function parseObjects(value: unknown, seed: number, covered: ReadonlySet<string>): Record<string, FieldObject | null> | null {
  if (!isPlainObject(value)) return null
  const objects: Record<string, FieldObject | null> = {}
  for (const key of Object.keys(value)) {
    const index = plotKeyIndex(key)
    if (index === null) return null
    const mark = parseMark(value[key], seed, index)
    if (mark === undefined) return null
    if (mark === null || !covered.has(key)) objects[key] = mark
  }
  return objects
}

/** stock.md rule 11.4: claims free soil tiles for a fixture; false when one is no soil or in `taken`. MUTATES `taken`. */
function claimTiles(tiles: readonly string[], taken: Set<string>): boolean {
  return tiles.every((key) => {
    if (plotKeyIndex(key) === null || taken.has(key)) return false
    taken.add(key)
    return true
  })
}

function parseAnimal(value: unknown): Animal | null {
  if (!isPlainObject(value)) return null
  const happiness = field(value, 'happiness')
  const tended = field(value, 'tended')
  const product = field(value, 'product')
  if (!isIntIn(happiness, 0, HAPPY_MAX) || typeof tended !== 'boolean') return null
  if (product !== null && !(RARITIES as readonly unknown[]).includes(product)) return null
  return { happiness, tended, product: product as Rarity | null }
}

function parsePen(value: unknown): Pen | null {
  if (!isPlainObject(value)) return null
  const species = field(value, 'species')
  const trough = field(value, 'trough')
  const raw = field(value, 'animals')
  if (species !== null && !(SPECIES_IDS as readonly unknown[]).includes(species)) return null
  if (!isIntIn(trough, 0, TROUGH_MAX) || !Array.isArray(raw) || raw.length > PEN_ANIMALS) return null
  if ((species === null) !== (raw.length === 0)) return null
  const animals: Animal[] = []
  for (let i = 0; i < raw.length; i++) {
    const animal = parseAnimal(raw[i])
    if (animal === null) return null
    animals.push(animal)
  }
  return { species: species as SpeciesId | null, trough, animals }
}

/** stock.md rule 11.4: at most MAX_PENS, all 9 tiles free soil. The map's edge is never soil, so a pen that reaches over it is refused too. */
function parsePens(value: unknown, taken: Set<string>): Record<string, Pen> | null {
  if (!isPlainObject(value) || Object.keys(value).length > MAX_PENS) return null
  const pens: Record<string, Pen> = {}
  for (const key of Object.keys(value)) {
    const index = plotKeyIndex(key)
    const pen = parsePen(value[key])
    if (index === null || pen === null || !claimTiles(penCover(index).map(String), taken)) return null
    pens[key] = pen
  }
  return pens
}

/** stock.md rule 11.4: at most MAX_TREES on free soil; a rarity only on a ripe one. */
function parseTrees(value: unknown, taken: Set<string>): Record<string, OrchardTree> | null {
  if (!isPlainObject(value) || Object.keys(value).length > MAX_TREES) return null
  const trees: Record<string, OrchardTree> = {}
  const ripe = TREE_GROWTH_DAYS + TREE_FRUIT_DAYS
  for (const key of Object.keys(value)) {
    const tree = value[key]
    if (!isPlainObject(tree) || !claimTiles([key], taken)) return null
    const kind = field(tree, 'kind')
    const days = field(tree, 'days')
    const rarity = field(tree, 'rarity')
    if (!isTreeId(kind) || !isIntIn(days, 0, ripe) || !isRarityField(rarity, days === ripe)) return null
    trees[key] = withRarity({ kind, days }, rarity ?? 'common')
  }
  return trees
}

/** stock.md rule 11.4: fences, gates and slabs on free soil. */
function parseDecor(value: unknown, taken: Set<string>): Record<string, DecorId> | null {
  if (!isPlainObject(value)) return null
  const decor: Record<string, DecorId> = {}
  for (const key of Object.keys(value)) {
    const item = value[key]
    if (!isDecorId(item) || !claimTiles([key], taken)) return null
    decor[key] = item
  }
  return decor
}

/**
 * pantry.md rule 9.3a: machines on free soil, no more of a kind than the farm's own limit. A load is an item that the machine takes, done at most one
 * full run after the save's farm minute.
 */
function parseMachines(value: unknown, farm: Parameters<typeof farmMinute>[0] & Pick<FarmState, 'mostPlayers'>, taken: Set<string>): Record<string, Machine> | null {
  if (!isPlainObject(value)) return null
  const machines: Record<string, Machine> = {}
  for (const key of Object.keys(value)) {
    const machine = value[key]
    if (!isPlainObject(machine) || !claimTiles([key], taken)) return null
    const kind = field(machine, 'kind')
    if (!isMachineId(kind)) return null
    const load = parseLoad(field(machine, 'load'), kind, farmMinute(farm) + MACHINES[kind].minutes)
    if (load === undefined) return null
    machines[key] = { kind, load }
  }
  return MACHINE_IDS.every((kind) => placedMachines({ machines }, kind) <= machineLimit(farm)) ? machines : null
}

/** One load, or null for an empty machine; undefined when it is not valid. */
function parseLoad(value: unknown, kind: MachineId, latest: number): MachineLoad | null | undefined {
  if (value === null) return null
  if (!isPlainObject(value)) return undefined
  const item = field(value, 'item')
  const readyAt = field(value, 'readyAt')
  const rarity = field(value, 'rarity')
  if (!isRawId(item) || productOf(kind, item) === null) return undefined
  if (!isIntIn(readyAt, 0, latest) || !isRarityField(rarity, true)) return undefined
  return withRarity({ item, readyAt }, rarity ?? 'common')
}

/**
 * almanac.md rule 10.3: size 1..MAX_PLAYERS. stock.md rule 11.4: `animals` 0..12. pantry.md rule 9.3b: `extras` two booleans, and one entry per order of the board. ledger.md rule 9.4: progress above its order's amount (0 without orders) is
 * cut to it, so a balance change that lowers an amount cannot make a farm unreadable. A cut order counts as done, unpaid:
 * the save does not say whether it was paid before.
 */
function parseOrders(value: unknown, date: Pick<FarmState, 'seed' | 'year' | 'season' | 'settings'>): OrdersState | null {
  if (!isPlainObject(value)) return null
  const size = field(value, 'size')
  const raw = field(value, 'progress')
  const animals = field(value, 'animals')
  const extrasField = field(value, 'extras')
  if (!isIntIn(size, 1, MAX_PLAYERS) || !isIntIn(animals, 0, MAX_PENS * PEN_ANIMALS)) return null
  if (!isPlainObject(extrasField)) return null
  const extras = { catch: field(extrasField, 'catch'), make: field(extrasField, 'make') }
  if (!isExtras(extras)) return null
  if (!Array.isArray(raw) || raw.length !== progressLength({ animals, extras }, date.settings)) return null
  const board = boardOf(date.seed, date.year, date.season, size, date.settings, animals, extras)
  const progress: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const done: unknown = raw[i]
    if (!isIntIn(done, 0, MAX_TALLY)) return null
    progress.push(Math.min(done, board[i]?.amount ?? 0))
  }
  return { size, progress, animals, extras }
}

function isExtras(value: { catch: unknown; make: unknown }): value is OrdersState['extras'] {
  return typeof value.catch === 'boolean' && typeof value.make === 'boolean'
}

/** ledger.md rule 9.3c: progress above its goal's amount (0 without goals) is cut to it, for the reason given at `parseOrders`. */
function parseGoals(value: unknown, farm: Pick<FarmState, 'seed' | 'year' | 'settings'>): GoalsState | null {
  if (!isPlainObject(value)) return null
  const size = field(value, 'size')
  const raw = field(value, 'progress')
  if (!isIntIn(size, 1, MAX_PLAYERS) || !Array.isArray(raw) || raw.length !== GOALS_PER_YEAR) return null
  const progress: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const done: unknown = raw[i]
    if (!isIntIn(done, 0, MAX_TALLY)) return null
    progress.push(done)
  }
  const goals = currentGoals({ ...farm, goals: { size, progress } })
  return { size, progress: progress.map((done, i) => Math.min(done, goals[i]?.amount ?? 0)) }
}

/** ledger.md rules 9.3a to 9.3d. A house colour whose stamps are missing is kept, like a coat. */
function parseLedger(
  raw: Record<string, unknown>,
  farm: Pick<FarmState, 'seed' | 'year' | 'settings'>,
): Pick<FarmState, 'skills' | 'log' | 'goals' | 'stamps' | 'house'> | null {
  const xp = field(raw, 'skills')
  if (!hasInts(xp, SKILL_LINES, 0, MAX_SAVED_XP)) return null
  const cut = (line: SkillLine): number => Math.min(xp[line] ?? 0, Math.max(...SKILL_LEVELS))
  const log = parseBin(field(raw, 'log'), MAX_LOG_COUNT)
  const goals = parseGoals(field(raw, 'goals'), farm)
  const stamps = field(raw, 'stamps')
  const house = field(raw, 'house')
  if (log === null || goals === null || !isIntIn(stamps, 0, MAX_STAMPS)) return null
  if (!(HOUSE_COLOURS as readonly unknown[]).includes(house)) return null
  return {
    skills: { field: cut('field'), stock: cut('stock'), water: cut('water'), workshop: cut('workshop') },
    log,
    goals,
    stamps,
    house: house as HouseColour,
  }
}

/** ledger.md rule 9.3f: energy up to `baseEnergy + ENERGY_SLACK`, then cut to the farm's own maximum. */
function parsePlayers(value: unknown, farm: Pick<FarmState, 'settings' | 'skills' | 'upgrades'>): Record<string, PlayerRecord> | null {
  if (!Array.isArray(value)) return null
  const records: PlayerRecord[] = []
  for (let i = 0; i < value.length; i++) {
    const record: unknown = value[i]
    if (!isRecordUnsafe(record, baseEnergy(farm) + ENERGY_SLACK)) return null
    if (records.some((r) => r.id === record.id)) return null
    records.push({ ...copyRecord(record), energy: Math.min(record.energy, maxEnergy(farm)) })
  }
  records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const absent: Record<string, PlayerRecord> = {}
  for (const r of records) setOwn(absent, r.id, r)
  return absent
}

/**
 * Rule 17.2 field validation of an already-migrated object, version ignored: returns a fresh FarmState with
 * `players = {}` and every record in `absent` (rule 17.3), unknown fields dropped, or null if any field fails.
 * Never throws.
 */
export function validateSave(raw: Record<string, unknown>): FarmState | null {
  try {
    if (!isPlainObject(raw)) return null
    const settingsField = field(raw, 'settings')
    if (!isPlainObject(settingsField) || !isWorldSettings(settingsField)) return null
    const settings = copySettings(settingsField)
    const seed = field(raw, 'seed')
    const rng = field(raw, 'rng')
    const time = field(raw, 'time')
    const clockMs = field(raw, 'clockMs')
    const year = field(raw, 'year')
    const season = field(raw, 'season')
    const day = field(raw, 'day')
    const gold = field(raw, 'gold')
    if (!isIntIn(seed, 0, U32_MAX) || !isIntIn(rng, 0, U32_MAX)) return null
    if (!isIntIn(time, 0, MAX_TIME) || time % TICK_MS !== 0) return null
    if (!isIntIn(clockMs, 0, msPerDay(settings) - TICK_MS) || clockMs % TICK_MS !== 0) return null
    if (!isIntIn(year, FIRST_YEAR, MAX_YEAR)) return null
    if (!isSeason(season)) return null
    if (!isIntIn(day, 1, settings.seasonDays)) return null
    if (!isIntIn(gold, 0, MAX_GOLD)) return null
    const plots = parsePlots(field(raw, 'plots'), season)
    if (plots === null) return null
    const bin = parseBin(field(raw, 'bin'), MAX_BIN_COUNT)
    if (bin === null) return null
    const ledger = parseLedger(raw, { seed, year, settings })
    if (ledger === null) return null
    const upgradesField = field(raw, 'upgrades')
    if (!hasInts(upgradesField, UPGRADE_LINES, 1, MAX_UPGRADE_LEVEL)) return null
    const { hoe, wateringCan, basket, sluice, tanglehook, rubblemaul, energy, withyRod } = upgradesField as FarmState['upgrades']
    const upgrades = { hoe, wateringCan, basket, sluice, tanglehook, rubblemaul, energy, withyRod }
    const absent = parsePlayers(field(raw, 'players'), { settings, skills: ledger.skills, upgrades })
    if (absent === null) return null
    const ribbons = field(raw, 'ribbons')
    if (!hasInts(ribbons, SEASONS, 0, MAX_RIBBONS)) return null
    const { spring, summer, autumn, winter } = ribbons as FarmState['ribbons']
    const channels = parseChannels(field(raw, 'channels'), plots)
    if (channels === null) return null
    const orders = parseOrders(field(raw, 'orders'), { seed, year, season, settings })
    if (orders === null) return null
    const packDraws = field(raw, 'packDraws')
    const packBought = field(raw, 'packBought')
    if (!isIntIn(packDraws, 0, MAX_PACK_DRAWS) || typeof packBought !== 'boolean') return null
    const clearHome = field(raw, 'clearHome')
    if (typeof clearHome !== 'boolean') return null
    const chests = parseChests(field(raw, 'chests'), plots, channels)
    if (chests === null) return null
    // Each kind of fixture adds its tiles, so nothing overlaps. Rule 1.12 (nothing cut off) is not checked: a load must never lose a farm for it.
    const taken = new Set([...Object.keys(plots), ...channels.map(String), ...Object.keys(chests)])
    const pens = parsePens(field(raw, 'pens'), taken)
    if (pens === null) return null
    const trees = parseTrees(field(raw, 'trees'), taken)
    if (trees === null) return null
    const decor = parseDecor(field(raw, 'decor'), taken)
    if (decor === null) return null
    const mostPlayers = field(raw, 'mostPlayers')
    if (!isIntIn(mostPlayers, 1, MAX_PLAYERS)) return null
    const machines = parseMachines(field(raw, 'machines'), { year, season, day, clockMs, settings, mostPlayers }, taken)
    if (machines === null) return null
    const objects = parseObjects(field(raw, 'objects'), seed, taken)
    if (objects === null) return null
    return {
      seed,
      time,
      clockMs,
      year,
      season,
      day,
      gold,
      rng,
      plots,
      bin,
      players: {},
      absent,
      settings,
      upgrades,
      channels,
      orders,
      ribbons: { spring, summer, autumn, winter },
      packDraws,
      packBought,
      objects,
      chests,
      clearHome,
      pens,
      trees,
      decor,
      machines,
      mostPlayers,
      ...ledger,
    }
  } catch {
    // A hostile getter or proxy: not a save.
    return null
  }
}
