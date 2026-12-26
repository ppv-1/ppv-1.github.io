// Every rule number of the farm engine (specs/farm/game.md rule 2), with the names the spec gives them.
// index.ts re-exports this whole file, so only spec-named constants and the feature switches belong here.
import { addClearingFields } from './save-clearing.ts'
import { addLedgerFields } from './save-ledger.ts'
import { addPantryFields } from './save-pantry.ts'
import { addStockFields } from './save-stock.ts'
import type {
  CoatColour,
  CropDef,
  CropId,
  FishId,
  HouseColour,
  ItemId,
  LogCategoryId,
  MachineId,
  MaterialId,
  ObjectKind,
  PackCropId,
  PackSize,
  ProductId,
  Rarity,
  RawId,
  SaveMigration,
  Season,
  SeedId,
  ShopCropId,
  SkillLine,
  SpeciesDef,
  SpeciesId,
  StockProductId,
  Tally,
  ToolId,
  TreeDef,
  TreeId,
  UpgradeLevel,
  UpgradeLine,
  Weather,
  WildCropId,
  WorldSettings,
} from './types.ts'

// Time (rules 1 and 3)
export const TICK_MS = 10
export const MS_PER_GAME_MINUTE = 400
/** 06:00. */
export const DAY_START_MINUTE = 360
/** 06:00 to 02:00 next morning. */
export const DAY_LENGTH_MINUTES = 1200
/** 480000 ms, 8 real minutes. */
export const MS_PER_DAY = DAY_LENGTH_MINUTES * MS_PER_GAME_MINUTE
export const MINUTES_PER_HOUR = 60
export const HOURS_PER_DAY = 24
export const DAYS_PER_SEASON = 7
/** Calendar order. */
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter']
export const FIRST_YEAR = 1
/** Rules 17.2 and 17.6: the year saturates here; four digits, far inside the uint16 `year` field. */
export const MAX_YEAR = 9999

// Map (rule 5)
export const MAP_W = 96
export const MAP_H = 64
/** clearing.md rule 1.1, row 0 at the top. Legend in rule 5.2; map.ts owns the char-to-terrain table. */
export const MAP_ROWS: readonly string[] = [
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'F.#######...#####.............~~~~~....F.......................................................F',
  'F.#######...#####............~~~~~~~T..F..TTT..................................................F',
  'F.#######...##S##............~~~~~~~...F..........................T............................F',
  'F.###D###...====Q....B........~~~~~....F.........................TT............................F',
  'F==31=24=======================================================..T.............................F',
  'F...................=..................F......................=..T.............................F',
  'F...................=..................F......................=..TT............................F',
  'F...................=..................F......................=...T............................F',
  'F...................=.................TF......................=................................F',
  'F...................=..................F......................=................................F',
  'F...................=..................F.T....TTTT............=.........................T..T...F',
  'FT..................=..................F.T.....T.T............=.........................TTTT...F',
  'FT..................=FFFFFFF...........F.......T.T............=................................F',
  'F...................=..................F......................=................................F',
  'F...................=..................F......................=................................F',
  'F..........T........=..................F......................=......TTT.......................F',
  'F...................=..................F......................=........T.......................F',
  'F...................=..................F.T....................=........T.......................F',
  'F...................=..........T.......F......................=................................F',
  'F...................=..................F......................=..............T.................F',
  'F...................=..................F.......TT.............=..T..........TT.................F',
  'F...................=..................F........T.............=.TT.........TTT.................F',
  'F................T..=..................F........T.............=.T............T.................F',
  'F...................=..................F........T.............=................................F',
  'F...................=..................F........TT............=.........TTT......TTT...........F',
  'F...................=.....TT...........F.........T............=...........T......TTT...........F',
  'FFFFFFFFFFFFFFFFFFFF=FFFFFFFFFFFFFFFFFFF......................=...........T......TT............F',
  'F...................=.........................................=................................F',
  'F.T.................=..........T..T.......~~~~~~~~............=................................F',
  'F...................=..........T........~~~~~~~~~~~~~~........=................................F',
  'F.........TTT.......=..........T.....~~~~~~~~~~~~~~~~~~~......=................................F',
  'F.........TT........=..........TT..~~~~~~~~~~~~~~~~~~~~~......=................................F',
  'F..........T........=................~~~~~~~~~~~~~~~~~~~~~....=................................F',
  'F...................=..............~~~~~~~~~~~~~~~~~~~~~~~....=................................F',
  'F.......TT..........=..............~~~~~~~~~~~~~~~~~~~~~~.....=................................F',
  'F........T..........=...............~~~~~~~~~~~~~~~~~~~~~~....=.TT.............................F',
  'F...................=..............~~~~~~~~~~~~~~~~~~~~~~~....=.TT.............................F',
  'F...................=...............~~~~~~~~~~~~~~~~~~~~~.....=.TT.............................F',
  'F...................=.................~~~~~~~~~~~~~~~~~.......=.TT........T....................F',
  'F...................=..................~~~~~~~~~~~~~~~........=...........TTT..................F',
  'F...................=....................~~~~~~~~~~~..........=...........T....................F',
  'F...................=.........................................=...........T....................F',
  'F...................=.........................................=................................F',
  'F...................===========================================...........................TT...F',
  'F..........................................................................................TTT.F',
  'F.........................................................................................TTTT.F',
  'F........................................T..................................................T..F',
  'F..............................................................................................F',
  'F..................................TT.TT.......................................................F',
  'F................................TTT...........................................................F',
  'F...............................TTT.....................T.........TT...........................F',
  'F................................T..................TT..T..........TTTTT.......................F',
  'F................................T...............TTTTT..TTTTT..................................F',
  'F.................................................TTTTT..T.....................................F',
  'F....................................................T.........................................F',
  'F...TTT..............................................T.........................................F',
  'F....TT.......................T......................T.........................................F',
  'F.....T.......................TT.....................T.........................................F',
  'F.............................TTT..............................................................F',
  'F..............................T.....................TT............T..T........................F',
  'F....................................................TT............TTTT........................F',
  'F..............................................................................................F',
  'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
]

