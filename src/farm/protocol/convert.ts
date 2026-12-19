// Engine state <-> synced schema (specs/farm/sync.md rule 7).
import { INVENTORY_SLOTS } from '../engine/index.ts'
import type { Axis, CropState, FarmState, InventorySlot, ItemStack, Player, Plot } from '../engine/index.ts'
import {
  decodeCrop,
  decodeFacing,
  decodeItem,
  decodeSeason,
  encodeCrop,
  encodeFacing,
  encodeItem,
  encodeSeason,
} from './codes.ts'
import { BinEntrySchema, PlayerSchema, PlotSchema } from './schema.ts'
import type { FarmRoomStateType, PlayerSchemaType, PlotSchemaType } from './schema.ts'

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

/** Writes one plot. A plot without a crop syncs crop 0, days 0, withered false. */
function writePlot(plot: Plot, target: PlotSchemaType): void {
  put(target, 'watered', plot.watered)
  put(target, 'crop', encodeCrop(plot.crop === null ? null : plot.crop.kind))
  put(target, 'days', plot.crop === null ? 0 : plot.crop.days)
  put(target, 'withered', plot.crop === null ? false : plot.crop.withered)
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
  for (let i = 0; i < INVENTORY_SLOTS; i++) {
    const slot = player.inventory[i] ?? null
    const item = encodeItem(slot === null ? null : slot.item)
    const count = slot === null ? 0 : slot.count
    if (i >= target.invItem.length) target.invItem.push(item)
    else if (target.invItem[i] !== item) target.invItem[i] = item
    if (i >= target.invCount.length) target.invCount.push(count)
    else if (target.invCount[i] !== count) target.invCount[i] = count
  }
  if (target.invItem.length > INVENTORY_SLOTS) target.invItem.splice(INVENTORY_SLOTS)
  if (target.invCount.length > INVENTORY_SLOTS) target.invCount.splice(INVENTORY_SLOTS)
  put(target, 'connected', member.connected)
  put(target, 'lastSeq', member.lastSeq)
}

/**
 * Rule 7.1. Writes `state` and `meta` into `target`, assigning a field only when it differs; adds
 * and deletes plot and player entries to match; replaces differing bin entries, then trims or extends.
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

  state.bin.forEach((stack, i) => {
    const item = encodeItem(stack.item)
    const entry = i < target.bin.length ? target.bin[i] : undefined
    if (entry === undefined) target.bin.push(new BinEntrySchema({ item, count: stack.count }))
    else if (entry.item !== item || entry.count !== stack.count) {
      target.bin[i] = new BinEntrySchema({ item, count: stack.count })
    }
  })
  if (target.bin.length > state.bin.length) target.bin.splice(state.bin.length)

  syncMap(target.plots, state.plots, () => new PlotSchema(), writePlot)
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

/** Deletes entries whose key is not in `source`, then writes every source value (adding new entries). */
function syncMap<S, V>(
  target: SchemaMap<V>,
  source: Readonly<Record<string, S>>,
  create: () => V,
  write: (value: S, entry: V) => void,
): void {
  const stale: string[] = []
  target.forEach((_, key) => {
    if (!Object.hasOwn(source, key)) stale.push(key)
  })
  for (const key of stale) target.delete(key)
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

/** -1, 0 or 1; anything else is 0. */
function axis(v: unknown): Axis {
  return v === -1 || v === 1 ? v : 0
}

function readPlot(entry: PlotSchemaType): Plot {
  const kind = decodeCrop(int(entry.crop))
  const crop: CropState | null =
    kind === null || kind === undefined ? null : { kind, days: int(entry.days), withered: entry.withered === true }
  return { watered: entry.watered === true, crop }
}

function readPlayer(id: string, entry: PlayerSchemaType): Player {
  const inventory: InventorySlot[] = []
  for (let i = 0; i < INVENTORY_SLOTS; i++) {
    const item = decodeItem(int(entry.invItem.at(i)))
    inventory.push(item === null || item === undefined ? null : { item, count: int(entry.invCount.at(i)) })
  }
  return {
    id,
    name: typeof entry.name === 'string' ? entry.name : '',
    inventory,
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
  }
}

/**
 * Rule 7.2. A new plain FarmState from the synced state: rng 0, absent {}, unknown codes decoded
 * defensively (slot null, crop null, facing 'down', season 'spring').
 */
export function buildFarmState(source: FarmRoomStateType): FarmState {
  const plots: Record<string, Plot> = {}
  source.plots.forEach((entry, key) => {
    plots[key] = readPlot(entry)
  })
  const players: Record<string, Player> = {}
  source.players.forEach((entry, key) => {
    players[key] = readPlayer(key, entry)
  })
  const bin: ItemStack[] = []
  source.bin.forEach((entry) => {
    const item = decodeItem(int(entry.item))
    // An entry with an unknown or empty item has nothing to show; dropping it keeps the bin well-formed.
    if (item !== null && item !== undefined) bin.push({ item, count: int(entry.count) })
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
    bin,
    players,
    absent: {},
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
