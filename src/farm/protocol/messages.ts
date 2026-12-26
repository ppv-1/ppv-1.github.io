// Room options, wire messages and their validators (specs/farm/sync.md rules 8, 9, 10, 15.4).
// The validators, toIntent and pruneSave land in FP3.
import {
  CHEST_SLOTS,
  COAT_COLOURS,
  CROPS,
  FISH_IDS,
  GOALS_PER_YEAR,
  HIT_LUCK,
  HOTBAR_SLOTS,
  HOUSE_COLOURS,
  INVENTORY_SLOTS,
  MACHINE_IDS,
  MAP_H,
  MAP_W,
  MAX_PLAYERS,
  MAX_STACK,
  MAX_TALLY,
  ORDERS_PER_SEASON,
  RARITIES,
  SEASONS,
  SKILL_LEVELS,
  SKILL_LINES,
  STARTING_GOLD_CHOICES,
  UPGRADE_LINES,
  WEATHERS,
  copySettings,
  fromSave,
  isFishId,
  isProduceId,
  isRawId,
  isStockItemId,
  isWorldSettings,
  toSave,
} from '../engine/index.ts'
import type {
  FarmSave,
  GameEvent,
  GameEventType,
  Intent,
  IntentType,
  JoinIntent,
  LeaveIntent,
  RejectReason,
  Tally,
  WorldSettings,
} from '../engine/index.ts'
import {
  ACCOUNT_PROTOCOL_VERSION,
  ERR,
  MAX_SAVE_CHARS,
  MAX_KNOWN_KEYS,
  MAX_WORLD_MEMBERS,
  MAX_SEQ,
  MAX_TOKEN_CHARS,
  MAX_WORLD_NAME_LENGTH,
  PROTOCOL_VERSION,
} from './constants.ts'
import type { ErrCode } from './constants.ts'
import { COMPOST_CODES, ITEM_CODES, OBJECT_CODES, PACK_SIZES, SPECIES_CODES } from './codes.ts'
import { cleanName, cleanText, isPlayerKey } from './identity.ts'
import type { LocalAction } from './session.ts'
import { isAccountPlayerId, isWorldId } from './world.ts'

/** Message type names on the wire. */
export const MSG = {
  /** Client -> server: ActMessage. */ act: 'act',
  /** Client -> server, host only, no payload; answered with a `request` snapshot. */ requestSave: 'requestSave',
  /** Server -> each connected member: EventsMessage. */ events: 'events',
  /** Server -> host: SnapshotMessage. */ snapshot: 'snapshot',
  /** Server -> every member of a saved world: CloudMessage. */ cloud: 'cloud',
  /** Server -> everyone before the room disconnects: EndedMessage. */ ended: 'ended',
} as const

/** Options of `client.create(ROOM_NAME, ...)`. */
export interface CreateOptions {
  v: number
  playerId: string
  name: string
  save: FarmSave | null
  /** Account only: the provider's id token. */ token?: string
  /** Account only, and then required: the saved world to run. `save` must be null. */ world?: WorldChoice
  /** Present exactly when a new farm is made (no save, or a world to create); otherwise dropped. */ settings?: WorldSettings
  /** Present with `settings`: one of STARTING_GOLD_CHOICES. */ startingGold?: number
}

/**
 * Open a saved world by id, or make a new co-op one with this name. `key` is 32 random hex characters, the same for
 * every retry of one create, so a lost answer never makes a second world.
 */
export type WorldChoice = { open: string } | { create: string; key: string }

/** Options of `client.joinById(code, ...)`. */
export interface JoinOptions {
  v: number
  playerId: string
  name: string
  /** Account only: the provider's id token. */ token?: string
}

/** Discriminator values of LocalAction, in rule 9.1 order. */
export const LOCAL_ACTION_TYPES = [
  'move',
  'selectSlot',
  'moveItem',
  'useItem',
  'harvest',
  'buy',
  'ship',
  'sleep',
  'wake',
  'deliver',
  'upgrade',
  'ping',
  'buyPack',
  'store',
  'sortBag',
  'tend',
  'cast',
  'reel',
  'paintHouse',
  'wearCoat',
] as const satisfies readonly LocalAction['type'][]

