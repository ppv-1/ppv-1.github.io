// Synced Colyseus state (specs/farm/sync.md rule 6). Builder API: no decorators (Node type stripping).
// Every numeric field has a default, else it decodes as undefined (NaN). Not synced: rng, absent.
import { schema, t, type SchemaType } from '@colyseus/schema'

export const PlotSchema = schema(
  {
    watered: t.boolean().default(false),
    /** CROP_CODES; 0 = crop null. */
    crop: t.uint8().default(0),
    days: t.uint8().default(0),
    withered: t.boolean().default(false),
    /** RARITIES position; 0 = absent (common). */
    rarity: t.uint8().default(0),
    /** COMPOST_CODES; 0 = none. */
    compost: t.uint8().default(0),
  },
  'FarmPlot',
)

export const BinEntrySchema = schema(
  {
    /** ITEM_CODES. */
    item: t.uint8().default(0),
    count: t.uint32().default(0),
    /** RARITIES position; 0 = absent (common). */
    rarity: t.uint8().default(0),
  },
  'FarmBinEntry',
)

/** `lineX` of a player without a line in the water (pantry.md rule 10.3); no column of the map has this number. */
export const NO_LINE = 255

export const PlayerSchema = schema(
  {
    name: t.string().default(''),
    x: t.uint32().default(0),
    y: t.uint32().default(0),
    /** FACING_CODES; 1 = down. */
    facing: t.uint8().default(1),
    moveX: t.int8().default(0),
    moveY: t.int8().default(0),
    run: t.boolean().default(false),
    asleep: t.boolean().default(false),
    energy: t.uint8().default(0),
    selectedSlot: t.uint8().default(0),
    spawnIndex: t.uint8().default(0),
    /** Exactly INVENTORY_SLOTS entries, ITEM_CODES. */
    invItem: t.array('uint8'),
    /** Exactly INVENTORY_SLOTS entries, 0 when empty. */
    invCount: t.array('uint8'),
    /** Exactly INVENTORY_SLOTS entries, RARITIES positions, 0 for none. */
    invRarity: t.array('uint8'),
    /** Tile of the cast in the water; NO_LINE = none. */
    lineX: t.uint8().default(NO_LINE),
    lineY: t.uint8().default(0),
    /** clockMs of the bite; 0 without a line. */
    biteAt: t.uint32().default(0),
    /** Position in COAT_COLOURS; 0 = own. */
    coat: t.uint8().default(0),
    connected: t.boolean().default(true),
    /** Ack: the highest seq the server has processed for this player's connection. */
    lastSeq: t.uint32().default(0),
  },
  'FarmPlayer',
)

/** One storage chest: three arrays of exactly CHEST_SLOTS entries, coded like a bag (clearing.md rule 12.4b). */
export const ChestSchema = schema(
  {
    /** ITEM_CODES. */
    item: t.array('uint8'),
    /** 0 when empty. */
    count: t.array('uint8'),
    /** RARITIES positions, 0 for none. */
    rarity: t.array('uint8'),
  },
  'FarmChest',
)

/** One pen: the arrays hold one entry for each animal, in the order they moved in (stock.md rule 12.3). */
export const PenSchema = schema(
  {
    /** SPECIES_CODES; 0 = empty. */
    species: t.uint8().default(0),
    trough: t.uint8().default(0),
    happiness: t.array('uint8'),
    /** 1 = tended today. */
    tended: t.array('uint8'),
    /** 0 = none, else 1 + RARITIES position. */
    product: t.array('uint8'),
  },
  'FarmPen',
)

export const TreeSchema = schema(
  {
    /** TREE_CODES. */
    kind: t.uint8().default(0),
    days: t.uint8().default(0),
    /** RARITIES position; 0 = absent (common). */
    rarity: t.uint8().default(0),
  },
  'FarmTree',
)

/** One placed machine and its load (pantry.md rule 10.4). */
export const MachineSchema = schema(
  {
    /** MACHINE_CODES. */
    kind: t.uint8().default(0),
    /** ITEM_CODES of the raw item; 0 = empty. */
    item: t.uint8().default(0),
    /** RARITIES position; 0 = absent (common). */
    rarity: t.uint8().default(0),
    /** Farm minute the load is done; 0 when empty. */
    readyAt: t.uint32().default(0),
  },
  'FarmMachine',
)

export const FarmRoomState = schema(
  {
    seed: t.uint32().default(0),
    time: t.float64().default(0),
    clockMs: t.uint32().default(0),
    year: t.uint16().default(1),
    /** SEASON_CODES. */
    season: t.uint8().default(0),
    day: t.uint8().default(1),
    gold: t.uint32().default(0),
    timeScale: t.uint16().default(1),
    hostId: t.string().default(''),
    /** 7 levels in UPGRADE_LINES order. */
    upgrades: t.array('uint8'),
    orderSize: t.uint8().default(1),
    /** One entry for each order of the board, 5 to 8. */
    orderProgress: t.array('uint32'),
    orderAnimals: t.uint8().default(0),
    /** Bit 0 = the catch order, bit 1 = the make order. */
    orderExtras: t.uint8().default(0),
    /** 4 counts in SEASON_CODES order. */
    ribbons: t.array('uint16'),
    /** Key String(tile index), value 1; a lifted channel removes its key. */
    channels: t.map('uint8'),
    /** 9 positions in each SETTING_VALUES list, in key order. */
    settings: t.array('uint8'),
    packDraws: t.uint32().default(0),
    packBought: t.boolean().default(false),
    /** Engine bin order. */
    bin: t.array(BinEntrySchema),
    /** Key String(tile index); every engine plot. */
    plots: t.map(PlotSchema),
    /** Key String(tile index); 0 = cleared, else OBJECT_CODES position * 16 + hits left. */
    objects: t.map('uint8'),
    /** Key String(tile index). */
    chests: t.map(ChestSchema),
    clearHome: t.boolean().default(false),
    /** Key String(index of the top-left tile). */
    pens: t.map(PenSchema),
    /** Key String(tile index). */
    trees: t.map(TreeSchema),
    /** Key String(tile index); DECOR_CODES. */
    decor: t.map('uint8'),
    /** Key String(tile index). */
    machines: t.map(MachineSchema),
    mostPlayers: t.uint8().default(1),
    /** XP of the 4 lines in SKILL_LINES order. */
    skills: t.array('uint16'),
    /** Engine log order, coded like `bin`. */
    log: t.array(BinEntrySchema),
    goalSize: t.uint8().default(1),
    /** GOALS_PER_YEAR entries. */
    goalProgress: t.array('uint32'),
    stamps: t.uint16().default(0),
    /** Position in HOUSE_COLOURS. */
    house: t.uint8().default(0),
    /** Key = player key; present players only (a dropped one stays with connected false). */
    players: t.map(PlayerSchema),
  },
  'FarmRoomState',
)

export type PlotSchemaType = SchemaType<typeof PlotSchema>
export type BinEntrySchemaType = SchemaType<typeof BinEntrySchema>
export type ChestSchemaType = SchemaType<typeof ChestSchema>
export type PenSchemaType = SchemaType<typeof PenSchema>
export type TreeSchemaType = SchemaType<typeof TreeSchema>
export type MachineSchemaType = SchemaType<typeof MachineSchema>
export type PlayerSchemaType = SchemaType<typeof PlayerSchema>
export type FarmRoomStateType = SchemaType<typeof FarmRoomState>
