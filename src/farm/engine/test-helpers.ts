// Hand-built FarmState fixtures for unit tests. They build plain data directly, so a module's tests do not go
// through the tick loop. Tests only: nothing under src/ outside *.test.ts imports this file.
// Depends on: constants, common (getPlayer, setOwn).
import { getPlayer, setOwn, zeroTally } from './common.ts'
import * as constants from './constants.ts'
import {
  DAY_START_MINUTE,
  DEFAULT_SETTINGS,
  FIRST_YEAR,
  INVENTORY_SLOTS,
  MAP_W,
  MS_PER_GAME_MINUTE,
  ORDERS_PER_SEASON,
  STARTER_SEED,
  STARTER_SEED_COUNT,
  STARTING_GOLD,
  UNITS_PER_TILE,
} from './constants.ts'
import type {
  CropState,
  Facing,
  FarmState,
  GameEvent,
  GameEventType,
  InventorySlot,
  ItemStack,
  JoinIntent,
  Player,
  PlayerRecord,
  Plot,
  Season,
  Tally,
  TileXY,
  WorldSettings,
} from './types.ts'

/** Spawn tiles of rule 5.2, copied here so fixtures do not depend on map.ts. */
const SPAWN_TILES: readonly TileXY[] = [
  { x: 4, y: 5 },
  { x: 6, y: 5 },
  { x: 3, y: 5 },
  { x: 7, y: 5 },
]

/** Every feature switch at false, for `vi.doMock('./constants.ts', () => ({ ...constants, ...SWITCHES_OFF }))`: the engine without the four updates. */
export const SWITCHES_OFF: Readonly<Record<string, false>> = Object.fromEntries(
  Object.keys(constants).filter((name) => name.endsWith('_ON')).map((name) => [name, false]),
)

/** Options of `makeState`. Every field defaults to what `createFarm` would set (rule 18.1). */
export interface StateOptions {
  /** u32 seed; `rng` starts at `seed >>> 0`. Default 1. */ seed?: number
  /** Game time ms, multiple of TICK_MS. Default 0. */ time?: number
  /** Ms since 06:00. Default 0. Use `clockMsAt` for a wall-clock time. */ clockMs?: number
  /** Default FIRST_YEAR. */ year?: number
  /** Default 'spring'. */ season?: Season
  /** Default 1. */ day?: number
  /** Default STARTING_GOLD. */ gold?: number
  /** Merged over DEFAULT_SETTINGS with 100 energy, the round number the tests count from. */ settings?: Partial<WorldSettings>
}

/** An empty farm (no plots, bin, players or absent records) at the given seed, date and clock. */
export function makeState(options: StateOptions = {}): FarmState {
  const seed = options.seed ?? 1
  return {
    seed,
    time: options.time ?? 0,
    clockMs: options.clockMs ?? 0,
    year: options.year ?? FIRST_YEAR,
    season: options.season ?? 'spring',
    day: options.day ?? 1,
    gold: options.gold ?? STARTING_GOLD,
    rng: seed >>> 0,
    plots: {},
    bin: [],
    players: {},
    absent: {},
    settings: { ...DEFAULT_SETTINGS, energy: 100, ...options.settings },
    upgrades: { hoe: 1, wateringCan: 1, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1 },
    channels: [],
    orders: { size: 1, progress: Array.from({ length: ORDERS_PER_SEASON }, () => 0), animals: 0, extras: { catch: false, make: false } },
    ribbons: { spring: 0, summer: 0, autumn: 0, winter: 0 },
    packDraws: 0,
    packBought: false,
    objects: {},
    chests: {},
    clearHome: false,
    pens: {},
    trees: {},
    decor: {},
    machines: {},
    mostPlayers: 1,
    skills: { field: 0, stock: 0, water: 0, workshop: 0 },
    log: [],
    goals: { size: 1, progress: [0, 0, 0, 0, 0] },
    stamps: 0,
    house: 'plain',
  }
}