/** An intent the server builds from a client action: every intent except join and leave. */
export type ActionIntent = Exclude<Intent, JoinIntent | LeaveIntent>

/** `act` payload. */
export interface ActMessage {
  seq: number
  action: LocalAction
  /** With a `move`: index of the tile the sender's own farmer stood on or was stepping to when it was sent (rule 9.7). */
  tile?: number
}

/** `events` payload: the step's events after it ran, `rejected` filtered to the receiver. */
export interface EventsMessage {
  /** Server time after the step. */ t: number
  events: GameEvent[]
}

export type SnapshotReason = 'dayEnd' | 'interval' | 'request' | 'reconnect'

/** `snapshot` payload (host only). */
export interface SnapshotMessage {
  reason: SnapshotReason
  save: FarmSave
}

export type EndedReason = 'hostLeft' | 'serverError' | 'worldLost'

/** `ended` payload. */
export interface EndedMessage {
  reason: EndedReason
}

/** `cloud` payload: how the server's last write of the world went. `at` = wall-clock ms of the last good one. */
export interface CloudMessage {
  state: 'saved' | 'saving' | 'failed'
  at: number | null
}

type Obj = Record<string, unknown>

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isIntIn(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max
}

function isAxis(v: unknown): v is -1 | 0 | 1 {
  return v === -1 || v === 0 || v === 1
}

const CROP_IDS: readonly string[] = Object.keys(CROPS)
const SEED_IDS: readonly string[] = CROP_IDS.map((c) => `${c}Seed`)
const PING_KINDS: readonly string[] = ['look', 'cheer']
const STORE_TO: readonly string[] = ['chest', 'bag']
const ITEM_IDS: readonly unknown[] = ITEM_CODES.slice(1)
const STOCK_ITEMS = ITEM_IDS.filter(isStockItemId)
const SHOP_ITEMS: readonly string[] = [...SEED_IDS, 'channel', 'chest', ...STOCK_ITEMS, 'withyRod', ...MACHINE_IDS]
const PRODUCE_IDS = ITEM_IDS.filter(isProduceId)

/** Orders that count by themselves and are never a delivery: the animal, the catch and the make order. */
const SELF_COUNTING_ORDERS = 3

/** Shared head of the create and join checks (rule 8.1); returns the cleaned name or an error code. */
function parseCommon(v: unknown): JoinOptions | ErrCode {
  if (!isObj(v)) return ERR.badOptions
  // The account version exists only with a token; without one it is just an unknown version.
  const signedIn = v.v === ACCOUNT_PROTOCOL_VERSION && v.token !== undefined
  if (v.v !== PROTOCOL_VERSION && !signedIn) return ERR.version
  if (!isPlayerKey(v.playerId)) return ERR.badOptions
  const name = cleanName(v.name)
  if (name === null) return ERR.badOptions
  if (!signedIn) {
    // An account's player id without its token is an impersonation attempt (specs/farm/accounts.md rule 4.2).
    if (isAccountPlayerId(v.playerId)) return ERR.auth
    return { v: PROTOCOL_VERSION, playerId: v.playerId, name }
  }
  if (typeof v.token !== 'string' || v.token === '' || v.token.length > MAX_TOKEN_CHARS) return ERR.auth
  return { v: ACCOUNT_PROTOCOL_VERSION, playerId: v.playerId, name, token: v.token }
}

/** World names follow the rules of player names, with their own length. */
export function cleanWorldName(v: unknown): string | null {
  return cleanText(v, MAX_WORLD_NAME_LENGTH)
}

function parseWorldChoice(v: unknown): WorldChoice | null {
  if (!isObj(v)) return null
  if (v.open !== undefined) return isWorldId(v.open) && v.create === undefined ? { open: v.open } : null
  const name = cleanWorldName(v.create)
  return name === null || !isPlayerKey(v.key) ? null : { create: name, key: v.key }
}

/**
 * FP3, rule 8.1. In order: not an object -> badOptions; v !== PROTOCOL_VERSION -> version; playerId not
 * isPlayerKey -> badOptions; cleanName(name) null -> badOptions; save not null and (JSON length >
 * MAX_SAVE_CHARS or fromSave null) -> badSave. Returns fresh options carrying the cleaned name. A new farm (no save,
 * or a world to create) also needs listed `settings` and `startingGold`, else badOptions; with a save or a world to
 * open they are ignored (almanac.md rule 14.11).
 */
