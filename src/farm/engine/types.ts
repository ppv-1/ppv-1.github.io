// Farm engine data types. Types only: no runtime values. Spec: specs/farm/game.md.
// Frozen after sign-off; changes need the user's approval. Almanac update (specs/farm/almanac.md): approved 2026-12-19.
// Clearing update (specs/farm/clearing.md rule 11.1), Stock update (specs/farm/stock.md rule 11), Pond and pantry update
// (specs/farm/pantry.md rule 9.1) and Ledger update (specs/farm/ledger.md rule 9.1): approved 2026-12-25.
// All state is plain JSON (structuredClone-safe): no classes, Map, Set, typed arrays or undefined.
// Every number in state is an integer.

/** The four seasons, in calendar order (constant `SEASONS`). */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

/** The six crops whose seeds the shop sells (table in specs/farm/game.md rule 9). */
export type ShopCropId = 'dewbulb' | 'sunpod' | 'flarecurl' | 'brindlehusk' | 'duskgourd' | 'snowknot'

/** The six crops whose seeds come only from mystery packs (almanac.md rule 17). */
export type PackCropId = 'mistcup' | 'zestroot' | 'hastebloom' | 'charmwort' | 'echopod' | 'gildplum'

/** The four crops whose seeds come only from seed caches (clearing.md rule 16). */
export type WildCropId = 'larkspindle' | 'emberquill' | 'tawnyburr' | 'hushcap'

/** Every crop. */
export type CropId = ShopCropId | PackCropId | WildCropId

/** Pen animals (stock.md rule 3). */
export type SpeciesId = 'quibbin' | 'fennock' | 'lumbrel'

/** What the animals give. */
export type StockProductId = 'quibbinEgg' | 'fennockFloss' | 'lumbrelCream'

/** Orchard trees; also the fruit item (stock.md rule 6). */
export type TreeId = 'veilpear' | 'rustquince' | 'frostmedlar'

/** One animal, bought and carried. */
export type CrateId = `${SpeciesId}Crate`

export type SaplingId = `${TreeId}Sapling`

/** One-tile fixtures from wood and stone (stock.md rule 8). */
export type DecorId = 'railFence' | 'fieldGate' | 'paver'

export type CompostKind = 'rich' | 'quick'

/** Every item of the Stock update that the counter sells. */
export type StockItemId = 'pen' | CrateId | SaplingId | 'feedMix' | `${CompostKind}Compost` | DecorId

/** The ten fish (pantry.md rule 4.3). */
export type FishId = 'siltwink' | 'reedmump' | 'dapplegill' | 'rainskit' | 'sunflick' | 'murkwhisk' | 'frostnib' | 'wickfin' | 'stormlug' | 'moonladle'

/** The four machines, as items and as placed things (pantry.md rule 6). */
export type MachineId = 'pulpPress' | 'sunRack' | 'paddleChurn' | 'emberBox'

/** What a machine can take. */
export type RawId = CropId | TreeId | StockProductId | FishId

/** What a machine makes. */
export type ProductId = `${CropId | TreeId}Cordial` | `${CropId | TreeId}Dried` | `${StockProductId}Churned` | `${FishId}Smoked`

/** What a pack crop does besides selling (almanac.md rule 17.6). */
export type CropEffect = 'waters' | 'refreshes' | 'hurries' | 'luck' | 'copies'

/** Rarity of a ripe crop and its produce, lowest first (almanac.md rule 15). */
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic'

/** Weather of one day (almanac.md rule 2). Worked out from the seed, never stored. */
export type Weather = 'clear' | 'rain' | 'storm' | 'bright' | 'frost'

/** The eight farm-wide upgrade lines (almanac.md rule 4, clearing.md rule 4.9). */
export type UpgradeLine = 'hoe' | 'wateringCan' | 'basket' | 'sluice' | 'tanglehook' | 'rubblemaul' | 'energy' | 'withyRod'

