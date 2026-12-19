// Farm engine data types. Types only: no runtime values. Spec: specs/farm/game.md.
// Frozen after sign-off; changes need the user's approval.
// All state is plain JSON (structuredClone-safe): no classes, Map, Set, typed arrays or undefined.
// Every number in state is an integer.

/** The four seasons, in calendar order (constant `SEASONS`). */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

/** The six crops (table in specs/farm/game.md rule 9). */
export type CropId = 'dewbulb' | 'sunpod' | 'flarecurl' | 'brindlehusk' | 'duskgourd' | 'snowknot'

/** Tools never stack, never ship and are never used up. */
export type ToolId = 'hoe' | 'wateringCan'

/** Seed packet item of a crop, for example 'dewbulbSeed'. */
export type SeedId = `${CropId}Seed`

/** Harvested produce item; its id equals the crop id so the bin and the crop table share keys. */
export type ProduceId = CropId

/** Every item that can sit in an inventory slot. */
export type ItemId = ToolId | SeedId | ProduceId

/**
 * Static terrain of one map tile (rule 5). Never changes.
 * Walkable: soil, path. Tillable: soil only. Everything else blocks movement.
 */
export type Terrain = 'soil' | 'path' | 'wall' | 'door' | 'counter' | 'bin' | 'water' | 'tree' | 'fence'

/** 4-way facing. Map y grows downwards, so 'up' is y - 1. */
export type Facing = 'up' | 'down' | 'left' | 'right'

/** One component of a held move vector. */
export type Axis = -1 | 0 | 1

/** Visual growth stage: 0 seed, 1 sprout, 2 growing, 3 ripe (`GROWTH_STAGES` = 4). */
export type CropStage = 0 | 1 | 2 | 3

/** A tile coordinate. x = column 0..MAP_W-1 (left to right), y = row 0..MAP_H-1 (top to bottom). */
export interface TileXY {
  /** Column. */ x: number
  /** Row. */ y: number
}

/** Static definition of a crop. Lives in the constant `CROPS`, never in state. */
export interface CropDef {
  /** Crop id; also the produce item id. */ id: CropId
  /** Display name. */ name: string
  /** Seasons it can be planted and grow in: one or two, in calendar order. */ seasons: readonly Season[]
  /** Watered days from planting to ripe, 2..6. */ growthDays: number
  /** Watered days from harvest back to ripe for a regrowing crop, or null if harvest removes it. */
  regrowDays: number | null
  /** Gold per seed at the shop. */ seedPrice: number
  /** Gold per produce item paid by the bin. */ sellPrice: number
}

/** Items in one slot. count is 1..maxStackOf(item) (tools 1, everything else MAX_STACK). */
export interface ItemStack {
  /** Item id. */ item: ItemId
  /** How many, integer >= 1. */ count: number
}

/** One inventory slot: null when empty. */
export type InventorySlot = ItemStack | null

/** A planted crop on a plot. */
export interface CropState {
  /** Which crop. */ kind: CropId
  /** Growth days gained, 0..growthDays; ripe when days == growthDays. */ days: number
  /** True once it withered at a season change; only a hoe clears it. */ withered: boolean
}

/**
 * Dynamic state of one tilled tile. A plot exists if and only if the tile is tilled soil;
 * an untouched tile has no entry (rule 5.4).
 */
export interface Plot {
  /** Watered today; cleared at day end. */ watered: boolean
  /** The crop on it, or null for empty tilled soil. */ crop: CropState | null
}

/**
 * The persistent part of a player: what a save and a rejoin keep.
 * The engine copies it in on join and out on leave and save.
 */
export interface PlayerRecord {
  /** Stable id, 1..MAX_PLAYER_ID_LENGTH characters. Also the key in `players` and `absent`. */ id: string
  /** Display name, 1..MAX_NAME_LENGTH characters. */ name: string
  /** Exactly INVENTORY_SLOTS slots; slots 0..HOTBAR_SLOTS-1 are the hotbar. */ inventory: InventorySlot[]
  /** Selected hotbar slot, 0..HOTBAR_SLOTS-1. */ selectedSlot: number
  /** Energy, 0..MAX_ENERGY. */ energy: number
}