export function parseCreateOptions(v: unknown): CreateOptions | ErrCode {
  const common = parseCommon(v)
  if (typeof common === 'number') return common
  const raw = (v as Obj).save
  if (common.token !== undefined) {
    // The server loads a saved world itself and never takes a client's copy (accounts.md rule 5.2).
    const world = parseWorldChoice((v as Obj).world)
    if (world === null || raw !== null) return ERR.badOptions
    if (!('create' in world)) return { ...common, save: null, world }
    const fresh = parseNewFarm(v as Obj)
    return fresh === null ? ERR.badOptions : { ...common, save: null, world, ...fresh }
  }
  if (raw === null) {
    const fresh = parseNewFarm(v as Obj)
    return fresh === null ? ERR.badOptions : { ...common, save: null, ...fresh }
  }
  const save = parseSave(raw)
  if (save === null) return ERR.badSave
  return { ...common, save }
}

/** Almanac.md rule 14.11: a new farm needs listed settings and a listed starting gold. Anything else is null. */
function parseNewFarm(o: Obj): { settings: WorldSettings; startingGold: number } | null {
  if (!isWorldSettings(o.settings) || !STARTING_GOLD_CHOICES.includes(o.startingGold as number)) return null
  return { settings: copySettings(o.settings), startingGold: o.startingGold as number }
}

/** FP3, rule 8.1. As parseCreateOptions without the save check. */
export function parseJoinOptions(v: unknown): JoinOptions | ErrCode {
  return parseCommon(v)
}

/** A fresh, normalised copy of a save that fits MAX_SAVE_CHARS and that fromSave accepts; else null. */
function parseSave(raw: unknown): FarmSave | null {
  let json: string | undefined
  try {
    json = JSON.stringify(raw)
  } catch {
    // Cycles and BigInt make JSON.stringify throw; such a value is no save.
    return null
  }
  if (json === undefined || json.length > MAX_SAVE_CHARS) return null
  const state = fromSave(raw)
  return state === null ? null : toSave(state)
}

/** The action's fields for its type, freshly copied, or null when any is missing or out of range. */
function parseAction(a: unknown): LocalAction | null {
  if (!isObj(a)) return null
  switch (a.type) {
    case 'move':
      return isAxis(a.dx) && isAxis(a.dy) && typeof a.run === 'boolean' ? { type: 'move', dx: a.dx, dy: a.dy, run: a.run } : null
    case 'selectSlot':
      return isIntIn(a.slot, 0, HOTBAR_SLOTS - 1) ? { type: 'selectSlot', slot: a.slot } : null
    case 'moveItem':
      return isIntIn(a.from, 0, INVENTORY_SLOTS - 1) && isIntIn(a.to, 0, INVENTORY_SLOTS - 1)
        ? { type: 'moveItem', from: a.from, to: a.to }
        : null
    case 'useItem':
    case 'harvest':
    case 'tend':
    case 'cast':
      return isIntIn(a.tx, 0, MAP_W - 1) && isIntIn(a.ty, 0, MAP_H - 1) ? { type: a.type, tx: a.tx, ty: a.ty } : null
    case 'buy':
      return typeof a.item === 'string' && SHOP_ITEMS.includes(a.item) && isIntIn(a.count, 1, MAX_STACK)
        ? ({ type: 'buy', item: a.item, count: a.count } as LocalAction)
        : null
    case 'ship':
      return isIntIn(a.slot, 0, INVENTORY_SLOTS - 1) && isIntIn(a.count, 1, MAX_STACK)
        ? { type: 'ship', slot: a.slot, count: a.count }
        : null
    case 'deliver':
      return isIntIn(a.order, 0, ORDERS_PER_SEASON - 1) && isIntIn(a.slot, 0, INVENTORY_SLOTS - 1) && isIntIn(a.count, 1, MAX_STACK)
        ? ({ type: 'deliver', order: a.order, slot: a.slot, count: a.count } as LocalAction)
        : null
    case 'upgrade':
      return (UPGRADE_LINES as readonly unknown[]).includes(a.line) && isIntIn(a.level, 2, 3)
        ? ({ type: 'upgrade', line: a.line, level: a.level } as LocalAction)
        : null
    case 'buyPack':
      return (PACK_SIZES as readonly unknown[]).includes(a.size) ? ({ type: 'buyPack', size: a.size } as LocalAction) : null
    case 'ping':
      return PING_KINDS.includes(a.kind as string) && isIntIn(a.tx, 0, MAP_W - 1) && isIntIn(a.ty, 0, MAP_H - 1)
        ? ({ type: 'ping', kind: a.kind, tx: a.tx, ty: a.ty } as LocalAction)
        : null
    case 'reel':
      return isIntIn(a.hits, 0, HIT_LUCK.length - 1) ? ({ type: 'reel', hits: a.hits } as LocalAction) : null
    case 'paintHouse':
      return (HOUSE_COLOURS as readonly unknown[]).includes(a.colour) ? ({ type: 'paintHouse', colour: a.colour } as LocalAction) : null
    case 'wearCoat':
      return (COAT_COLOURS as readonly unknown[]).includes(a.colour) ? ({ type: 'wearCoat', colour: a.colour } as LocalAction) : null
    case 'sleep':
    case 'wake':
    case 'sortBag':
      return { type: a.type }
    case 'store':
      // `slot` is on the side the items leave.
      return STORE_TO.includes(a.to as string) &&
        isIntIn(a.tx, 0, MAP_W - 1) &&
        isIntIn(a.ty, 0, MAP_H - 1) &&
        isIntIn(a.slot, 0, (a.to === 'chest' ? INVENTORY_SLOTS : CHEST_SLOTS) - 1) &&
        ITEM_IDS.includes(a.item) &&
        isIntIn(a.count, 1, MAX_STACK)
        ? ({ type: 'store', to: a.to, tx: a.tx, ty: a.ty, slot: a.slot, item: a.item, count: a.count } as LocalAction)
        : null
    default:
      return null
  }
}