/** Level of an upgrade line. */
export type UpgradeLevel = 1 | 2 | 3

/** Seeds in a mystery pack. */
export type PackSize = 3 | 5 | 10

/** How a farm plays; chosen when it is made, then fixed (almanac.md rule 14). */
export interface WorldSettings {
  /** Real minutes per day. */ dayMinutes: 6 | 8 | 12 | 16
  /** Days per season. */ seasonDays: 7 | 14
  weather: 'off' | 'gentle' | 'full'
  orders: 'off' | 'easy' | 'normal' | 'hard'
  /** Morning energy. */ energy: 100 | 150 | 200
  recap: 'off' | 'topOnly' | 'full'
  moveSpeed: 'slow' | 'normal' | 'brisk' | 'fast'
  rarity: 'off' | 'normal' | 'lucky'
  overgrowth: 'off' | 'light' | 'wild'
}

/** What one player did today or this season, each 0..MAX_TALLY (almanac.md rule 6). */
export interface Tally {
  /** Sell value shipped or delivered. */ earned: number
  /** Tiles. */ tilled: number
  /** Tiles. */ planted: number
  /** Tiles. */ watered: number
  /** Produce items. */ harvested: number
  /** Objects removed. */ cleared: number
  /** Animals. */ tended: number
  /** Items from pens and trees. */ collected: number
  /** Fish landed. */ fished: number
  /** Products taken out of machines. */ made: number
}

/** One player's tally in a `dayEnded` event. */
export interface TallyRow extends Tally {
  playerId: string
  name: string
}

/** The four farm-wide skill lines (ledger.md rule 1). */
export type SkillLine = 'field' | 'stock' | 'water' | 'workshop'

export type SkillLevel = 0 | 1 | 2 | 3 | 4 | 5

export interface SkillUp {
  line: SkillLine
  /** The level reached. */ level: SkillLevel
}

/** The pages of the log (ledger.md rule 3.2). */
export type LogCategoryId = 'crops' | 'animals' | 'orchard' | 'fish' | 'pantry'

/** Progress on the goals of the running year. */
export interface GoalsState {
  /** Players present on the year's first morning, 1..MAX_PLAYERS. */ size: number
  /** Exactly GOALS_PER_YEAR entries. */ progress: number[]
}

/** Colour of the farmhouse walls (ledger.md rule 6). No effect on any rule. */
export type HouseColour = 'plain' | 'meadow' | 'pond' | 'honey' | 'slate' | 'peach'

/** Colour of one farmer's coat; `own` is the shirt of the spawn slot (ledger.md rule 6.4). No effect on any rule. */
export type CoatColour = 'own' | 'rust' | 'spruce' | 'rain' | 'chalk' | 'dusk'

/** One goal of a year. Computed by `yearGoalsOf`, never in state (ledger.md rule 4). */
export type YearGoal =
  | { kind: 'ship'; item: ShopCropId; amount: number }
  | { kind: 'category'; category: LogCategoryId; amount: number }
  | { kind: 'work'; field: keyof Tally; amount: number }
  | { kind: 'fine' | 'earn'; amount: number }

/** The ended year in a `dayEnded` event. */
export interface YearEnd {
  year: number
  size: number
  progress: number[]
  tallies: TallyRow[]
}

/** Position of an order on the board. */
export type OrderIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

/** One order of a season's board. Computed by `boardOf`, never in state (almanac.md rule 3). */
export type Order =
  | { kind: 'deliver'; crop: ShopCropId; amount: number; reward: number }
  | { kind: 'harvest' | 'bigDay'; amount: number; reward: number }
  | { kind: 'tend' | 'collect'; amount: number; reward: number }
  | { kind: 'catch' | 'make'; amount: number; reward: number }