/** A player who is present on the farm. Fields beyond PlayerRecord are transient (rule 17.3). */
export interface Player extends PlayerRecord {
  /** Feet centre, x in units (UNITS_PER_TILE per tile). */ x: number
  /** Feet centre, y in units; grows downwards. */ y: number
  /** Facing; picks the target tile for `targetTile`. */ facing: Facing
  /** Held horizontal move direction, set by `move` intents. */ moveX: Axis
  /** Held vertical move direction (-1 up, 1 down). */ moveY: Axis
  /** Runs instead of walks (rule 6.11). */ run: boolean
  /** True after a `sleep` intent until `wake` or the day end. */ asleep: boolean
  /** Spawn point used at join and every morning, 0..MAX_PLAYERS-1. */ spawnIndex: number
}

/** The whole farm. Plain JSON, mutated in place only by the engine. */
export interface FarmState {
  /** Seed given to createFarm, u32. */ seed: number
  /** Game time, integer ms since createFarm, always a multiple of TICK_MS. */ time: number
  /** Ms since 06:00 of the current day, 0..MS_PER_DAY - TICK_MS, multiple of TICK_MS. */ clockMs: number
  /** Year, starts at FIRST_YEAR. */ year: number
  /** Current season. */ season: Season
  /** Day of the season, 1..DAYS_PER_SEASON. */ day: number
  /** The one shared farm wallet, 0..MAX_GOLD. */ gold: number
  /** mulberry32 state, u32 (rule 14). */ rng: number
  /** Sparse per-tile state keyed by String(tileIndex) = String(y * MAP_W + x). Iterate in ascending index. */
  plots: Record<string, Plot>
  /** Shipping bin contents, one entry per produce item, in first-shipped order. Paid and emptied at day end. */
  bin: ItemStack[]
  /** Present players keyed by id. Iterate in ascending id (code-unit order), never in key order. */
  players: Record<string, Player>
  /** Records of players who left (or were loaded from a save), keyed by id; restored on rejoin. */
  absent: Record<string, PlayerRecord>
}

/** Fields every intent has. */
export interface IntentBase {
  /** Game time stamp, integer ms >= 0. Applies at the first tick boundary at or after t (rule 1.3). */ t: number
  /** The acting player (for join: the joining player). */ playerId: string
}

/** A player enters the farm. */
export interface JoinIntent extends IntentBase {
  /** Discriminator. */ type: 'join'
  /** Display name, 1..MAX_NAME_LENGTH characters; replaces any restored name. */ name: string
  /** A record to restore (for example from a save); record.id must equal playerId. Null for none. */
  record: PlayerRecord | null
}

/** A player leaves; their record moves to `absent`. */
export interface LeaveIntent extends IntentBase {
  /** Discriminator. */ type: 'leave'
}

/** Sets the held move vector. (0, 0) stops. */
export interface MoveIntent extends IntentBase {
  /** Discriminator. */ type: 'move'
  /** Horizontal direction. */ dx: Axis
  /** Vertical direction (-1 up). */ dy: Axis
  /** True to run; ignored when stopping (rule 6.11). */ run: boolean
}

/** Selects a hotbar slot. */
export interface SelectSlotIntent extends IntentBase {
  /** Discriminator. */ type: 'selectSlot'
  /** 0..HOTBAR_SLOTS-1. */ slot: number
}

/** Moves, merges or swaps two inventory slots (rule 12.4). */
export interface MoveItemIntent extends IntentBase {
  /** Discriminator. */ type: 'moveItem'
  /** Source slot, 0..INVENTORY_SLOTS-1. */ from: number
  /** Destination slot, 0..INVENTORY_SLOTS-1. */ to: number
}

/** Uses the selected hotbar item (hoe, watering can or seed) on a target tile. */
export interface UseItemIntent extends IntentBase {
  /** Discriminator. */ type: 'useItem'
  /** Target column. */ tx: number
  /** Target row. */ ty: number
}

/** Takes a ripe crop from a target tile. Needs no tool. */
export interface HarvestIntent extends IntentBase {
  /** Discriminator. */ type: 'harvest'
  /** Target column. */ tx: number
  /** Target row. */ ty: number
}

/** Buys seeds at the shop counter with the shared gold. */
export interface BuyIntent extends IntentBase {
  /** Discriminator. */ type: 'buy'
  /** Seed item. */ item: SeedId
  /** How many, 1..MAX_STACK. */ count: number
}