/** `clockMs` of a wall-clock time of the current day: `clockMsAt(9, 0)` is 72000; on default settings; hours 0 and 1 are after midnight. */
export function clockMsAt(hour: number, minute: number): number {
  const dayMinute = hour * 60 + minute + (hour < DAY_START_MINUTE / 60 ? 24 * 60 : 0)
  return (dayMinute - DAY_START_MINUTE) * MS_PER_GAME_MINUTE
}

/** A new array of INVENTORY_SLOTS nulls. */
export function emptySlots(): InventorySlot[] {
  return Array.from({ length: INVENTORY_SLOTS }, () => null)
}

/** The rule-12.2 starter inventory: hoe, watering can, STARTER_SEED x STARTER_SEED_COUNT, the rest null. */
export function starterSlots(): InventorySlot[] {
  const slots = emptySlots()
  slots[0] = { item: 'hoe', count: 1 }
  slots[1] = { item: 'wateringCan', count: 1 }
  slots[2] = { item: STARTER_SEED, count: STARTER_SEED_COUNT }
  return slots
}

/**
 * An inventory with the given stacks at the given slots, the rest null. Example: `slotsWith({ 0: { item: 'hoe',
 * count: 1 } })`.
 */
export function slotsWith(stacks: Readonly<Record<number, ItemStack>>): InventorySlot[] {
  const slots = emptySlots()
  for (const [slot, stack] of Object.entries(stacks)) slots[Number(slot)] = { ...stack }
  return slots
}

/** Centre of a tile in units, `(x * 1000 + 500, y * 1000 + 500)`. */
export function centreOf(tile: TileXY): { x: number; y: number } {
  return { x: tile.x * UNITS_PER_TILE + UNITS_PER_TILE / 2, y: tile.y * UNITS_PER_TILE + UNITS_PER_TILE / 2 }
}

/** Options of `addPlayer`. */
export interface PlayerOptions {
  /** Default: the id. */ name?: string
  /** Default: the lowest spawn index no present player uses. */ spawnIndex?: number
  /** Tile whose centre the player stands on. Default: the spawn tile of `spawnIndex`. */ tile?: TileXY
  /** Default: `starterSlots()`. Copied. */ inventory?: InventorySlot[]
  /** Default: the farm's `settings.energy`. */ energy?: number
  /** Default 0. */ selectedSlot?: number
  /** Default 'down'. */ facing?: Facing
  /** Default false. */ asleep?: boolean
  /** Merged over zeros. */ today?: Partial<Tally>
  /** Merged over zeros. */ thisSeason?: Partial<Tally>
  /** Merged over zeros. */ thisYear?: Partial<Tally>
}

/**
 * Adds a present player to `state.players` (overwriting one with the same id) standing on a tile centre, with
 * move 0, and returns the live Player object. Does not touch `absent`.
 */
export function addPlayer(state: FarmState, playerId: string, options: PlayerOptions = {}): Player {
  const used = new Set(Object.values(state.players).map((p) => p.spawnIndex))
  const spawnIndex = options.spawnIndex ?? [0, 1, 2, 3].find((i) => !used.has(i)) ?? 0
  const tile = options.tile ?? SPAWN_TILES[spawnIndex] ?? { x: 4, y: 5 }
  const at = centreOf(tile)
  const player: Player = {
    id: playerId,
    name: options.name ?? playerId,
    inventory: (options.inventory ?? starterSlots()).map((s) => (s === null ? null : { ...s })),
    selectedSlot: options.selectedSlot ?? 0,
    energy: options.energy ?? state.settings.energy,
    today: { ...zeroTally(), ...options.today },
    thisSeason: { ...zeroTally(), ...options.thisSeason },
    casts: 0,
    thisYear: { ...zeroTally(), ...options.thisYear },
    coat: 'own',
    x: at.x,
    y: at.y,
    facing: options.facing ?? 'down',
    moveX: 0,
    moveY: 0,
    run: false,
    asleep: options.asleep ?? false,
    spawnIndex,
    line: null,
  }
  setOwn(state.players, playerId, player)
  return player
}