// Movement and reach (rules 6 and 7)
export const UNITS_PER_TILE = 1000
/** Chebyshev distance in tiles. */
export const REACH = 1

// Energy (rule 10)
export const MAX_ENERGY = 100
export const PASS_OUT_ENERGY = 50
export const ENERGY_HOE = 4
export const ENERGY_WATER = 2
export const ENERGY_PLANT = 1
export const ENERGY_HARVEST = 1

// Economy (rule 11)
export const STARTING_GOLD = 150
export const MAX_GOLD = 999999999
/** Rules 17.2 and 17.6: items per bin entry, saturating; inside the uint32 bin `count` field and far above a day of shipping. */
export const MAX_BIN_COUNT = 999999
export const STARTER_SEED: SeedId = 'dewbulbSeed'
export const STARTER_SEED_COUNT = 9
/** 07:00, inclusive. */
export const SHOP_OPEN_MINUTE = 420
/** 18:00, exclusive. */
export const SHOP_CLOSE_MINUTE = 1080

// Inventory and players (rules 12 and 13)
export const INVENTORY_SLOTS = 24
/** The hotbar is slots 0..HOTBAR_SLOTS - 1. */
export const HOTBAR_SLOTS = 8
export const MAX_STACK = 99
export const TOOL_STACK = 1
export const MAX_PLAYERS = 4
/** UTF-16 code units; the minimum is 1. */
export const MAX_NAME_LENGTH = 16
/** UTF-16 code units; the minimum is 1. */
export const MAX_PLAYER_ID_LENGTH = 32

// Crops (rules 8 and 9)
/** Seed, sprout, growing, ripe. */
export const GROWTH_STAGES = 4
/** Chance in percent of one bonus produce on a harvest. */
export const HARVEST_BONUS_PERCENT = 10

// RNG and hashing (rules 14 and 18)
export const RNG_INCREMENT = 0x6d2b79f5
export const FNV_OFFSET = 0x811c9dc5
export const FNV_PRIME = 0x01000193

// Almanac update (specs/farm/almanac.md rule 12)
export const DEFAULT_SETTINGS: Readonly<WorldSettings> = {
  dayMinutes: 8,
  seasonDays: 7,
  weather: 'full',
  orders: 'normal',
  energy: 100,
  recap: 'full',
  moveSpeed: 'normal',
  rarity: 'normal',
  overgrowth: 'light',
}
/** Every allowed value per setting, in the order of almanac.md rule 14.1; the wire format uses the positions. */
export const SETTING_VALUES: { readonly [K in keyof WorldSettings]: readonly WorldSettings[K][] } = {
  dayMinutes: [6, 8, 12, 16],
  seasonDays: [7, 14],
  weather: ['off', 'gentle', 'full'],
  orders: ['off', 'easy', 'normal', 'hard'],
  energy: [100, 150, 200],
  recap: ['off', 'topOnly', 'full'],
  moveSpeed: ['slow', 'normal', 'brisk', 'fast'],
  rarity: ['off', 'normal', 'lucky'],
  overgrowth: ['off', 'light', 'wild'],
}
export const STARTING_GOLD_CHOICES: readonly number[] = [150, 500, 1500]
/** Units per tick. */
export const MOVE_SPEED_UNITS: Readonly<Record<WorldSettings['moveSpeed'], number>> = { slow: 25, normal: 40, brisk: 50, fast: 80 }
/** Units per tick while running (game.md rule 6.11): 1.8 times walking, but never above `fast` (almanac.md rule 14.13). */
export const RUN_SPEED_UNITS: Readonly<Record<WorldSettings['moveSpeed'], number>> = { slow: 45, normal: 72, brisk: 80, fast: 80 }

export const STREAM_STEP = 0x9e3779b1
export const WEATHER_SALT = 0x57454154
export const ORDER_SALT = 0x4f524452
export const RARITY_SALT = 0x52415245
export const PACK_SALT = 0x5041434b

export const WEATHERS: readonly Weather[] = ['clear', 'rain', 'storm', 'bright', 'frost']
/** Percent, in WEATHERS order. */
export const WEATHER_CHANCES: Readonly<Record<Season, readonly number[]>> = {
  spring: [45, 35, 5, 15, 0],
  summer: [45, 15, 10, 30, 0],
  autumn: [45, 30, 10, 10, 5],
  winter: [40, 15, 0, 20, 25],
}
export const STORM_GROWTH_DAYS = 2
export const BRIGHT_BONUS_PERCENT = 30