/** Puts produce from one slot into the shipping bin. */
export interface ShipIntent extends IntentBase {
  /** Discriminator. */ type: 'ship'
  /** Source slot, 0..INVENTORY_SLOTS-1. */ slot: number
  /** How many, 1..MAX_STACK, at most the stack's count. */ count: number
}

/** Goes to sleep at the bed (the house door). */
export interface SleepIntent extends IntentBase {
  /** Discriminator. */ type: 'sleep'
}

/** Cancels sleep before the day ends. */
export interface WakeIntent extends IntentBase {
  /** Discriminator. */ type: 'wake'
}

/** One entry of the farm's intent log. Intents with equal apply time run in log order. */
export type Intent =
  | JoinIntent
  | LeaveIntent
  | MoveIntent
  | SelectSlotIntent
  | MoveItemIntent
  | UseItemIntent
  | HarvestIntent
  | BuyIntent
  | ShipIntent
  | SleepIntent
  | WakeIntent

/** The discriminator values of Intent. */
export type IntentType = Intent['type']

/** Why a well-formed intent was refused (closed set, rule 15.3). */
export type RejectReason =
  | 'unknownPlayer'
  | 'alreadyPresent'
  | 'farmFull'
  | 'asleep'
  | 'notAsleep'
  | 'sameSlot'
  | 'emptySlot'
  | 'outOfReach'
  | 'noItem'
  | 'notUsable'
  | 'notTillable'
  | 'notTilled'
  | 'alreadyWatered'
  | 'occupied'
  | 'outOfSeason'
  | 'nothingToHarvest'
  | 'noEnergy'
  | 'inventoryFull'
  | 'notAtShop'
  | 'shopClosed'
  | 'notInStock'
  | 'notEnoughGold'
  | 'notAtBin'
  | 'cannotShip'
  | 'notEnoughItems'
  | 'notAtBed'

/** Fields every GameEvent has. */
export interface EventBase {
  /** Game time, integer ms: T for intent-phase events, T + TICK_MS for simulation-phase events (rule 1.4). */
  t: number
}

/** A player entered. */
export interface PlayerJoinedEvent extends EventBase {
  /** Discriminator. */ type: 'playerJoined'
  /** Who. */ playerId: string
  /** Display name. */ name: string
  /** True if a record was restored (given or from `absent`); false for a new player with the starter kit. */
  restored: boolean
}

/** A player left. */
export interface PlayerLeftEvent extends EventBase {
  /** Discriminator. */ type: 'playerLeft'
  /** Who. */ playerId: string
}

/** Fields of events about one tile action. */
export interface TileEventBase extends EventBase {
  /** Acting player. */ playerId: string
  /** Target column. */ tx: number
  /** Target row. */ ty: number
}

/** Hoe made tilled soil. */
export interface TilledEvent extends TileEventBase {
  /** Discriminator. */ type: 'tilled'
}

/** Hoe removed a withered crop; the soil stays tilled. */
export interface ClearedEvent extends TileEventBase {
  /** Discriminator. */ type: 'cleared'
  /** The crop that was removed. */ crop: CropId
}

/** Watering can watered a plot. */
export interface WateredEvent extends TileEventBase {
  /** Discriminator. */ type: 'watered'
}

/** A seed was planted. */
export interface PlantedEvent extends TileEventBase {
  /** Discriminator. */ type: 'planted'
  /** Crop planted. */ crop: CropId
}

/** A ripe crop was harvested into the player's inventory. */
export interface HarvestedEvent extends TileEventBase {
  /** Discriminator. */ type: 'harvested'
  /** Crop harvested. */ crop: CropId
  /** Produce items added, 1 or 2. */ count: number
  /** True if the RNG bonus item was added. */ bonus: boolean
  /** True if the crop stays and regrows. */ regrows: boolean
}

/** Seeds were bought. */
export interface BoughtEvent extends EventBase {
  /** Discriminator. */ type: 'bought'
  /** Buyer. */ playerId: string
  /** Seed item. */ item: SeedId
  /** How many. */ count: number
  /** Gold taken from the shared wallet. */ cost: number
}

