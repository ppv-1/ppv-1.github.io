// Engine state <-> synced schema (specs/farm/sync.md rule 7).
import { CHEST_SLOTS, COAT_COLOURS, DEFAULT_SETTINGS, GOALS_PER_YEAR, HOUSE_COLOURS, INVENTORY_SLOTS, UPGRADE_LINES, MAP_H, MAP_W, MAX_PLAYERS, ORDERS_PER_SEASON, SEASONS, SETTING_VALUES, SKILL_LINES, isRawId, zeroTally } from '../engine/index.ts'
import type {
  Axis,
  CropState,
  FarmState,
  InventorySlot,
  ItemStack,
  Machine,
  OrchardTree,
  Pen,
  Player,
  Plot,
  Rarity,
  UpgradeLevel,
  UpgradeLine,
  WorldSettings,
} from '../engine/index.ts'
import {
  COMPOST_CODES,
  DECOR_CODES,
  MACHINE_CODES,
  SPECIES_CODES,
  TREE_CODES,
  codeOf,
  decodeCrop,
  decodeFacing,
  decodeItem,
  decodeObject,
  decodeProduct,
  decodeRarity,
  decodeSeason,
  encodeCrop,
  encodeFacing,
  encodeItem,
  encodeObject,
  encodeProduct,
  encodeRarity,
  encodeSeason,
  entryAt,
} from './codes.ts'
import { BinEntrySchema, ChestSchema, MachineSchema, NO_LINE, PenSchema, PlayerSchema, PlotSchema, TreeSchema } from './schema.ts'
import type { FarmRoomStateType, MachineSchemaType, PenSchemaType, PlayerSchemaType, PlotSchemaType, TreeSchemaType } from './schema.ts'

/** Per-member connection data the engine does not hold. */
export interface MemberMeta {
  connected: boolean
  lastSeq: number
}

/** Room data the engine does not hold. */
export interface RoomMeta {
  hostId: string
  timeScale: number
  members: Readonly<Record<string, MemberMeta>>
}

/** One present player as the lobby and HUD list it. */
export interface RoomMember {
  id: string
  name: string
  connected: boolean
  isHost: boolean
}

/** Meta of a player the room has no member entry for (rule 7.1). */
const DEFAULT_MEMBER: MemberMeta = { connected: true, lastSeq: 0 }

/** The scalar fields shared by the engine and a schema object, written only when they differ. */
type Writable<T> = { -readonly [K in keyof T]: T[K] }

/** Assigns `target[key] = value` only when it differs, so an unchanged field records no change. */
function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): void {
  if (target[key] !== value) (target as Writable<T>)[key] = value
}

/** The slice of ArraySchema that syncArray uses. */
interface SchemaArray {
  length: number
  [i: number]: number
  push(value: number): unknown
  splice(start: number): unknown
}

/** Makes `target` hold exactly `values`, assigning only the entries that differ. */
function syncArray(target: SchemaArray, values: readonly number[]): void {
  values.forEach((value, i) => {
    if (i >= target.length) target.push(value)
    else if (target[i] !== value) target[i] = value
  })
  if (target.length > values.length) target.splice(values.length)
}

/** Makes `target` hold exactly `stacks` (the bin or the log), replacing only the entries that differ. */
function syncStacks(target: FarmRoomStateType['bin'], stacks: readonly ItemStack[]): void {
  stacks.forEach((stack, i) => {
    const fields = { item: encodeItem(stack.item), count: stack.count, rarity: encodeRarity(stack.rarity) }
    const entry = i < target.length ? target[i] : undefined
    if (entry === undefined) target.push(new BinEntrySchema(fields))
    else if (entry.item !== fields.item || entry.count !== fields.count || entry.rarity !== fields.rarity) {
      target[i] = new BinEntrySchema(fields)
    }
  })
  if (target.length > stacks.length) target.splice(stacks.length)
}

const SETTING_KEYS = Object.keys(SETTING_VALUES) as (keyof WorldSettings)[]

/** Bits of `orderExtras` (pantry.md rule 10.4). */
const EXTRA_CATCH = 1
const EXTRA_MAKE = 2