export const ORDERS_PER_SEASON = 5
export const ORDER_YEAR_CAP = 5
export const ORDER_SMALL: Readonly<Record<ShopCropId, number>> = { dewbulb: 5, sunpod: 4, flarecurl: 5, brindlehusk: 5, duskgourd: 4, snowknot: 8 }
/** No sunpod: the large order never asks for a crop that regrows. */
export const ORDER_LARGE: Readonly<Partial<Record<ShopCropId, number>>> = { dewbulb: 10, flarecurl: 10, brindlehusk: 12, duskgourd: 8, snowknot: 16 }
export const ORDER_HARVEST = 15
export const ORDER_BIG_DAY: Readonly<Record<Season, number>> = { spring: 250, summer: 600, autumn: 800, winter: 800 }
export const ORDER_SMALL_SPREAD = 3
export const ORDER_LARGE_SPREAD = 5
export const ORDER_HARVEST_SPREAD = 5
export const REWARD_SMALL_PERCENT = 150
export const REWARD_LARGE_PERCENT = 175
export const REWARD_PER_HARVEST = 10
export const REWARD_BIG_DAY_PERCENT = 40
/** Order amounts in percent; null: no orders on this farm. */
export const ORDER_PERCENT: Readonly<Record<WorldSettings['orders'], number | null>> = { off: null, easy: 50, normal: 100, hard: 150 }

/** Indexed by level - 1, like every per-level table here. */
export const SWATH_WIDTH: readonly number[] = [1, 3, 5]
export const SWATH_MAX_ENERGY: Readonly<Record<Exclude<UpgradeLine, 'sluice' | 'energy' | 'withyRod'>, readonly number[]>> = {
  hoe: [4, 8, 10],
  wateringCan: [2, 4, 5],
  basket: [1, 2, 3],
  tanglehook: [2, 4, 5],
  rubblemaul: [2, 4, 5],
}
/** Price of level 2, then of level 3. */
export const UPGRADE_PRICES: Readonly<Record<UpgradeLine, readonly number[]>> = {
  hoe: [300, 1500],
  wateringCan: [500, 2500],
  basket: [400, 2000],
  sluice: [800, 2500],
  tanglehook: [250, 1200],
  rubblemaul: [250, 1200],
  energy: [1000, 4000],
  withyRod: [800, 3000],
}
export const MAX_UPGRADE_LEVEL: UpgradeLevel = 3
/** almanac.md rule 4.7: each level of the energy line adds this to `settings.energy`, up to the cap. */
export const UPGRADE_ENERGY = 50
export const UPGRADE_ENERGY_CAP = 200
export const SLUICE_REACH: readonly number[] = [12, 28, 52]
export const CHANNEL_PRICE = 30
export const ENERGY_CHANNEL = 2

/** Lowest first. */
export const RARITIES: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic']
export const RARITY_PER_MILLE: Readonly<Record<Rarity, number>> = { common: 780, rare: 160, epic: 45, legendary: 12, mythic: 3 }
export const RARITY_YIELD: Readonly<Record<Rarity, number>> = { common: 1, rare: 1, epic: 2, legendary: 2, mythic: 3 }
export const RARITY_PRICE_PERCENT: Readonly<Record<Rarity, number>> = { common: 100, rare: 150, epic: 200, legendary: 350, mythic: 700 }
export const CHARM_LUCK = 2
export const MAX_LUCK = 4

export const PACK_PRICES: Readonly<Record<PackSize, number>> = { 3: 150, 5: 250, 10: 500 }
/** Seeds of each kind in one bag of 20, in shuffle order (almanac.md rule 17.3a). */
export const PACK_BAG: Readonly<Record<PackCropId, number>> = { mistcup: 4, zestroot: 4, hastebloom: 4, charmwort: 3, echopod: 3, gildplum: 2 }
export const ZESTROOT_ENERGY = 20
export const MAX_PACK_DRAWS = 999999999
export const MAX_RIBBONS = 9999
export const MAX_TALLY = 999999999
/** almanac.md rule 7.1 and 7.2: a `look` mark lasts this long; a client sends at most one ping per cooldown. */
export const PING_MS = 3000
export const PING_COOLDOWN_MS = 1000

/** Version 1 to 2: every new field at its new-farm value. A wrong `players` shape throws, so the save is refused. */
function addAlmanacFields(save: Record<string, unknown>): Record<string, unknown> {
  const zero = (): Record<string, number> => ({ earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0 })
  const players = save.players as Record<string, unknown>[]
  return {
    ...save,
    version: 2,
    players: players.map((p) => ({ ...p, today: zero(), thisSeason: zero() })),
    settings: { ...DEFAULT_SETTINGS },
    upgrades: { hoe: 1, wateringCan: 1, basket: 1, sluice: 1 },
    channels: [],
    orders: { size: 1, progress: [0, 0, 0, 0, 0] },
    ribbons: { spring: 0, summer: 0, autumn: 0, winter: 0 },
    packDraws: 0,
    packBought: false,
  }
}

/** Version 6 to 7: the energy and the rod line, not bought yet (almanac.md rules 4.7 and 4.8). */
function addNewLines(save: Record<string, unknown>): Record<string, unknown> {
  return { ...save, version: 7, upgrades: { ...(save.upgrades as object), energy: 1, withyRod: 1 } }
}

// Clearing update (specs/farm/clearing.md rule 13)
/**
 * One switch per feature, all on since the single release of the four updates. The shared files check them, so a module whose switch is off has
 * no effect. A test turns one off with `vi.mock('./constants.ts', async (original) => ({ ...(await original()), OVERGROWTH_ON: false }))`.
 */
export const OVERGROWTH_ON: boolean = true
export const CLEARING_TOOLS_ON: boolean = true
export const WILD_SEEDS_ON: boolean = true
export const STORAGE_ON: boolean = true

/** The home field is x < HOME_W and y < HOME_H; its rows y <= CLEAR_ROWS never grow anything by themselves. */
export const HOME_W = 40
export const HOME_H = 28
export const CLEAR_ROWS = 10
export const OBJECT_SALT = 0x4f424a53
export const REGROW_SALT = 0x52475257
/** Rule 3.1, in table order. `level` is the level the tool's line needs; a cache drops the seeds of `cacheAt` instead. */
export const OBJECTS: Readonly<
  Record<ObjectKind, { name: string; hp: number; tool: Extract<ToolId, 'tanglehook' | 'rubblemaul'>; level: UpgradeLevel; drop: MaterialId | null; amount: number }>