/** Produce went into the bin. */
export interface ShippedEvent extends EventBase {
  /** Discriminator. */ type: 'shipped'
  /** Shipper. */ playerId: string
  /** Produce item. */ item: ProduceId
  /** How many. */ count: number
  /** Gold it will pay at day end. */ value: number
}

/** A player went to sleep. */
export interface SleptEvent extends EventBase {
  /** Discriminator. */ type: 'slept'
  /** Who. */ playerId: string
}

/** A player woke before the day ended. */
export interface WokeEvent extends EventBase {
  /** Discriminator. */ type: 'woke'
  /** Who. */ playerId: string
}

/** One line of the day's shipping payout. */
export interface ShipLine {
  /** Produce item. */ item: ProduceId
  /** Items shipped. */ count: number
  /** count * sellPrice. */ gold: number
}

/** The day ended (rule 4). Date fields are the new morning's date. */
export interface DayEndedEvent extends EventBase {
  /** Discriminator. */ type: 'dayEnded'
  /** Gold the bin paid (sum of breakdown, before the MAX_GOLD clamp). */ earnings: number
  /** Payout per item, in bin order. */ breakdown: ShipLine[]
  /** Ids of present players who were awake at a forced end, ascending; empty otherwise. */ passedOut: string[]
  /** True if the day ended at 02:00 by force; false if everyone slept. */ forced: boolean
  /** New year. */ year: number
  /** New season. */ season: Season
  /** New day of season. */ day: number
}

/** The season changed at a day end. */
export interface SeasonChangedEvent extends EventBase {
  /** Discriminator. */ type: 'seasonChanged'
  /** New season. */ season: Season
  /** Year of the new season. */ year: number
}

/** Crops withered at a season change. */
export interface WitheredEvent extends EventBase {
  /** Discriminator. */ type: 'withered'
  /** Tile indices of the plots whose crop withered, ascending. */ tiles: number[]
}

/** A well-formed intent was refused; nothing changed. */
export interface RejectedEvent extends EventBase {
  /** Discriminator. */ type: 'rejected'
  /** Player named by the intent. */ playerId: string
  /** Which intent. */ intent: IntentType
  /** Why. */ reason: RejectReason
}

/** Something that happened during advance; render and UI drive effects from these. */
export type GameEvent =
  | PlayerJoinedEvent
  | PlayerLeftEvent
  | TilledEvent
  | ClearedEvent
  | WateredEvent
  | PlantedEvent
  | HarvestedEvent
  | BoughtEvent
  | ShippedEvent
  | SleptEvent
  | WokeEvent
  | DayEndedEvent
  | SeasonChangedEvent
  | WitheredEvent
  | RejectedEvent

/** The discriminator values of GameEvent. */
export type GameEventType = GameEvent['type']

/** Version 1 save (rule 17). Holds the farm and every player record; no transient fields. */
export interface FarmSave {
  /** Save format version, SAVE_VERSION. */ version: 1
  /** FarmState.seed. */ seed: number
  /** FarmState.time. */ time: number
  /** FarmState.clockMs. */ clockMs: number
  /** FarmState.year. */ year: number
  /** FarmState.season. */ season: Season
  /** FarmState.day. */ day: number
  /** FarmState.gold. */ gold: number
  /** FarmState.rng. */ rng: number
  /** FarmState.plots. */ plots: Record<string, Plot>
  /** FarmState.bin. */ bin: ItemStack[]
  /** Records of present and absent players, ascending by id, ids unique. */ players: PlayerRecord[]
}

/**
 * One step of the migration table: turns a parsed save of version v into version v + 1.
 * Pure; may throw, and fromSave turns a throw into null.
 */
export type SaveMigration = (save: Record<string, unknown>) => Record<string, unknown>

/** Wall-clock reading of the current game minute. */
export interface Clock {
  /** Hour 0..23 (06 to 23, then 00 and 01). */ hour: number
  /** Minute 0..59. */ minute: number
  /** Minutes since midnight of the day's start, DAY_START_MINUTE..DAY_START_MINUTE + DAY_LENGTH_MINUTES - 1. */
  dayMinute: number
}

/** One seed on sale today. */
export interface ShopOffer {
  /** Seed item. */ item: SeedId
  /** Gold per seed. */ price: number
}

/** Result of replay. */
export interface ReplayResult {
  /** Final state. */ state: FarmState
  /** Every event emitted, in order. */ events: GameEvent[]
}