/** Writes one plot. A plot without a crop syncs crop 0, days 0, withered false, rarity 0. */
function writePlot(plot: Plot, target: PlotSchemaType): void {
  put(target, 'watered', plot.watered)
  put(target, 'crop', encodeCrop(plot.crop === null ? null : plot.crop.kind))
  put(target, 'days', plot.crop === null ? 0 : plot.crop.days)
  put(target, 'withered', plot.crop === null ? false : plot.crop.withered)
  put(target, 'rarity', plot.crop === null ? 0 : encodeRarity(plot.crop.rarity))
  put(target, 'compost', codeOf(COMPOST_CODES, plot.compost ?? null))
}

function writePen(pen: Pen, target: PenSchemaType): void {
  put(target, 'species', codeOf(SPECIES_CODES, pen.species))
  put(target, 'trough', pen.trough)
  syncArray(target.happiness, pen.animals.map((animal) => animal.happiness))
  syncArray(target.tended, pen.animals.map((animal) => Number(animal.tended)))
  syncArray(target.product, pen.animals.map((animal) => encodeProduct(animal.product)))
}

function writeTree(tree: OrchardTree, target: TreeSchemaType): void {
  put(target, 'kind', codeOf(TREE_CODES, tree.kind))
  put(target, 'days', tree.days)
  put(target, 'rarity', encodeRarity(tree.rarity))
}

function writeMachine({ kind, load }: Machine, target: MachineSchemaType): void {
  put(target, 'kind', codeOf(MACHINE_CODES, kind))
  put(target, 'item', encodeItem(load?.item ?? null))
  put(target, 'rarity', encodeRarity(load?.rarity))
  put(target, 'readyAt', load?.readyAt ?? 0)
}

/** Writes a bag or a chest into its three arrays, each exactly `size` long. */
function writeSlots(source: readonly InventorySlot[], size: number, item: SchemaArray, count: SchemaArray, rarity: SchemaArray): void {
  const slots = Array.from({ length: size }, (_, i) => source[i] ?? null)
  syncArray(item, slots.map((slot) => encodeItem(slot === null ? null : slot.item)))
  syncArray(count, slots.map((slot) => (slot === null ? 0 : slot.count)))
  syncArray(rarity, slots.map((slot) => (slot === null ? 0 : encodeRarity(slot.rarity))))
}

/** Writes one present player, its inventory arrays (exactly INVENTORY_SLOTS long) and its member meta. */
function writePlayer(player: Player, member: MemberMeta, target: PlayerSchemaType): void {
  put(target, 'name', player.name)
  put(target, 'x', player.x)
  put(target, 'y', player.y)
  put(target, 'facing', encodeFacing(player.facing))
  put(target, 'moveX', player.moveX)
  put(target, 'moveY', player.moveY)
  put(target, 'run', player.run)
  put(target, 'asleep', player.asleep)
  put(target, 'energy', player.energy)
  put(target, 'selectedSlot', player.selectedSlot)
  put(target, 'spawnIndex', player.spawnIndex)
  writeSlots(player.inventory, INVENTORY_SLOTS, target.invItem, target.invCount, target.invRarity)
  put(target, 'lineX', player.line?.tx ?? NO_LINE)
  put(target, 'lineY', player.line?.ty ?? 0)
  put(target, 'biteAt', player.line?.biteAt ?? 0)
  put(target, 'coat', codeOf(COAT_COLOURS, player.coat))
  put(target, 'connected', member.connected)
  put(target, 'lastSeq', member.lastSeq)
}

/**
 * Rule 7.1. Writes `state` and `meta` into `target`, assigning a field only when it differs; adds
 * and deletes plot, object, chest, fixture and player entries to match; replaces differing bin and log entries, then trims or extends.
 * A player missing from meta.members gets connected true, lastSeq 0.
 */