/**
 * FP3, rule 9.1. Object; seq safe integer 1..MAX_SEQ; action.type in LOCAL_ACTION_TYPES with every field
 * an integer in its game.md rule 15.1 range. Returns a fresh object with only the known fields
 * (t, playerId and extras dropped); null otherwise. `tile` is a tile index and is kept for a `move` only.
 */
export function parseActMessage(v: unknown): ActMessage | null {
  if (!isObj(v) || !isIntIn(v.seq, 1, MAX_SEQ)) return null
  const action = parseAction(v.action)
  if (action === null) return null
  if (action.type !== 'move' || v.tile === undefined) return { seq: v.seq, action }
  return isIntIn(v.tile, 0, MAP_W * MAP_H - 1) ? { seq: v.seq, action, tile: v.tile } : null
}

/** FP3, rule 9.2. A parsed action plus the acting player and the server's time stamp; passes isIntent. */
export function toIntent(action: LocalAction, playerId: string, t: number): ActionIntent {
  return { ...action, t, playerId } as ActionIntent
}

/** Fields whose value must be one of a list. */
const ENUMS = {
  crop: CROP_IDS,
  seed: SEED_IDS,
  shopItem: SHOP_ITEMS,
  season: SEASONS,
  weather: WEATHERS,
  /** Above common only: 'common' is never written. */ rarity: RARITIES.slice(1),
  order: Array.from({ length: ORDERS_PER_SEASON }, (_, i) => i),
  anyOrder: Array.from({ length: ORDERS_PER_SEASON + SELF_COUNTING_ORDERS }, (_, i) => i),
  level: [1, 2, 3],
  line: UPGRADE_LINES,
  pingKind: PING_KINDS,
  packSize: PACK_SIZES,
  item: ITEM_IDS,
  produce: PRODUCE_IDS,
  /** What a pen, a tree or a machine gives. */ gathered: PRODUCE_IDS.filter((id) => !CROP_IDS.includes(id) && !isFishId(id)),
  fixture: [...STOCK_ITEMS, ...MACHINE_IDS],
  machine: MACHINE_IDS,
  raw: ITEM_IDS.filter(isRawId),
  /** Null: it got away, or did not fit. */ fishOrNull: [null, ...FISH_IDS],
  species: SPECIES_CODES.slice(1),
  compost: COMPOST_CODES.slice(1),
  objectKind: OBJECT_CODES.slice(1),
  storeTo: STORE_TO,
  goal: Array.from({ length: GOALS_PER_YEAR }, (_, i) => i),
  house: HOUSE_COLOURS,
  skillLine: SKILL_LINES,
  skillLevel: SKILL_LEVELS.map((_, i) => i + 1),
} as const satisfies Record<string, readonly unknown[]>

