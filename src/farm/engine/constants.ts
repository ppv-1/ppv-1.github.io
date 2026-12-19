// Every rule number of the farm engine (specs/farm/game.md rule 2), with the names the spec gives them.
// index.ts re-exports this whole file, so only spec-named constants belong here.
import type {
  CropDef,
  CropId,
  ItemId,
  PackCropId,
  PackSize,
  Rarity,
  SaveMigration,
  Season,
  SeedId,
  ShopCropId,
  Tally,
  UpgradeLevel,
  UpgradeLine,
  Weather,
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
export const MAP_W = 40
export const MAP_H = 28
/** Rule 5.1, row 0 at the top. Legend in rule 5.2; map.ts owns the char-to-terrain table. */
export const MAP_ROWS: readonly string[] = [
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'F.#######...#####.............~~~~~....F',
  'F.#######...#####............~~~~~~~T..F',
  'F.#######...##S##............~~~~~~~...F',
  'F.###D###...====Q....B........~~~~~....F',
  'F==31=24===============================F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=.................TF',
  'F...................=..................F',
  'F...................=..................F',
  'FT..................=..................F',
  'FT..................=FFFFFFF...........F',
  'F...................=..................F',
  'F...................=..................F',
  'F..........T........=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=..........T.......F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F................T..=..................F',
  'F...................=..................F',
  'F...................=..................F',
  'F...................=.....TT...........F',
  'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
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
/** 09:00, inclusive. */
export const SHOP_OPEN_MINUTE = 540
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
export const HARVEST_YIELD = 1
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
export const SWATH_MAX_ENERGY: Readonly<Record<'hoe' | 'wateringCan' | 'basket', readonly number[]>> = {
  hoe: [4, 8, 10],
  wateringCan: [2, 4, 5],
  basket: [1, 2, 3],
}
/** Price of level 2, then of level 3. */
export const UPGRADE_PRICES: Readonly<Record<UpgradeLine, readonly number[]>> = {
  hoe: [300, 1500],
  wateringCan: [500, 2500],
  basket: [400, 2000],
  sluice: [800, 2500],
}
export const MAX_UPGRADE_LEVEL: UpgradeLevel = 3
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
  const zero = (): Tally => ({ earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0 })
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

// Save (rule 17)
export const SAVE_VERSION = 2
/** SAVE_MIGRATIONS[i] turns a version i + 1 save into version i + 2. Append only. */
export const SAVE_MIGRATIONS: readonly SaveMigration[] = [addAlmanacFields]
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
}

/** Rule 12.1: tools, `<Crop> seeds`, and the crop name for produce. */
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
}