export function applyToSchema(state: FarmState, meta: RoomMeta, target: FarmRoomStateType): void {
  put(target, 'seed', state.seed)
  put(target, 'time', state.time)
  put(target, 'clockMs', state.clockMs)
  put(target, 'year', state.year)
  put(target, 'season', encodeSeason(state.season))
  put(target, 'day', state.day)
  put(target, 'gold', state.gold)
  put(target, 'timeScale', meta.timeScale)
  put(target, 'hostId', meta.hostId)
  put(target, 'orderSize', state.orders.size)
  put(target, 'orderAnimals', state.orders.animals)
  put(target, 'orderExtras', (state.orders.extras.catch ? EXTRA_CATCH : 0) | (state.orders.extras.make ? EXTRA_MAKE : 0))
  put(target, 'mostPlayers', state.mostPlayers)
  put(target, 'packDraws', state.packDraws)
  put(target, 'packBought', state.packBought)
  put(target, 'clearHome', state.clearHome)
  syncArray(target.upgrades, UPGRADE_LINES.map((line) => state.upgrades[line]))
  syncArray(target.orderProgress, state.orders.progress)
  syncArray(target.ribbons, SEASONS.map((season) => state.ribbons[season]))
  syncArray(target.settings, SETTING_KEYS.map((key) => (SETTING_VALUES[key] as readonly unknown[]).indexOf(state.settings[key])))
  syncMap(target.channels, Object.fromEntries(state.channels.map((tile) => [String(tile), 1])), () => 1, () => {})

  syncArray(target.skills, SKILL_LINES.map((line) => state.skills[line]))
  put(target, 'goalSize', state.goals.size)
  syncArray(target.goalProgress, state.goals.progress)
  put(target, 'stamps', state.stamps)
  put(target, 'house', codeOf(HOUSE_COLOURS, state.house))
  syncStacks(target.bin, state.bin)
  syncStacks(target.log, state.log)

  syncMap(target.plots, state.plots, () => new PlotSchema(), writePlot)
  syncCodes(target.objects, state.objects, encodeObject)
  syncMap(target.chests, state.chests, () => new ChestSchema(), (slots, entry) =>
    writeSlots(slots, CHEST_SLOTS, entry.item, entry.count, entry.rarity),
  )
  syncMap(target.pens, state.pens, () => new PenSchema(), writePen)
  syncMap(target.trees, state.trees, () => new TreeSchema(), writeTree)
  syncCodes(target.decor, state.decor, (decor) => codeOf(DECOR_CODES, decor))
  syncMap(target.machines, state.machines, () => new MachineSchema(), writeMachine)
  syncMap(
    target.players,
    state.players,
    () => new PlayerSchema(),
    (player, entry) => writePlayer(player, meta.members[player.id] ?? DEFAULT_MEMBER, entry),
  )
}

/** The slice of MapSchema that syncMap uses. */
interface SchemaMap<V> {
  get(key: string): V | undefined
  set(key: string, value: V): unknown
  delete(key: string): boolean
  forEach(callback: (value: V, key: string) => void): void
}

/** Deletes entries whose key is not in `source`. */
function deleteStale<V>(target: SchemaMap<V>, source: Readonly<Record<string, unknown>>): void {
  const stale: string[] = []
  target.forEach((_, key) => {
    if (!Object.hasOwn(source, key)) stale.push(key)
  })
  for (const key of stale) target.delete(key)
}

/** syncMap for a map of plain numbers, which cannot be written in place. */
function syncCodes<S>(target: SchemaMap<number>, source: Readonly<Record<string, S>>, encode: (value: S) => number): void {
  deleteStale(target, source)
  for (const [key, value] of Object.entries(source)) {
    const code = encode(value)
    if (target.get(key) !== code) target.set(key, code)
  }
}

/** Deletes entries whose key is not in `source`, then writes every source value (adding new entries). */
function syncMap<S, V>(
  target: SchemaMap<V>,
  source: Readonly<Record<string, S>>,
  create: () => V,
  write: (value: S, entry: V) => void,
): void {
  deleteStale(target, source)
  for (const [key, value] of Object.entries(source)) {
    const existing = target.get(key)
    if (existing !== undefined) {
      write(value, existing)
    } else {
      // Fill before set so the new entry's first patch already carries its fields.
      const entry = create()
      write(value, entry)
      target.set(key, entry)
    }
  }
}

/** An integer from a decoded field; anything else (undefined from a missing default, NaN) is 0. */
function int(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0
}

/** A number of players, 1..MAX_PLAYERS. */
function clampPlayers(v: unknown): number {
  return Math.min(MAX_PLAYERS, Math.max(1, int(v)))
}

/** An upgrade level 1..3; a wire value outside it reads as level 1. */
function readLevel(v: unknown): UpgradeLevel {
  return v === 2 || v === 3 ? v : 1
}

/** -1, 0 or 1; anything else is 0. */
function axis(v: unknown): Axis {
  return v === -1 || v === 1 ? v : 0
}