type FieldKind = keyof typeof ENUMS | 'string' | 'int' | 'bool' | 'intent' | 'reason' | 'ints' | 'strings' | 'lines' | 'seeds' | 'rows' | 'rowsOrNull' | 'skillUps' | 'yearEnd'

const TILE_FIELDS = { playerId: 'string', tx: 'int', ty: 'int' } as const

/** Payload fields of each event type (game.md rule 16); `t` is checked for all. An absent `rarity` is allowed. */
const EVENT_FIELDS: Readonly<Record<GameEventType, Readonly<Record<string, FieldKind>>>> = {
  playerJoined: { playerId: 'string', name: 'string', restored: 'bool' },
  playerLeft: { playerId: 'string' },
  tilled: TILE_FIELDS,
  watered: TILE_FIELDS,
  cleared: { ...TILE_FIELDS, crop: 'crop' },
  planted: { ...TILE_FIELDS, crop: 'crop' },
  harvested: { ...TILE_FIELDS, crop: 'crop', count: 'int', rarity: 'rarity', bonus: 'bool', regrows: 'bool', seedBack: 'bool' },
  bought: { playerId: 'string', item: 'shopItem', count: 'int', cost: 'int' },
  shipped: { playerId: 'string', item: 'produce', count: 'int', rarity: 'rarity', value: 'int' },
  slept: { playerId: 'string' },
  woke: { playerId: 'string' },
  dayEnded: {
    earnings: 'int',
    breakdown: 'lines',
    passedOut: 'strings',
    forced: 'bool',
    year: 'int',
    season: 'season',
    day: 'int',
    weather: 'weather',
    paidBack: 'int',
    tallies: 'rows',
    seasonTallies: 'rowsOrNull',
    unfed: 'int',
    skillUps: 'skillUps',
    yearEnd: 'yearEnd',
  },
  seasonChanged: { season: 'season', year: 'int' },
  withered: { tiles: 'ints' },
  delivered: { playerId: 'string', order: 'order', item: 'crop', count: 'int', rarity: 'rarity', value: 'int' },
  orderDone: { order: 'anyOrder', reward: 'int', ribbon: 'bool' },
  upgraded: { playerId: 'string', line: 'line', level: 'level', cost: 'int' },
  channelLaid: TILE_FIELDS,
  channelLifted: TILE_FIELDS,
  objectHit: { ...TILE_FIELDS, kind: 'objectKind', left: 'int' },
  chestPlaced: TILE_FIELDS,
  chestLifted: TILE_FIELDS,
  stored: { ...TILE_FIELDS, to: 'storeTo', item: 'item', count: 'int' },
  placed: { ...TILE_FIELDS, item: 'fixture' },
  lifted: { ...TILE_FIELDS, item: 'fixture' },
  fed: { ...TILE_FIELDS, item: 'item', count: 'int', servings: 'int' },
  tended: { ...TILE_FIELDS, species: 'species', happiness: 'int' },
  collected: { ...TILE_FIELDS, item: 'gathered', count: 'int', rarity: 'rarity' },
  composted: { ...TILE_FIELDS, kind: 'compost' },
  lineCast: TILE_FIELDS,
  reeled: { ...TILE_FIELDS, fish: 'fishOrNull', rarity: 'rarity' },
  machineLoaded: { ...TILE_FIELDS, kind: 'machine', item: 'raw', rarity: 'rarity' },
  pinged: { ...TILE_FIELDS, kind: 'pingKind' },
  goalDone: { goal: 'goal', stamps: 'int' },
  housePainted: { playerId: 'string', colour: 'house' },
  packOpened: { playerId: 'string', size: 'packSize', seeds: 'seeds', cost: 'int' },
  rejected: { playerId: 'string', intent: 'intent', reason: 'reason' },
}