> = {
  weed: { name: 'Weed', hp: 1, tool: 'tanglehook', level: 1, drop: 'fibre', amount: 1 },
  log: { name: 'Log', hp: 3, tool: 'tanglehook', level: 1, drop: 'wood', amount: 2 },
  rock: { name: 'Rock', hp: 2, tool: 'rubblemaul', level: 1, drop: 'stone', amount: 1 },
  stump: { name: 'Stump', hp: 5, tool: 'tanglehook', level: 2, drop: 'wood', amount: 4 },
  boulder: { name: 'Boulder', hp: 6, tool: 'rubblemaul', level: 2, drop: 'stone', amount: 4 },
  cache: { name: 'Seed mound', hp: 3, tool: 'tanglehook', level: 1, drop: null, amount: 0 },
}
/**
 * Rules 3.4d to f, the patches: how full a place is and which kinds lead there. All of it is part of the save format after release (rule 3.5).
 * Tuned so that over many seeds the new land is 50 % full on `light` and 70 % on `wild`, and the home field 8 % and 16 %.
 */
export const PATCH_SALT = 0x50415443
/** Side of a cell of the slanted grid; a tile step is the square root of 5 long there, so a cell is about 4.5 tiles. */
export const PATCH_CELL = 10
/** Numbers the blocks of 2 x 2 cells row by row; more than one row has. */
export const PATCH_ROW = 32
/** Per mille of tiles with an object for each point of the first field. */
export const PATCH_SLOPE = 4
/** `fill = SLOPE * field - less`, kept within `least` and `most` (per mille); the home field gets `homePercent` of it. */
export const PATCH_FILL: Readonly<Record<'light' | 'wild', Readonly<Record<'less' | 'least' | 'most' | 'homePercent', number>>>> = {
  light: { less: 1490, least: 40, most: 940, homePercent: 16 },
  wild: { less: 1060, least: 140, most: 960, homePercent: 23 },
}
/** The patch where the second field is under `under`: thicket, fallen logs, weed meadow, rock field. Percent of each kind. */
export const PATCHES: readonly Readonly<{ under: number } & Record<Exclude<ObjectKind, 'cache'>, number>>[] = [
  { under: 325, weed: 34, log: 36, rock: 0, stump: 30, boulder: 0 },
  { under: 410, weed: 28, log: 62, rock: 0, stump: 10, boulder: 0 },
  { under: 605, weed: 92, log: 4, rock: 4, stump: 0, boulder: 0 },
  { under: 1000, weed: 12, log: 0, rock: 65, stump: 0, boulder: 23 },
]
/** Draws a night. */
export const REGROW_TRIES: Readonly<Record<WorldSettings['overgrowth'], number>> = { off: 0, light: 8, wild: 20 }
/** Tiles. */
export const REGROW_GAP = 3

export const CACHE_SALT = 0x43414348
export const SEED_BACK_SALT = 0x53454544
/** Steps from the house door where the middle and the far band begin. */
export const CACHE_DEPTHS: readonly number[] = [60, 100]
/** Near, middle, far. */
export const CACHES_PER_BAND: readonly number[] = [2, 5, 7]
/** Near, middle, far. */
export const CACHE_MIN_SEEDS: readonly number[] = [1, 1, 2]
export const CACHE_COUNT = 14
/** Tiles. */
export const CACHE_GAP = 6
export const WILD_CROPS: readonly WildCropId[] = ['larkspindle', 'emberquill', 'tawnyburr', 'hushcap']
export const SEED_BACK_PERCENT = 75

export const ENERGY_TANGLEHOOK = 2
export const ENERGY_RUBBLEMAUL = 2
/** Price of level 2, then of level 3, beside UPGRADE_PRICES. Free with `overgrowth` off (rule 5.4). */
export const UPGRADE_MATERIALS: Readonly<Record<UpgradeLine, readonly MaterialCost[]>> = {
  hoe: [{}, {}],
  wateringCan: [{}, {}],
  basket: [{}, {}],
  sluice: [{}, {}],
  tanglehook: [
    { wood: 10, fibre: 10 },
    { wood: 40, fibre: 30 },
  ],
  rubblemaul: [
    { wood: 10, stone: 10 },
    { wood: 40, stone: 60 },
  ],
  energy: [{}, {}],
  withyRod: [{}, {}],
}
export type MaterialCost = Readonly<Partial<Record<MaterialId, number>>>

export const CHEST_PRICE = 100
/** For one chest. */
export const CHEST_MATERIALS: MaterialCost = { wood: 10, fibre: 5 }
export const CHEST_SLOTS = 24
export const MAX_CHESTS = 8
export const ENERGY_CHEST = 2

// Stock update (specs/farm/stock.md rule 13)
/** One switch per pull request 1 to 5 of stock.md; as the clearing switches above. PR 0 has nothing to switch. */
export const PENS_ON: boolean = true
export const ORCHARD_ON: boolean = true
export const COMPOST_ON: boolean = true
export const DECOR_ON: boolean = true
export const STOCK_ORDERS_ON: boolean = true