/** `{ rarity }` for a wire code above common, else `{}`: 'common' is never written (types.ts). */
function rarityKey(code: unknown): { rarity?: Rarity } {
  const rarity = decodeRarity(int(code))
  return rarity === undefined ? {} : { rarity }
}

function readPlot(entry: PlotSchemaType): Plot {
  const kind = decodeCrop(int(entry.crop))
  const crop: CropState | null =
    kind === null || kind === undefined
      ? null
      : { kind, days: int(entry.days), withered: entry.withered === true, ...rarityKey(entry.rarity) }
  const compost = entryAt(COMPOST_CODES, int(entry.compost)) ?? null
  return { watered: entry.watered === true, crop, ...(compost === null ? {} : { compost }) }
}

/** An unknown species reads as an empty pen, because `species` is null exactly when there is no animal. */
function readPen(entry: PenSchemaType): Pen {
  const species = entryAt(SPECIES_CODES, int(entry.species)) ?? null
  const animals =
    species === null
      ? []
      : Array.from({ length: entry.happiness.length }, (_, i) => ({
          happiness: int(entry.happiness.at(i)),
          tended: entry.tended.at(i) === 1,
          product: decodeProduct(int(entry.product.at(i))),
        }))
  return { species: animals.length === 0 ? null : species, trough: int(entry.trough), animals }
}

/** Each setting is its wire position in its list; a missing or unknown position reads as the default. */
function readSettings(source: FarmRoomStateType): WorldSettings {
  return Object.fromEntries(
    SETTING_KEYS.map((key, i) => {
      const code = source.settings.at(i)
      const value = typeof code === 'number' ? SETTING_VALUES[key][code] : undefined
      return [key, value ?? DEFAULT_SETTINGS[key]]
    }),
  ) as unknown as WorldSettings
}

/** Tile indices of the channel map, ascending; keys that are not tile indices are dropped. */
function readChannels(source: FarmRoomStateType): number[] {
  const tiles = new Set<number>()
  source.channels.forEach((_, key) => {
    const tile = Number(key)
    if (Number.isInteger(tile) && tile >= 0 && tile < MAP_W * MAP_H) tiles.add(tile)
  })
  return [...tiles].sort((a, b) => a - b)
}

/** The slice of ArraySchema that readSlots uses. */
interface ReadableArray {
  at(i: number): number | undefined
}

/** `size` slots of a bag or a chest from its three arrays; an empty, unknown or missing item code is an empty slot. */
function readSlots(size: number, items: ReadableArray, counts: ReadableArray, rarities: ReadableArray): InventorySlot[] {
  return Array.from({ length: size }, (_, i) => {
    const item = decodeItem(int(items.at(i)))
    return item === null || item === undefined ? null : { item, count: int(counts.at(i)), ...rarityKey(rarities.at(i)) }
  })
}

function readPlayer(id: string, entry: PlayerSchemaType): Player {
  return {
    id,
    name: typeof entry.name === 'string' ? entry.name : '',
    inventory: readSlots(INVENTORY_SLOTS, entry.invItem, entry.invCount, entry.invRarity),
    selectedSlot: int(entry.selectedSlot),
    energy: int(entry.energy),
    x: int(entry.x),
    y: int(entry.y),
    facing: decodeFacing(int(entry.facing)) ?? 'down',
    moveX: axis(entry.moveX),
    moveY: axis(entry.moveY),
    run: entry.run === true,
    asleep: entry.asleep === true,
    spawnIndex: int(entry.spawnIndex),
    line: int(entry.lineX) === NO_LINE ? null : { tx: int(entry.lineX), ty: int(entry.lineY), biteAt: int(entry.biteAt) },
    // Not synced, so a page cannot show a catch before it is made (pantry.md rule 10.5).
    casts: 0,
    today: zeroTally(),
    thisSeason: zeroTally(),
    thisYear: zeroTally(),
    coat: entryAt(COAT_COLOURS, int(entry.coat)) ?? 'own',
  }
}

/** An entry with an unknown or empty item has nothing to show; dropping it keeps the bin and the log well-formed. */
function readStacks(source: FarmRoomStateType['bin']): ItemStack[] {
  const stacks: ItemStack[] = []
  source.forEach((entry) => {
    const item = decodeItem(int(entry.item))
    if (item !== null && item !== undefined) stacks.push({ item, count: int(entry.count), ...rarityKey(entry.rarity) })
  })
  return stacks
}