const INTENT_TYPES: Readonly<Record<IntentType, true>> = {
  join: true,
  leave: true,
  move: true,
  selectSlot: true,
  moveItem: true,
  useItem: true,
  harvest: true,
  buy: true,
  ship: true,
  sleep: true,
  wake: true,
  deliver: true,
  upgrade: true,
  buyPack: true,
  ping: true,
  store: true,
  sortBag: true,
  tend: true,
  cast: true,
  reel: true,
  paintHouse: true,
  wearCoat: true,
}

const REJECT_REASONS: Readonly<Record<RejectReason, true>> = {
  unknownPlayer: true,
  alreadyPresent: true,
  farmFull: true,
  asleep: true,
  notAsleep: true,
  sameSlot: true,
  emptySlot: true,
  outOfReach: true,
  noItem: true,
  notUsable: true,
  notTillable: true,
  notTilled: true,
  alreadyWatered: true,
  occupied: true,
  outOfSeason: true,
  nothingToHarvest: true,
  noEnergy: true,
  inventoryFull: true,
  notAtShop: true,
  shopClosed: true,
  notInStock: true,
  notEnoughGold: true,
  notAtBin: true,
  cannotShip: true,
  notEnoughItems: true,
  notAtBed: true,
  notAtBoard: true,
  orderDone: true,
  wrongItem: true,
  cannotPlace: true,
  maxLevel: true,
  alreadyUpgraded: true,
  packSoldOut: true,
  overgrown: true,
  nothingToClear: true,
  wrongTool: true,
  toolTooWeak: true,
  chestLimit: true,
  cutsOff: true,
  chestNotEmpty: true,
  notAtChest: true,
  chestFull: true,
  cannotStore: true,
  limitReached: true,
  penFull: true,
  troughFull: true,
  nothingToTend: true,
  alreadyComposted: true,
  alreadyOwned: true,
  notWater: true,
  lineOut: true,
  noLine: true,
  noBite: true,
  machineBusy: true,
  notReady: true,
  colourLocked: true,
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v)
}

const TALLY_FIELDS = ['earned', 'tilled', 'planted', 'watered', 'harvested', 'cleared', 'tended', 'collected', 'fished', 'made'] as const satisfies readonly (keyof Tally)[]

/** The rows of a TallyRow list copied with known fields only, or undefined for a bad row. */
/** A saved world holds at most its members and MAX_KNOWN_KEYS more records, and each can have a row. */
function copyRows(v: unknown): Obj[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_WORLD_MEMBERS + MAX_KNOWN_KEYS) return undefined
  const out: Obj[] = []
  for (const row of v) {
    if (!isObj(row) || typeof row.playerId !== 'string' || typeof row.name !== 'string') return undefined
    const copy: Obj = { playerId: row.playerId, name: row.name }
    for (const field of TALLY_FIELDS) {
      if (!isIntIn(row[field], 0, MAX_TALLY)) return undefined
      copy[field] = row[field]
    }
    out.push(copy)
  }
  return out
}