/** Progress on the current board. */
export interface OrdersState {
  /** Players present on the season's first morning, 1..MAX_PLAYERS. */ size: number
  /** One entry per order of the board, ORDERS_PER_SEASON with orders off; each 0..the order's amount. */ progress: number[]
  /** Animals in pens on the season's first morning, 0..12 (stock.md rule 10). */ animals: number
  /** Which extra orders this season's board has (pantry.md rule 8.2). */ extras: { catch: boolean; make: boolean }
}

/** Tools never stack, never ship and are never used up. */
export type ToolId = 'hoe' | 'wateringCan' | 'tanglehook' | 'rubblemaul' | 'withyRod'

/** Seed packet item of a crop, for example 'dewbulbSeed'. */
export type SeedId = `${CropId}Seed`

/** What the bin takes: crops, animal products, fruit, fish and what machines make. A crop's produce has the id of the crop. */
export type ProduceId = RawId | ProductId

/** Cleared from the field, spent at the counter (clearing.md rule 5). */
export type MaterialId = 'wood' | 'stone' | 'fibre'

/** What `buy` sells: a seed, the clay channel, the storage chest, an item of the Stock update, the rod or a machine. */
export type ShopItemId = SeedId | 'channel' | 'chest' | StockItemId | 'withyRod' | MachineId

/** Every item that can sit in an inventory slot. */
export type ItemId = ToolId | SeedId | ProduceId | 'channel' | 'chest' | MaterialId | StockItemId | MachineId

/** What can stand on soil (clearing.md rule 3). */
export type ObjectKind = 'weed' | 'log' | 'rock' | 'stump' | 'boulder' | 'cache'

/** One object on a soil tile. */
export interface FieldObject {
  kind: ObjectKind
  /** Hits left, 1..the kind's hit points. */ hp: number
}

/**
 * Static terrain of one map tile (rule 5). Never changes.
 * Walkable: soil, path. Tillable: soil only. Everything else blocks movement.
 */
export type Terrain = 'soil' | 'path' | 'wall' | 'door' | 'counter' | 'bin' | 'water' | 'tree' | 'fence' | 'board'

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
  /** Seasons it can be planted and grow in: one or more, in calendar order. */ seasons: readonly Season[]
  /** Watered days from planting to ripe, 2..8. */ growthDays: number
  /** Watered days from harvest back to ripe for a regrowing crop, or null if harvest removes it. */
  regrowDays: number | null
  /** Gold per seed at the shop; null for a pack or wild crop, which the shop never sells by itself. */ seedPrice: number | null
  /** Gold per produce item paid by the bin, at common rarity. */ sellPrice: number
  /** Effect of a pack crop, else null. */ effect: CropEffect | null
}

/** Static definition of a species. Lives in the constant `SPECIES`, never in state. */
export interface SpeciesDef {
  id: SpeciesId
  name: string
  /** Gold for one crate. */ price: number
  /** Eaten each night. */ servings: number
  /** Crops it takes as feed. */ eats: readonly ShopCropId[]
  product: StockProductId
  /** Gold per product, at common rarity. */ sellPrice: number
}

/** Static definition of an orchard tree. Lives in the constant `TREES`, never in state. */
export interface TreeDef {
  id: TreeId
  name: string
  /** Seasons it fruits in. */ seasons: readonly Season[]
  saplingPrice: number
  /** Gold per fruit, at common rarity. */ sellPrice: number
}

/** Items in one slot. count is 1..maxStackOf(item) (tools 1, everything else MAX_STACK). */
export interface ItemStack {
  /** Item id. */ item: ItemId
  /** How many, integer >= 1. */ count: number
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
}

/** One inventory slot: null when empty. */
export type InventorySlot = ItemStack | null

/** A planted crop on a plot. */
export interface CropState {
  /** Which crop. */ kind: CropId
  /** Growth days gained, 0..growthDays; ripe when days == growthDays. */ days: number
  /** True once it withered at a season change; only a hoe clears it. */ withered: boolean
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
}

/**
 * Dynamic state of one tilled tile. A plot exists if and only if the tile is tilled soil;
 * an untouched tile has no entry (rule 5.4).
 */