/**
 * Rule 7.2. A new plain FarmState from the synced state: rng 0, absent {}, unknown codes decoded
 * defensively (slot null, crop null, object cleared, pen and machine empty, tree, decor and machine kind left out, facing 'down', season 'spring', coat 'own', house 'plain').
 */
export function buildFarmState(source: FarmRoomStateType): FarmState {
  const plots: Record<string, Plot> = {}
  source.plots.forEach((entry, key) => {
    plots[key] = readPlot(entry)
  })
  const objects: FarmState['objects'] = {}
  source.objects.forEach((code, key) => {
    objects[key] = decodeObject(int(code))
  })
  const chests: FarmState['chests'] = {}
  source.chests.forEach((entry, key) => {
    chests[key] = readSlots(CHEST_SLOTS, entry.item, entry.count, entry.rarity)
  })
  const pens: FarmState['pens'] = {}
  source.pens.forEach((entry, key) => {
    pens[key] = readPen(entry)
  })
  const trees: FarmState['trees'] = {}
  source.trees.forEach((entry, key) => {
    const kind = entryAt(TREE_CODES, int(entry.kind))
    if (kind) trees[key] = { kind, days: int(entry.days), ...rarityKey(entry.rarity) }
  })
  const decor: FarmState['decor'] = {}
  source.decor.forEach((code, key) => {
    const kind = entryAt(DECOR_CODES, int(code))
    if (kind) decor[key] = kind
  })
  const machines: FarmState['machines'] = {}
  source.machines.forEach((entry, key) => {
    const kind = entryAt(MACHINE_CODES, int(entry.kind))
    const item = decodeItem(int(entry.item))
    if (kind) machines[key] = { kind, load: isRawId(item) ? { item, ...rarityKey(entry.rarity), readyAt: int(entry.readyAt) } : null }
  })
  const players: Record<string, Player> = {}
  source.players.forEach((entry, key) => {
    players[key] = readPlayer(key, entry)
  })
  return {
    seed: int(source.seed),
    time: int(source.time),
    clockMs: int(source.clockMs),
    year: int(source.year),
    season: decodeSeason(int(source.season)) ?? 'spring',
    day: int(source.day),
    gold: int(source.gold),
    rng: 0,
    plots,
    bin: readStacks(source.bin),
    players,
    absent: {},
    settings: readSettings(source),
    upgrades: Object.fromEntries(
      UPGRADE_LINES.map((line, i) => [line, readLevel(source.upgrades.at(i))]),
    ) as Record<UpgradeLine, UpgradeLevel>,
    channels: readChannels(source),
    orders: {
      size: clampPlayers(source.orderSize),
      progress: Array.from({ length: Math.max(ORDERS_PER_SEASON, source.orderProgress.length) }, (_, i) => int(source.orderProgress.at(i))),
      animals: int(source.orderAnimals),
      extras: { catch: (int(source.orderExtras) & EXTRA_CATCH) !== 0, make: (int(source.orderExtras) & EXTRA_MAKE) !== 0 },
    },
    ribbons: Object.fromEntries(SEASONS.map((season, i) => [season, int(source.ribbons.at(i))])) as FarmState['ribbons'],
    packDraws: int(source.packDraws),
    packBought: source.packBought === true,
    clearHome: source.clearHome === true,
    objects,
    chests,
    pens,
    trees,
    decor,
    machines,
    mostPlayers: clampPlayers(source.mostPlayers),
    skills: Object.fromEntries(SKILL_LINES.map((line, i) => [line, int(source.skills.at(i))])) as FarmState['skills'],
    log: readStacks(source.log),
    goals: { size: clampPlayers(source.goalSize), progress: Array.from({ length: GOALS_PER_YEAR }, (_, i) => int(source.goalProgress.at(i))) },
    stamps: int(source.stamps),
    house: entryAt(HOUSE_COLOURS, int(source.house)) ?? 'plain',
  }
}

/** Rule 7. Present players, ascending id (code-unit order). */
export function roomMembers(source: FarmRoomStateType): RoomMember[] {
  const members: RoomMember[] = []
  source.players.forEach((entry, id) => {
    members.push({
      id,
      name: typeof entry.name === 'string' ? entry.name : '',
      connected: entry.connected === true,
      isHost: id === source.hostId,
    })
  })
  return members.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