/** Rule 3.1, in table order. */
export const SPECIES: Readonly<Record<SpeciesId, SpeciesDef>> = {
  quibbin: { id: 'quibbin', name: 'Quibbin', price: 150, servings: 1, eats: ['snowknot', 'brindlehusk'], product: 'quibbinEgg', sellPrice: 20 },
  fennock: { id: 'fennock', name: 'Fennock', price: 400, servings: 2, eats: ['dewbulb', 'snowknot'], product: 'fennockFloss', sellPrice: 40 },
  lumbrel: { id: 'lumbrel', name: 'Lumbrel', price: 900, servings: 3, eats: ['sunpod', 'brindlehusk'], product: 'lumbrelCream', sellPrice: 70 },
}
/** Rule 6.1, in table order. */
export const TREES: Readonly<Record<TreeId, TreeDef>> = {
  veilpear: { id: 'veilpear', name: 'Veilpear', seasons: ['spring', 'summer'], saplingPrice: 300, sellPrice: 60 },
  rustquince: { id: 'rustquince', name: 'Rustquince', seasons: ['summer', 'autumn'], saplingPrice: 400, sellPrice: 80 },
  frostmedlar: { id: 'frostmedlar', name: 'Frostmedlar', seasons: ['autumn', 'winter'], saplingPrice: 500, sellPrice: 100 },
}

/** Tiles a side. */
export const PEN_SIZE = 3
export const PEN_ANIMALS = 3
export const MAX_PENS = 4
/** Servings. */
export const TROUGH_MAX = 15
export const PEN_PRICE = 400
export const PEN_WOOD = 40
export const PEN_STONE = 20
export const FEED_PRICE = 12
/** Servings of one liked crop; feed mix gives 1. */
export const FEED_PER_CROP = 5

/** The lowest from which one night of full care reaches HAPPY_PRODUCES (rule 3.3). */
export const HAPPY_START = 22
export const HAPPY_MAX = 100
/** Below this an animal makes nothing. */
export const HAPPY_PRODUCES = 30
export const HAPPY_TENDED = 8
export const HAPPY_LEFT_ALONE = -2
export const HAPPY_HUNGRY = -20
/** Rule 4.5: the luck factor from each happiness up, lowest first. */
export const HAPPY_LUCK: readonly { readonly from: number; readonly luck: number }[] = [
  { from: HAPPY_PRODUCES, luck: 1 },
  { from: 70, luck: 2 },
  { from: HAPPY_MAX, luck: 3 },
]

/** Nights from sapling to grown. */
export const TREE_GROWTH_DAYS = 4
/** Nights in season from grown to ripe. */
export const TREE_FRUIT_DAYS = 3
export const MAX_TREES = 24

export const COMPOST_PRICE = 10
export const COMPOST_FIBRE = 4
export const COMPOST_LUCK = 2
export const COMPOST_DAYS = 1

export const FENCE_PRICE = 5
export const FENCE_WOOD = 2
export const GATE_PRICE = 20
export const GATE_WOOD = 4
export const PAVER_PRICE = 5
export const PAVER_STONE = 2

/** Placing or lifting any fixture, and moving an animal in or out. */
export const ENERGY_PLACE = 1
export const ENERGY_FEED = 1
export const ENERGY_TEND = 1
export const ENERGY_COMPOST = 1

/** Rule 10.3. */
export const STOCK_ORDER_PERCENT: Readonly<Record<Exclude<WorldSettings['orders'], 'off'>, number>> = { easy: 50, normal: 70, hard: 90 }
export const REWARD_PER_TEND = 5
export const REWARD_PER_COLLECT = 10

// Pond and pantry update (specs/farm/pantry.md rule 11)
/** One switch per pull request 1 to 3 of pantry.md; as the clearing switches above. PR 0 and PR 4 have nothing to switch. */
export const FISHING_ON: boolean = true
export const MACHINES_ON: boolean = true
export const PANTRY_ORDERS_ON: boolean = true

export const ROD_PRICE = 400
export const ENERGY_CAST = 6
export const BITE_MIN_MS = 3000
/** Steps of TICK_MS. */
export const BITE_STEPS = 601
/** After the bite. */
export const REEL_MIN_MS = 2500
/** After the bite. */
export const REEL_MAX_MS = 8000
export const FISH_SALT = 0x46495348
export const CAST_STRIDE = 1000
/** Below CAST_STRIDE, so no two days share a stream. */
export const MAX_CASTS = 999
/** 18:00: a bite from here on is at night (rule 4.4). */
export const DUSK_MINUTE = 1080
/** almanac.md rule 4.8: a fish of at most this weight is scarce, and the level of the rod line multiplies its weight. */
export const SCARCE_WEIGHT = 20
export const ROD_SCARCE_FACTOR: readonly number[] = [1, 2, 3]
/** Luck factor by hits 0..3 (rule 4.6). */
export const HIT_LUCK: readonly number[] = [0, 0, 1, 2]
/** Rule 4.3, in table order. `sellPrice` is at common rarity. */
export const FISH: Readonly<
  Record<
    FishId,
    {
      name: string
      seasons: readonly Season[]
      weather: readonly Weather[] | 'any'
      time: 'any' | 'day' | 'night'
      pond: 'both' | 'home' | 'far'
      weight: number
      sellPrice: number
    }
  >