export interface Plot {
  /** Watered today; cleared at day end. */ watered: boolean
  /** The crop on it, or null for empty tilled soil. */ crop: CropState | null
  /** Absent means no compost. */ compost?: CompostKind
}

/** One animal of a pen. */
export interface Animal {
  /** 0..HAPPY_MAX. */ happiness: number
  /** Tended today; cleared at day end. */ tended: boolean
  /** Rarity of the waiting product, or null. */ product: Rarity | null
}

/** A placed pen, PEN_SIZE tiles square. */
export interface Pen {
  /** Null exactly when it is empty. */ species: SpeciesId | null
  /** Servings, 0..TROUGH_MAX. */ trough: number
  /** In the order they moved in, at most PEN_ANIMALS. */ animals: Animal[]
}

/** A placed orchard tree on one tile. */
export interface OrchardTree {
  kind: TreeId
  /** 0..TREE_GROWTH_DAYS + TREE_FRUIT_DAYS; ripe at the top. */ days: number
  /** Ripe trees only. Absent means common; 'common' itself is never written. */ rarity?: Rarity
}

/** A cast that is still in the water. Transient, never saved. */
export interface FishingLine {
  tx: number
  ty: number
  /** clockMs of the bite. */ biteAt: number
}

/** One item at work. */
export interface MachineLoad {
  item: RawId
  /** Absent means common; 'common' itself is never written. */ rarity?: Rarity
  /** Farm minute it is done. */ readyAt: number
}