/** The field value copied when it has the kind, else undefined. */
function copyField(v: unknown, kind: FieldKind): unknown {
  switch (kind) {
    case 'string':
      return typeof v === 'string' ? v : undefined
    case 'int':
      return isInt(v) ? v : undefined
    case 'bool':
      return typeof v === 'boolean' ? v : undefined
    case 'intent':
      return typeof v === 'string' && Object.hasOwn(INTENT_TYPES, v) ? v : undefined
    case 'reason':
      return typeof v === 'string' && Object.hasOwn(REJECT_REASONS, v) ? v : undefined
    case 'ints':
      return Array.isArray(v) && v.every(isInt) ? [...v] : undefined
    case 'strings':
      return Array.isArray(v) && v.every((s) => typeof s === 'string') ? [...v] : undefined
    case 'seeds':
      return Array.isArray(v) && v.length <= Math.max(...PACK_SIZES) && v.every((s) => SEED_IDS.includes(s)) ? [...v] : undefined
    case 'rows':
      return copyRows(v)
    case 'rowsOrNull':
      return v === null ? null : copyRows(v)
    case 'skillUps': {
      if (!Array.isArray(v) || v.length > SKILL_LINES.length * SKILL_LEVELS.length) return undefined
      const ups: Obj[] = []
      for (const up of v) {
        if (!isObj(up)) return undefined
        const line = copyField(up.line, 'skillLine')
        const level = copyField(up.level, 'skillLevel')
        if (line === undefined || level === undefined) return undefined
        ups.push({ line, level })
      }
      return ups
    }
    case 'yearEnd': {
      if (v === null) return null
      if (!isObj(v) || !isInt(v.year) || !isIntIn(v.size, 1, MAX_PLAYERS)) return undefined
      const { year, size, progress } = v
      if (!Array.isArray(progress) || progress.length !== GOALS_PER_YEAR || !progress.every((n) => isIntIn(n, 0, MAX_TALLY))) return undefined
      const tallies = copyRows(v.tallies)
      return tallies === undefined ? undefined : { year, size, progress: [...progress], tallies }
    }
    case 'lines': {
      if (!Array.isArray(v)) return undefined
      const out: Obj[] = []
      for (const line of v) {
        if (!isObj(line)) return undefined
        const item = copyField(line.item, 'produce')
        if (item === undefined || !isInt(line.count) || !isInt(line.gold)) return undefined
        const rarity = line.rarity === undefined ? undefined : copyField(line.rarity, 'rarity')
        if (line.rarity !== undefined && rarity === undefined) return undefined
        out.push({ item, count: line.count, ...(rarity === undefined ? {} : { rarity }), gold: line.gold })
      }
      return out
    }
    default:
      return (ENUMS[kind] as readonly unknown[]).includes(v) ? v : undefined
  }
}

function parseEvent(e: unknown): GameEvent | null {
  if (!isObj(e) || typeof e.type !== 'string' || !Object.hasOwn(EVENT_FIELDS, e.type) || !isInt(e.t)) return null
  const fields = EVENT_FIELDS[e.type as GameEventType]
  const out: Obj = { type: e.type, t: e.t }
  for (const [key, kind] of Object.entries(fields)) {
    if (kind === 'rarity' && e[key] === undefined) continue
    const value = copyField(e[key], kind)
    if (value === undefined) return null
    out[key] = value
  }
  return out as unknown as GameEvent
}

/** FP3, rule 10.2. An EventsMessage of the right shape, else null. */
export function parseEventsMessage(v: unknown): EventsMessage | null {
  if (!isObj(v) || !isInt(v.t) || v.t < 0 || !Array.isArray(v.events)) return null
  const events: GameEvent[] = []
  for (const raw of v.events) {
    const event = parseEvent(raw)
    if (event === null) return null
    events.push(event)
  }
  return { t: v.t, events }
}

const SNAPSHOT_REASONS: readonly SnapshotReason[] = ['dayEnd', 'interval', 'request', 'reconnect']
const ENDED_REASONS: readonly EndedReason[] = ['hostLeft', 'serverError', 'worldLost']

/** FP3, rule 10.2. A SnapshotMessage whose save fromSave accepts, else null. */
export function parseSnapshotMessage(v: unknown): SnapshotMessage | null {
  if (!isObj(v) || !(SNAPSHOT_REASONS as readonly unknown[]).includes(v.reason)) return null
  const save = parseSave(v.save)
  return save === null ? null : { reason: v.reason as SnapshotReason, save }
}

/** FP3, rule 10.2. An EndedMessage with a known reason, else null. */
export function parseEndedMessage(v: unknown): EndedMessage | null {
  if (!isObj(v) || !(ENDED_REASONS as readonly unknown[]).includes(v.reason)) return null
  return { reason: v.reason as EndedReason }
}

/** A CloudMessage of the right shape, else null. */
export function parseCloudMessage(v: unknown): CloudMessage | null {
  if (!isObj(v) || (v.state !== 'saved' && v.state !== 'saving' && v.state !== 'failed')) return null
  if (v.at !== null && !isInt(v.at)) return null
  return { state: v.state, at: v.at }
}

/**
 * FP3, rule 15.4. Keeps the player records whose id is among the first `max` entries of `keep`, in the
 * save's id order. Pure: returns a new save; the result passes fromSave.
 */
export function pruneSave(save: FarmSave, keep: readonly string[], max: number): FarmSave {
  const kept = new Set(keep.slice(0, Math.max(0, max)))
  const out = structuredClone(save)
  out.players = out.players.filter((r) => kept.has(r.id))
  return out
}
