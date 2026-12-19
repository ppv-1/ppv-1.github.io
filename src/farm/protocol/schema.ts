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

export const PlayerSchema = schema(
  {
    name: t.string().default(''),
    x: t.uint16().default(0),
    y: t.uint16().default(0),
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
    connected: t.boolean().default(true),
    /** Ack: the highest seq the server has processed for this player's connection. */
    lastSeq: t.uint32().default(0),
  },
  'FarmPlayer',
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
    /** 4 levels in UPGRADE_LINES order. */
    upgrades: t.array('uint8'),
    orderSize: t.uint8().default(1),
    /** 5 entries. */
    orderProgress: t.array('uint32'),
    /** 4 counts in SEASON_CODES order. */
    ribbons: t.array('uint16'),
    /** Key String(tile index), value 1; a lifted channel removes its key. */
    channels: t.map('uint8'),
    /** 8 positions in each SETTING_VALUES list, in key order. */
    settings: t.array('uint8'),
    packDraws: t.uint32().default(0),
    packBought: t.boolean().default(false),
    /** Engine bin order. */
    bin: t.array(BinEntrySchema),
    /** Key String(tile index); every engine plot. */
    plots: t.map(PlotSchema),
    /** Key = player key; present players only (a dropped one stays with connected false). */
    players: t.map(PlayerSchema),
  },
  'FarmRoomState',
)

export type PlotSchemaType = SchemaType<typeof PlotSchema>
export type BinEntrySchemaType = SchemaType<typeof BinEntrySchema>
export type PlayerSchemaType = SchemaType<typeof PlayerSchema>
export type FarmRoomStateType = SchemaType<typeof FarmRoomState>