/** A placed machine. */
export interface Machine {
  kind: MachineId
  load: MachineLoad | null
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
  /** Energy, 0..`maxEnergy(state)`. */ energy: number
  /** Done today. */ today: Tally
  /** Done this season. */ thisSeason: Tally
  /** Casts today, 0..MAX_CASTS. */ casts: number
  /** Done this year. */ thisYear: Tally
  /** Worn by this player. */ coat: CoatColour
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
  /** The cast in the water, or null. */ line: FishingLine | null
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
  /** Fixed world settings. */ settings: WorldSettings
  /** Farm-wide upgrade levels. */ upgrades: Record<UpgradeLine, UpgradeLevel>
  /** Tile indices of laid channels, ascending, unique. */ channels: number[]
  /** Progress on this season's board. */ orders: OrdersState
  /** Season ribbons earned, 0..MAX_RIBBONS each. */ ribbons: Record<Season, number>
  /** Seeds drawn from mystery bags so far. */ packDraws: number
  /** A mystery pack was bought today; cleared at day end. */ packBought: boolean
  /** Marks by tile index; null = cleared; no key = as the seed says. */ objects: Record<string, FieldObject | null>
  /** Storage chests by tile index, CHEST_SLOTS slots each. */ chests: Record<string, InventorySlot[]>
  /** The home field has no generated objects (farms from save 2). */ clearHome: boolean
  /** Pens by the index of their top-left tile. */ pens: Record<string, Pen>
  /** Orchard trees by tile index. */ trees: Record<string, OrchardTree>
  /** Fences, gates and slabs by tile index. */ decor: Record<string, DecorId>
  /** Machines by tile index. */ machines: Record<string, Machine>
  /** Most players ever present at once, 1..MAX_PLAYERS. */ mostPlayers: number
  /** XP, 0..the last entry of SKILL_LEVELS. */ skills: Record<SkillLine, number>
  /** One entry per product and rarity ever booked, in first-booked order. */ log: ItemStack[]
  /** Progress on this year's goals. */ goals: GoalsState
  /** Year goals finished, 0..MAX_STAMPS. */ stamps: number
  /** Colour of the house. */ house: HouseColour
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

/** Uses the selected hotbar item on a target tile. */
export interface UseItemIntent extends IntentBase {
  /** Discriminator. */ type: 'useItem'
  /** Target column. */ tx: number
  /** Target row. */ ty: number
}

/** Takes a ripe crop, the waiting products of a pen, ripe fruit or a machine's product from a target tile. Needs no tool. */
export interface HarvestIntent extends IntentBase {
  /** Discriminator. */ type: 'harvest'
  /** Target column. */ tx: number
  /** Target row. */ ty: number
}

/** Buys seeds or other goods at the shop counter with the shared gold. */
export interface BuyIntent extends IntentBase {
  /** Discriminator. */ type: 'buy'
  /** What it sells. */ item: ShopItemId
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

/** Hands produce from a slot to a `deliver` order at the board (almanac.md rule 3.5). */
export interface DeliverIntent extends IntentBase {
  type: 'deliver'
  order: OrderIndex
  /** Source slot, 0..INVENTORY_SLOTS-1. */ slot: number
  /** 1..MAX_STACK, at most the stack's count; only what the order still needs is taken. */ count: number
}

/** Buys the next level of an upgrade line at the shop counter (almanac.md rule 4). */
export interface UpgradeIntent extends IntentBase {
  type: 'upgrade'
  line: UpgradeLine
  /** The level the player saw on the button, 2 or 3: refused if somebody bought it first. */ level: UpgradeLevel
}

/** Buys the day's mystery pack at the shop counter (almanac.md rule 17). */
export interface BuyPackIntent extends IntentBase {
  type: 'buyPack'
  size: PackSize
}

/** A co-op signal; changes nothing (almanac.md rule 7). */
export interface PingIntent extends IntentBase {
  type: 'ping'
  kind: 'look' | 'cheer'
  tx: number
  ty: number
}

/** Moves items between the bag and the chest on a tile (clearing.md rule 6.6). */
export interface StoreIntent extends IntentBase {
  type: 'store'
  to: 'chest' | 'bag'
  tx: number
  ty: number
  /** Slot of the side the items leave: 0..INVENTORY_SLOTS-1 or 0..CHEST_SLOTS-1. */ slot: number
  /** What the player saw there: refused if somebody changed it first. */ item: ItemId
  /** 1..MAX_STACK, at most the stack's count. */ count: number
}

/** Tidies the bag below the hotbar (clearing.md rule 7.1). */
export interface SortBagIntent extends IntentBase {
  type: 'sortBag'
}

/** Tends the next untended animal of the pen on a tile (stock.md rule 4.2). */
export interface TendIntent extends IntentBase {
  type: 'tend'
  tx: number
  ty: number
}

/** Throws the line onto a water tile (pantry.md rule 1.2). */
export interface CastIntent extends IntentBase {
  type: 'cast'
  tx: number
  ty: number
}

/** Ends the line (pantry.md rule 2). */
export interface ReelIntent extends IntentBase {
  type: 'reel'
  /** Ripples met. */ hits: 0 | 1 | 2 | 3
}

/** Paints the house (ledger.md rule 6.2). */
export interface PaintHouseIntent extends IntentBase {
  type: 'paintHouse'
  colour: HouseColour
}

/** Puts a coat on the acting player (ledger.md rule 6.4). */
export interface WearCoatIntent extends IntentBase {
  type: 'wearCoat'
  colour: CoatColour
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
  | DeliverIntent
  | UpgradeIntent
  | BuyPackIntent
  | PingIntent
  | StoreIntent
  | SortBagIntent
  | TendIntent
  | CastIntent
  | ReelIntent
  | PaintHouseIntent
  | WearCoatIntent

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
  | 'notAtBoard'
  | 'orderDone'
  | 'wrongItem'
  | 'cannotPlace'
  | 'maxLevel'
  | 'alreadyUpgraded'
  | 'packSoldOut'
  | 'overgrown'
  | 'nothingToClear'
  | 'wrongTool'
  | 'toolTooWeak'
  | 'chestLimit'
  | 'cutsOff'
  | 'chestNotEmpty'
  | 'notAtChest'
  | 'chestFull'
  | 'cannotStore'
  | 'limitReached'
  | 'penFull'
  | 'troughFull'
  | 'nothingToTend'
  | 'alreadyComposted'
  | 'alreadyOwned'
  | 'notWater'
  | 'lineOut'
  | 'noLine'
  | 'noBite'
  | 'machineBusy'
  | 'notReady'
  | 'colourLocked'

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
  /** Produce items added, 1..4. */ count: number
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
  /** True if the RNG bonus item was added. */ bonus: boolean
  /** True if the crop stays and regrows. */ regrows: boolean
  /** True if a wild crop gave one seed back. */ seedBack: boolean
}

/** Goods were bought at the counter. */
export interface BoughtEvent extends EventBase {
  /** Discriminator. */ type: 'bought'
  /** Buyer. */ playerId: string
  /** What it sells. */ item: ShopItemId
  /** How many. */ count: number
  /** Gold taken from the shared wallet. */ cost: number
}

/** Produce went into the bin. */
export interface ShippedEvent extends EventBase {
  /** Discriminator. */ type: 'shipped'
  /** Shipper. */ playerId: string
  /** Produce item. */ item: ProduceId
  /** How many. */ count: number
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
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
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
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
  /** The new day's weather. */ weather: Weather
  /** Gold paid back for unfinished deliveries; 0 unless the season changed. */ paidBack: number
  /** Today's tallies, ascending id (almanac.md rule 6.3). */ tallies: TallyRow[]
  /** The ended season's tallies on a season change, else null. */ seasonTallies: TallyRow[] | null
  /** Animals that did not eat (stock.md rule 9). */ unfed: number
  /** Skill levels gained tonight, line order, then rising (ledger.md rule 1.7). */ skillUps: SkillUp[]
  /** The ended year when winter became spring, else null (ledger.md rule 5). */ yearEnd: YearEnd | null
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

/** Produce was handed to an order. */
export interface DeliveredEvent extends EventBase {
  type: 'delivered'
  playerId: string
  order: OrderIndex
  item: ProduceId
  count: number
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
  /** Sell value of the items, rarity included. */ value: number
}

/** An order reached its amount and paid its reward. */
export interface OrderDoneEvent extends EventBase {
  type: 'orderDone'
  order: OrderIndex
  reward: number
  /** True if it was the last open order, so the season's ribbon was earned. */ ribbon: boolean
}

/** The farm bought an upgrade. */
export interface UpgradedEvent extends EventBase {
  type: 'upgraded'
  playerId: string
  line: UpgradeLine
  /** The new level. */ level: UpgradeLevel
  cost: number
}

/** A channel was laid. */
export interface ChannelLaidEvent extends TileEventBase {
  type: 'channelLaid'
}

/** A channel was lifted back into the bag. */
export interface ChannelLiftedEvent extends TileEventBase {
  type: 'channelLifted'
}

/** A clearing tool hit an object. */
export interface ObjectHitEvent extends TileEventBase {
  type: 'objectHit'
  kind: ObjectKind
  /** Hits left; 0 = removed. */ left: number
}

/** A chest was placed. */
export interface ChestPlacedEvent extends TileEventBase {
  type: 'chestPlaced'
}

/** An empty chest was lifted back into the bag. */
export interface ChestLiftedEvent extends TileEventBase {
  type: 'chestLifted'
}

/** Items moved between a bag and the chest on the tile. */
export interface StoredEvent extends TileEventBase {
  type: 'stored'
  to: 'chest' | 'bag'
  item: ItemId
  count: number
}

/** A fixture was placed, or an animal moved in from its crate. */
export interface PlacedEvent extends TileEventBase {
  type: 'placed'
  item: StockItemId | MachineId
}

/** A fixture went back into the bag, or an animal into its crate. */
export interface LiftedEvent extends TileEventBase {
  type: 'lifted'
  item: StockItemId | MachineId
}

/** Feed went into a trough. */
export interface FedEvent extends TileEventBase {
  type: 'fed'
  item: ItemId
  /** Items used. */ count: number
  /** Servings added. */ servings: number
}

/** An animal was tended. */
export interface TendedEvent extends TileEventBase {
  type: 'tended'
  species: SpeciesId
  happiness: number
}

/** A product or fruit went into the bag; one event for each product, tree or machine. */
export interface CollectedEvent extends TileEventBase {
  type: 'collected'
  item: StockProductId | TreeId | ProductId
  count: number
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
}

/** A line went into the water. */
export interface LineCastEvent extends TileEventBase {
  type: 'lineCast'
}

/** A line came in by `reel`. */
export interface ReeledEvent extends TileEventBase {
  type: 'reeled'
  /** Null: it got away, or did not fit. */ fish: FishId | null
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
}

/** A raw item went into a machine. */
export interface MachineLoadedEvent extends TileEventBase {
  type: 'machineLoaded'
  kind: MachineId
  item: RawId
  /** Absent means common; 'common' itself is never written. Read it with `rarityOf`. */ rarity?: Rarity
}

/** A plot got compost. */
export interface CompostedEvent extends TileEventBase {
  type: 'composted'
  kind: CompostKind
}

/** A player pinged a tile or cheered. */
export interface PingedEvent extends TileEventBase {
  type: 'pinged'
  kind: 'look' | 'cheer'
}

/** A mystery pack was bought and opened. */
export interface PackOpenedEvent extends EventBase {
  type: 'packOpened'
  playerId: string
  size: PackSize
  /** In draw order. */ seeds: SeedId[]
  cost: number
}

/** A year goal reached its amount and gave a stamp (ledger.md rule 4.7). */
export interface GoalDoneEvent extends EventBase {
  type: 'goalDone'
  /** 0..GOALS_PER_YEAR-1. */ goal: number
  /** The farm's new total. */ stamps: number
}

/** A player painted the house. */
export interface HousePaintedEvent extends EventBase {
  type: 'housePainted'
  playerId: string
  colour: HouseColour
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
  | DeliveredEvent
  | OrderDoneEvent
  | UpgradedEvent
  | ChannelLaidEvent
  | ChannelLiftedEvent
  | PingedEvent
  | PackOpenedEvent
  | ObjectHitEvent
  | ChestPlacedEvent
  | ChestLiftedEvent
  | StoredEvent
  | PlacedEvent
  | LiftedEvent
  | FedEvent
  | TendedEvent
  | CollectedEvent
  | CompostedEvent
  | LineCastEvent
  | ReeledEvent
  | MachineLoadedEvent
  | GoalDoneEvent
  | HousePaintedEvent
  | RejectedEvent

/** The discriminator values of GameEvent. */
export type GameEventType = GameEvent['type']

/** Version 7 save (rule 17, almanac.md rule 10, clearing.md rule 11, stock.md rule 11, pantry.md rule 9, ledger.md rule 9). Holds the farm and every player record; no transient fields. */
export interface FarmSave {
  /** Save format version, SAVE_VERSION. */ version: 7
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
  settings: WorldSettings
  upgrades: Record<UpgradeLine, UpgradeLevel>
  channels: number[]
  orders: OrdersState
  ribbons: Record<Season, number>
  packDraws: number
  packBought: boolean
  objects: Record<string, FieldObject | null>
  chests: Record<string, InventorySlot[]>
  clearHome: boolean
  pens: Record<string, Pen>
  trees: Record<string, OrchardTree>
  decor: Record<string, DecorId>
  machines: Record<string, Machine>
  mostPlayers: number
  skills: Record<SkillLine, number>
  log: ItemStack[]
  goals: GoalsState
  stamps: number
  house: HouseColour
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

/** One item on sale today. */
export interface ShopOffer {
  /** What it sells. */ item: ShopItemId
  /** Gold each. */ price: number
}

/** Result of replay. */
export interface ReplayResult {
  /** Final state. */ state: FarmState
  /** Every event emitted, in order. */ events: GameEvent[]
}
