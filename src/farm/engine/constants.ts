// Every rule number of the farm engine (specs/farm/game.md rule 2), with the names the spec gives them.
// index.ts re-exports this whole file, so only spec-named constants belong here.
import type { CropDef, CropId, ItemId, SaveMigration, Season, SeedId } from './types.ts'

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
  'F.###D###...=====....B........~~~~~....F',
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
/** Units per tick (4 tiles/s). Must divide UNITS_PER_TILE, so a step ends exactly on a tile centre. */
export const PLAYER_SPEED = 40
/** Units per tick while running: 14 ticks per tile, about 7 tiles/s. The last tick of a step is cut at the centre. */
export const RUN_SPEED = 72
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

// Save (rule 17)
export const SAVE_VERSION = 1
/** SAVE_MIGRATIONS[i] turns a version i + 1 save into version i + 2. Append only. */
export const SAVE_MIGRATIONS: readonly SaveMigration[] = []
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
  },
  sunpod: {
    id: 'sunpod',
    name: 'Sunpod',
    seasons: ['spring', 'summer'],
    growthDays: 4,
    regrowDays: 2,
    seedPrice: 40,
    sellPrice: 30,
  },
  flarecurl: {
    id: 'flarecurl',
    name: 'Flarecurl',
    seasons: ['summer'],
    growthDays: 5,
    regrowDays: null,
    seedPrice: 45,
    sellPrice: 120,
  },
  brindlehusk: {
    id: 'brindlehusk',
    name: 'Brindlehusk',
    seasons: ['summer', 'autumn'],
    growthDays: 4,
    regrowDays: null,
    seedPrice: 30,
    sellPrice: 70,
  },
  duskgourd: {
    id: 'duskgourd',
    name: 'Duskgourd',
    seasons: ['autumn', 'winter'],
    growthDays: 6,
    regrowDays: null,
    seedPrice: 60,
    sellPrice: 170,
  },
  snowknot: {
    id: 'snowknot',
    name: 'Snowknot',
    seasons: ['winter'],
    growthDays: 2,
    regrowDays: null,
    seedPrice: 15,
    sellPrice: 35,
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
}