> = {
  siltwink: { name: 'Siltwink', seasons: SEASONS, weather: 'any', time: 'any', pond: 'both', weight: 40, sellPrice: 12 },
  reedmump: { name: 'Reedmump', seasons: ['spring', 'summer'], weather: 'any', time: 'any', pond: 'home', weight: 30, sellPrice: 18 },
  dapplegill: { name: 'Dapplegill', seasons: ['summer', 'autumn'], weather: 'any', time: 'day', pond: 'both', weight: 30, sellPrice: 20 },
  rainskit: { name: 'Rainskit', seasons: ['spring', 'summer', 'autumn'], weather: ['rain', 'storm'], time: 'any', pond: 'both', weight: 25, sellPrice: 35 },
  sunflick: { name: 'Sunflick', seasons: SEASONS, weather: ['bright'], time: 'day', pond: 'both', weight: 20, sellPrice: 40 },
  murkwhisk: { name: 'Murkwhisk', seasons: ['autumn', 'winter'], weather: 'any', time: 'night', pond: 'both', weight: 25, sellPrice: 30 },
  frostnib: { name: 'Frostnib', seasons: ['winter'], weather: 'any', time: 'any', pond: 'both', weight: 30, sellPrice: 26 },
  wickfin: { name: 'Wickfin', seasons: SEASONS, weather: 'any', time: 'night', pond: 'far', weight: 15, sellPrice: 45 },
  stormlug: { name: 'Stormlug', seasons: ['spring', 'summer', 'autumn'], weather: ['storm'], time: 'any', pond: 'far', weight: 10, sellPrice: 90 },
  moonladle: { name: 'Moonladle', seasons: ['autumn', 'winter'], weather: ['clear', 'frost'], time: 'night', pond: 'far', weight: 4, sellPrice: 160 },
}

/**
 * Rule 6.1, in table order. `takes` is a crop or fruit, an animal product or a fish. A product's id is the raw id plus `suffix`, its name
 * `pattern` with the raw name in it (null: names of their own), its common price `percent` of the raw one.
 */
export const MACHINES: Readonly<
  Record<
    MachineId,
    {
      name: string
      takes: 'plant' | 'animal' | 'fish'
      suffix: 'Cordial' | 'Dried' | 'Churned' | 'Smoked'
      pattern: string | null
      minutes: number
      percent: number
      price: number
      materials: MaterialCost
    }
  >
> = {
  pulpPress: { name: 'Pulp press', takes: 'plant', suffix: 'Cordial', pattern: '{raw} cordial', minutes: 360, percent: 150, price: 1200, materials: { wood: 15, stone: 5 } },
  sunRack: { name: 'Sun rack', takes: 'plant', suffix: 'Dried', pattern: 'Dried {raw}', minutes: 720, percent: 170, price: 1500, materials: { wood: 20 } },
  paddleChurn: { name: 'Paddle churn', takes: 'animal', suffix: 'Churned', pattern: null, minutes: 360, percent: 160, price: 1000, materials: { wood: 15, stone: 2 } },
  emberBox: { name: 'Ember box', takes: 'fish', suffix: 'Smoked', pattern: 'Smoked {raw}', minutes: 480, percent: 200, price: 800, materials: { wood: 5, stone: 20 } },
}
/** Of each kind, for one player; 1 more of each for every further one of `mostPlayers` (`machineLimit`). */
export const MAX_MACHINES = 4

export const ORDER_CATCH = 8
export const ORDER_CATCH_SPREAD = 4
export const REWARD_PER_CATCH = 15
export const ORDER_MAKE = 6
export const ORDER_MAKE_SPREAD = 3
export const REWARD_PER_MADE = 40
/** Placed machines from which a farm gets a `make` order. */
export const ORDER_MAKE_MACHINES = 4

// Ledger update (specs/farm/ledger.md rule 11)
/**
 * One switch per pull request 1 to 3 of ledger.md; as the clearing switches above. PR 0 and PR 4 have nothing to
 * switch. YEAR_GOALS_ON also covers stamps, house colours and coats.
 */
export const SKILLS_ON: boolean = true
export const LOG_ON: boolean = true
export const YEAR_GOALS_ON: boolean = true

export const SKILL_LINES: readonly SkillLine[] = ['field', 'stock', 'water', 'workshop']
/** XP needed for level 1, 2 and so on; XP stops at the last entry. */
export const SKILL_LEVELS: readonly number[] = [100, 350, 1000, 2200, 4500]
/**
 * Rule 1.2, in `Tally` order: the line that one count feeds and with how much XP. `repeats`: goal 3 may ask for it. `scales`: goal 3 asks for more
 * with more players (rule 4.4).
 */
export const WORK: Readonly<Record<keyof Tally, { line: SkillLine | null; xp: number; repeats: boolean; scales: boolean }>> = {
  earned: { line: null, xp: 0, repeats: false, scales: true },
  tilled: { line: 'field', xp: 2, repeats: false, scales: true },
  planted: { line: 'field', xp: 1, repeats: true, scales: true },
  watered: { line: 'water', xp: 1, repeats: true, scales: true },
  harvested: { line: 'field', xp: 2, repeats: true, scales: true },
  cleared: { line: 'workshop', xp: 2, repeats: false, scales: true },
  tended: { line: 'stock', xp: 5, repeats: true, scales: false },
  collected: { line: 'stock', xp: 3, repeats: true, scales: false },
  fished: { line: 'water', xp: 6, repeats: true, scales: true },
  made: { line: 'workshop', xp: 3, repeats: true, scales: false },
}
export type SkillPerk = 'energy' | 'rare' | 'speed' | 'machines'
/** Rule 2.1, indexed by level - 1. */
export const SKILL_PERKS: Readonly<Record<SkillLine, readonly SkillPerk[]>> = {
  field: ['energy', 'rare', 'speed', 'energy', 'rare'],
  stock: ['energy', 'rare', 'speed', 'energy', 'rare'],
  water: ['energy', 'rare', 'speed', 'energy', 'rare'],
  workshop: ['energy', 'machines', 'machines', 'energy', 'machines'],
}
export const SKILL_ENERGY = 4
/** Units per tick. */
export const SKILL_SPEED = 3
/** Added to the chance of `rare`. */
export const SKILL_RARE_PER_MILLE = 10
export const SKILL_MACHINE_PERCENT = 5
/** A saved energy may be this far above `settings.energy` before it is cut. Never lower it, or a save could be refused after a balance change. */
export const ENERGY_SLACK = 40