/** Adds an absent record (starter kit and full energy unless overridden) and returns it. */
export function addAbsent(state: FarmState, playerId: string, overrides: Partial<PlayerRecord> = {}): PlayerRecord {
  const record: PlayerRecord = {
    id: playerId,
    name: overrides.name ?? playerId,
    inventory: overrides.inventory ?? starterSlots(),
    selectedSlot: overrides.selectedSlot ?? 0,
    energy: overrides.energy ?? state.settings.energy,
    today: overrides.today ?? zeroTally(),
    thisSeason: overrides.thisSeason ?? zeroTally(),
    casts: overrides.casts ?? 0,
    thisYear: overrides.thisYear ?? zeroTally(),
    coat: overrides.coat ?? 'own',
  }
  setOwn(state.absent, playerId, record)
  return record
}

/** The present player, or a thrown Error naming the id (keeps tests free of null checks). */
export function playerOf(state: FarmState, playerId: string): Player {
  const player = getPlayer(state, playerId)
  if (player === null) throw new Error(`test fixture: no present player '${playerId}'`)
  return player
}

/** Sets the plot at tile (x, y), key `String(y * MAP_W + x)`. Default: tilled, unwatered, no crop. Returns it. */
export function setPlot(state: FarmState, x: number, y: number, plot: Plot = { watered: false, crop: null }): Plot {
  const copy: Plot = { ...plot, crop: plot.crop === null ? null : { ...plot.crop } }
  setOwn(state.plots, String(y * MAP_W + x), copy)
  return copy
}

/** Sets a tilled plot at (x, y) holding `crop` (withered false and days 0 unless given). Returns the plot. */
export function setCrop(
  state: FarmState,
  x: number,
  y: number,
  crop: Pick<CropState, 'kind'> & Partial<CropState>,
  watered = false,
): Plot {
  return setPlot(state, x, y, { watered, crop: { days: 0, withered: false, ...crop } })
}

/** Sets the shared gold. */
export function setGold(state: FarmState, gold: number): void {
  state.gold = gold
}

/** Sets a present player's energy. */
export function setEnergy(state: FarmState, playerId: string, energy: number): void {
  playerOf(state, playerId).energy = energy
}

/** Sets a present player's selected hotbar slot. */
export function setSelectedSlot(state: FarmState, playerId: string, slot: number): void {
  playerOf(state, playerId).selectedSlot = slot
}

/** Puts a copy of `stack` (or null) into one inventory slot of a present player. */
export function setSlot(state: FarmState, playerId: string, slot: number, stack: ItemStack | null): void {
  playerOf(state, playerId).inventory[slot] = stack === null ? null : { ...stack }
}

/** Fills every empty slot of a present player with `stack` copies, for `inventoryFull` tests. */
export function fillInventory(state: FarmState, playerId: string, stack: ItemStack): void {
  const inv = playerOf(state, playerId).inventory
  for (let i = 0; i < inv.length; i++) if (inv[i] === null) inv[i] = { ...stack }
}

/** The events of one type, narrowed. Example: `eventsOfType(events, 'rejected')[0].reason`. */
export function eventsOfType<K extends GameEventType>(
  events: readonly GameEvent[],
  type: K,
): Extract<GameEvent, { type: K }>[] {
  return events.filter((e): e is Extract<GameEvent, { type: K }> => e.type === type)
}

/** The list of event types, in order, for compact order assertions. */
export function eventTypes(events: readonly GameEvent[]): GameEventType[] {
  return events.map((e) => e.type)
}

/** A `join` intent with `record: null` unless given. */
export function joinIntent(t: number, playerId: string, name = playerId, record: PlayerRecord | null = null): JoinIntent {
  return { type: 'join', t, playerId, name, record }
}

/** A deep copy through JSON, as a client or server would make one. */
export function cloneState(state: FarmState): FarmState {
  return JSON.parse(JSON.stringify(state)) as FarmState
}