/** Rule 3.2, in chapter order; `line` is that of the category's rare perk. `logItems` reads each one's products from the item tables. */
export const LOG_CATEGORIES: readonly { readonly id: LogCategoryId; readonly title: string; readonly line: SkillLine | null }[] = [
  { id: 'crops', title: 'Crops', line: 'field' },
  { id: 'animals', title: 'Animals', line: 'stock' },
  { id: 'orchard', title: 'Orchard', line: 'stock' },
  { id: 'fish', title: 'Fish', line: 'water' },
  { id: 'pantry', title: 'Pantry', line: null },
]
export const MAX_LOG_COUNT = 999999999

export const GOALS_PER_YEAR = 5
export const YEAR_SALT = 0x59454152
export const YEAR_SHIP_VALUE = 1000
export const YEAR_SECOND_VALUE = 600
export const YEAR_VALUE_STEP = 100
export const YEAR_VALUE_SPREAD = 5
export const YEAR_FINE = 70
export const YEAR_FINE_SPREAD = 30
export const YEAR_FINE_OFF_FACTOR = 5
export const YEAR_WORK_XP = 200
export const YEAR_EARN = 25000

export const MAX_STAMPS = 9999
/** Rule 6.1. The wire format uses the positions here and in COAT_COLOURS. */
export const HOUSE_COLOURS: readonly HouseColour[] = ['plain', 'meadow', 'pond', 'honey', 'slate', 'peach']
/** Stamps that open each colour; they are never spent. */
export const HOUSE_STAMPS: Readonly<Record<HouseColour, number>> = { plain: 0, meadow: 2, pond: 5, honey: 9, slate: 14, peach: 20 }
export const COAT_COLOURS: readonly CoatColour[] = ['own', 'rust', 'spruce', 'rain', 'chalk', 'dusk']
export const COAT_STAMPS: Readonly<Record<CoatColour, number>> = { own: 0, rust: 3, spruce: 7, rain: 11, chalk: 16, dusk: 18 }

// Save (rule 17)
export const SAVE_VERSION = 7
/** SAVE_MIGRATIONS[i] turns a version i + 1 save into version i + 2. Append only. */
export const SAVE_MIGRATIONS: readonly SaveMigration[] = [addAlmanacFields, addClearingFields, addStockFields, addPantryFields, addLedgerFields, addNewLines]
/** Rules 17.2 and 17.6: 134386560000 ms, MAX_YEAR years of full-length days; `advance` runs no tick at or past it. */
export const MAX_TIME = MAX_YEAR * SEASONS.length * DAYS_PER_SEASON * MS_PER_DAY

/** Rule 9, in table order (shopStock lists seeds in this order; common.ts CROP_IDS follows it). */
export const CROPS: Readonly<Record<CropId, CropDef>> = {
  dewbulb: {
    id: 'dewbulb',
    name: 'Dewbulb',
    seasons: ['spring'],
    growthDays: 3,
    regrowDays: null,
    seedPrice: 20,
    sellPrice: 50,
    effect: null,
  },
  sunpod: {
    id: 'sunpod',
    name: 'Sunpod',
    seasons: ['spring', 'summer'],
    growthDays: 4,
    regrowDays: 2,
    seedPrice: 40,
    sellPrice: 30,
    effect: null,
  },
  flarecurl: {
    id: 'flarecurl',
    name: 'Flarecurl',
    seasons: ['summer'],
    growthDays: 5,
    regrowDays: null,
    seedPrice: 45,
    sellPrice: 120,
    effect: null,
  },
  brindlehusk: {
    id: 'brindlehusk',
    name: 'Brindlehusk',
    seasons: ['summer', 'autumn'],
    growthDays: 4,
    regrowDays: null,
    seedPrice: 30,
    sellPrice: 70,
    effect: null,
  },
  duskgourd: {
    id: 'duskgourd',
    name: 'Duskgourd',
    seasons: ['autumn', 'winter'],
    growthDays: 6,
    regrowDays: null,
    seedPrice: 60,
    sellPrice: 170,
    effect: null,
  },
  snowknot: {
    id: 'snowknot',
    name: 'Snowknot',
    seasons: ['winter'],
    growthDays: 2,
    regrowDays: null,
    seedPrice: 15,
    sellPrice: 35,
    effect: null,
  },
  mistcup: {
    id: 'mistcup',
    name: 'Mistcup',
    seasons: SEASONS,
    growthDays: 5,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 60,
    effect: 'waters',
  },
  zestroot: {
    id: 'zestroot',
    name: 'Zestroot',
    seasons: SEASONS,
    growthDays: 3,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 45,
    effect: 'refreshes',
  },
  hastebloom: {
    id: 'hastebloom',
    name: 'Hastebloom',
    seasons: SEASONS,
    growthDays: 3,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 40,
    effect: 'hurries',
  },
  charmwort: {
    id: 'charmwort',
    name: 'Charmwort',
    seasons: SEASONS,
    growthDays: 6,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 70,
    effect: 'luck',
  },
  echopod: {
    id: 'echopod',
    name: 'Echopod',
    seasons: SEASONS,
    growthDays: 4,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 40,
    effect: 'copies',
  },
  gildplum: {
    id: 'gildplum',
    name: 'Gildplum',
    seasons: SEASONS,
    growthDays: 8,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 600,
    effect: null,
  },
  larkspindle: {
    id: 'larkspindle',
    name: 'Larkspindle',
    seasons: ['spring'],
    growthDays: 4,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 130,
    effect: null,
  },
  emberquill: {
    id: 'emberquill',
    name: 'Emberquill',
    seasons: ['summer'],
    growthDays: 5,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 160,
    effect: null,
  },
  tawnyburr: {
    id: 'tawnyburr',
    name: 'Tawnyburr',
    seasons: ['autumn'],
    growthDays: 6,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 200,
    effect: null,
  },
  hushcap: {
    id: 'hushcap',
    name: 'Hushcap',
    seasons: ['winter'],
    growthDays: 3,
    regrowDays: null,
    seedPrice: null,
    sellPrice: 100,
    effect: null,
  },
}

const CHURNED_NAMES: Readonly<Record<StockProductId, string>> = { quibbinEgg: 'Quibbin custard', fennockFloss: 'Fennock felt', lumbrelCream: 'Lumbrel butter' }

const RAW_NAMES = { ...namesOf(CROPS), ...namesOf(TREES), ...CHURNED_NAMES, ...namesOf(FISH) }

/** What each machine takes, in table order; the wild crops are the last crops, then the fruit. */
const RAW_IDS: Readonly<Record<(typeof MACHINES)[MachineId]['takes'], readonly RawId[]>> = {
  plant: [...(Object.keys(CROPS) as CropId[]), ...(Object.keys(TREES) as TreeId[])],
  animal: Object.values(SPECIES).map((species) => species.product),
  fish: Object.keys(FISH) as FishId[],
}

/** pantry.md rule 6.8: the 51 products, machine by machine. */
export const PRODUCTS = Object.fromEntries(
  (Object.keys(MACHINES) as MachineId[]).flatMap((machine) => {
    const { takes, suffix, pattern } = MACHINES[machine]
    return RAW_IDS[takes].map((raw) => [`${raw}${suffix}`, { name: (pattern ?? '{raw}').replace('{raw}', RAW_NAMES[raw]), machine, raw }])
  }),
) as Readonly<Record<ProductId, { name: string; machine: MachineId; raw: RawId }>>

function namesOf<K extends string>(table: Readonly<Record<K, { name: string }>>): Record<K, string> {
  return Object.fromEntries(Object.entries<{ name: string }>(table).map(([id, { name }]) => [id, name])) as Record<K, string>
}

/** Rule 12.1: tools, `<Crop> seeds`, and the crop name for produce. The last 66 are in the order of the item codes 61 to 126 (pantry.md rule 10.2). */
export const ITEM_NAMES: Readonly<Record<ItemId, string>> = {
  hoe: 'Hoe',
  wateringCan: 'Watering can',
  dewbulbSeed: 'Dewbulb seeds',
  sunpodSeed: 'Sunpod seeds',
  flarecurlSeed: 'Flarecurl seeds',
  brindlehuskSeed: 'Brindlehusk seeds',
  duskgourdSeed: 'Duskgourd seeds',
  snowknotSeed: 'Snowknot seeds',
  dewbulb: 'Dewbulb',
  sunpod: 'Sunpod',
  flarecurl: 'Flarecurl',
  brindlehusk: 'Brindlehusk',
  duskgourd: 'Duskgourd',
  snowknot: 'Snowknot',
  channel: 'Clay channel',
  mistcupSeed: 'Mistcup seeds',
  zestrootSeed: 'Zestroot seeds',
  hastebloomSeed: 'Hastebloom seeds',
  charmwortSeed: 'Charmwort seeds',
  echopodSeed: 'Echopod seeds',
  gildplumSeed: 'Gildplum seeds',
  mistcup: 'Mistcup',
  zestroot: 'Zestroot',
  hastebloom: 'Hastebloom',
  charmwort: 'Charmwort',
  echopod: 'Echopod',
  gildplum: 'Gildplum',
  tanglehook: 'Tanglehook',
  rubblemaul: 'Rubblemaul',
  wood: 'Wood',
  stone: 'Stone',
  fibre: 'Fibre',
  chest: 'Storage chest',
  larkspindleSeed: 'Larkspindle seeds',
  emberquillSeed: 'Emberquill seeds',
  tawnyburrSeed: 'Tawnyburr seeds',
  hushcapSeed: 'Hushcap seeds',
  larkspindle: 'Larkspindle',
  emberquill: 'Emberquill',
  tawnyburr: 'Tawnyburr',
  hushcap: 'Hushcap',
  pen: 'Pen',
  quibbinCrate: 'Quibbin crate',
  fennockCrate: 'Fennock crate',
  lumbrelCrate: 'Lumbrel crate',
  veilpearSapling: 'Veilpear sapling',
  rustquinceSapling: 'Rustquince sapling',
  frostmedlarSapling: 'Frostmedlar sapling',
  feedMix: 'Feed mix',
  richCompost: 'Rich compost',
  quickCompost: 'Quick compost',
  railFence: 'Rail fence',
  fieldGate: 'Field gate',
  paver: 'Paving slab',
  quibbinEgg: 'Quibbin egg',
  fennockFloss: 'Fennock floss',
  lumbrelCream: 'Lumbrel cream',
  veilpear: 'Veilpear',
  rustquince: 'Rustquince',
  frostmedlar: 'Frostmedlar',
  withyRod: 'Withy rod',
  ...namesOf(FISH),
  ...namesOf(MACHINES),
  ...namesOf(PRODUCTS),
}
