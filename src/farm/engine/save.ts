// Save, load, validation and migration (specs/farm/game.md rule 17). Owner: Group B, task FE11.
// Depends on: constants, common (id guards, copyRecord, getPlayer, getAbsent, setOwn), map (tileAt for plot
// keys), crops (cropDef, growsIn), inventory (maxStackOf).
import { copyRecord, getAbsent, getPlayer, isCropId, isItemId, setOwn } from './common.ts'
import {
  DAYS_PER_SEASON,
  FIRST_YEAR,
  HOTBAR_SLOTS,
  INVENTORY_SLOTS,
  MAP_H,
  MAP_W,
  MAX_BIN_COUNT,
  MAX_ENERGY,
  MAX_GOLD,
  MAX_NAME_LENGTH,
  MAX_PLAYER_ID_LENGTH,
  MAX_TIME,
  MAX_YEAR,
  MS_PER_DAY,
  SAVE_MIGRATIONS,
  SAVE_VERSION,
  SEASONS,
  TICK_MS,
} from './constants.ts'
import { cropDef, growsIn } from './crops.ts'
import { maxStackOf } from './inventory.ts'
import { tileAt } from './map.ts'
import type {
  CropState,
  FarmSave,
  FarmState,
  InventorySlot,
  ItemStack,
  PlayerRecord,
  Plot,
  SaveMigration,
  Season,
} from './types.ts'

/** Largest u32, the range of `seed` and `rng`. */
const U32_MAX = 0xffffffff

/** A non-null, non-array object whose prototype is Object.prototype or null (what JSON.parse makes). */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** A safe integer in lo..hi inclusive. */
function isIntIn(value: unknown, lo: number, hi: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= lo && value <= hi
}

/** A string of lo..hi UTF-16 code units. */
function isStringIn(value: unknown, lo: number, hi: number): value is string {
  return typeof value === 'string' && value.length >= lo && value.length <= hi
}

function isSeason(value: unknown): value is Season {
  return typeof value === 'string' && (SEASONS as readonly string[]).includes(value)
}

/** An own data property of `obj`, or undefined when missing (never reads the prototype chain). */
function field(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined
}

function isSlot(value: unknown): value is InventorySlot {
  if (value === null) return true
  if (!isPlainObject(value)) return false
  const item = field(value, 'item')
  return isItemId(item) && isIntIn(field(value, 'count'), 1, maxStackOf(item))
}

function isRecordUnsafe(value: unknown): value is PlayerRecord {
  if (!isPlainObject(value)) return false
  if (!isStringIn(field(value, 'id'), 1, MAX_PLAYER_ID_LENGTH)) return false
  if (!isStringIn(field(value, 'name'), 1, MAX_NAME_LENGTH)) return false
  const inventory = field(value, 'inventory')
  if (!Array.isArray(inventory) || inventory.length !== INVENTORY_SLOTS) return false
  // An index loop, not `every`, so holes in a sparse array are read as undefined and rejected.
  for (let i = 0; i < inventory.length; i++) if (!isSlot(inventory[i])) return false
  if (!isIntIn(field(value, 'selectedSlot'), 0, HOTBAR_SLOTS - 1)) return false
  return isIntIn(field(value, 'energy'), 0, MAX_ENERGY)
}

/**
 * Rule 17.2 `isPlayerRecord`: a plain object with `id` string of 1..MAX_PLAYER_ID_LENGTH code units, `name` 1..
 * MAX_NAME_LENGTH, `inventory` an array of exactly INVENTORY_SLOTS entries each null or `{ item: ItemId,
 * count: integer 1..maxStackOf(item) }`, `selectedSlot` integer 0..HOTBAR_SLOTS-1, `energy` integer
 * 0..MAX_ENERGY. Extra fields are allowed (ignored). Never throws. Also used by intents.isIntent for `join.record`.
 */
export function isPlayerRecord(value: unknown): value is PlayerRecord {
  try {
    return isRecordUnsafe(value)
  } catch {
    // A hostile getter or proxy: not a record.
    return false
  }
}

/**
 * Rule 19: deep copy of the PlayerRecord fields (common.copyRecord) of the present player with this id, else of
 * the absent record, else null. Reads only.
 */
export function playerRecord(state: FarmState, playerId: string): PlayerRecord | null {
  const record = getPlayer(state, playerId) ?? getAbsent(state, playerId)
  return record === null ? null : copyRecord(record)
}

function copyPlot(plot: Plot): Plot {
  return {
    watered: plot.watered,
    crop: plot.crop === null ? null : { kind: plot.crop.kind, days: plot.crop.days, withered: plot.crop.withered },
  }
}

/**
 * Rule 17.1: `{ version: SAVE_VERSION, seed, time, clockMs, year, season, day, gold, rng, plots, bin, players }`
 * with deep copies of plots and bin, and `players` = the record fields of every present player and every absent
 * record, ascending by id. Exactly these keys; plain JSON. Reads only.
 */
export function toSave(state: FarmState): FarmSave {
  const plots: Record<string, Plot> = {}
  for (const index of Object.keys(state.plots).map(Number).sort((a, b) => a - b)) {
    const plot = state.plots[String(index)]
    if (plot !== undefined) plots[String(index)] = copyPlot(plot)
  }
  const ids = [...new Set([...Object.keys(state.players), ...Object.keys(state.absent)])].sort()
  const players: PlayerRecord[] = []
  for (const id of ids) {
    const record = playerRecord(state, id)
    if (record !== null) players.push(record)
  }
  return {
    version: SAVE_VERSION,
    seed: state.seed,
    time: state.time,
    clockMs: state.clockMs,
    year: state.year,
    season: state.season,
    day: state.day,
    gold: state.gold,
    rng: state.rng,
    plots,
    bin: state.bin.map((e) => ({ item: e.item, count: e.count })),
    players,
  }
}

/** Rule 17.2 to 17.4: `fromSaveWith(value, SAVE_MIGRATIONS)`. Never throws. */
export function fromSave(value: unknown): FarmState | null {
  return fromSaveWith(value, SAVE_MIGRATIONS)
}

/** Deep copy of plain objects and arrays; anything else is kept as is (validation rejects it later). */
function copyJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = []
    for (let i = 0; i < value.length; i++) out.push(copyJson(value[i]))
    return out
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value)) setOwn(out, key, copyJson(value[key]))
    return out
  }
  return value
}

/**
 * The internal migrator with an injectable table (G-AC-52). Returns null unless `value` is a plain object whose
 * `version` is an integer in 1..`migrations.length + 1`; applies `migrations[v - 1]` for v from the save's
 * version up to `migrations.length` in order (any throw gives null), then validates every rule-17.2 field
 * (`validateSave`). The final version must equal `migrations.length + 1`. Never throws; never mutates `value`.
 */
export function fromSaveWith(value: unknown, migrations: readonly SaveMigration[]): FarmState | null {
  try {
    if (!isPlainObject(value)) return null
    const version = field(value, 'version')
    const latest = migrations.length + 1
    if (!isIntIn(version, 1, latest)) return null
    let raw: Record<string, unknown> = value
    if (version < latest) {
      // Migrations may edit their input in place; work on a copy so the caller's value stays untouched.
      const copy = copyJson(value)
      if (!isPlainObject(copy)) return null
      raw = copy
      for (let v = version; v <= migrations.length; v++) {
        const step = migrations[v - 1]
        if (step === undefined) return null
        const next: unknown = step(raw)
        if (!isPlainObject(next)) return null
        raw = next
      }
    }
    if (field(raw, 'version') !== latest) return null
    return validateSave(raw)
  } catch {
    // A throwing migration (or a hostile getter) gives null, never an exception.
    return null
  }
}

/** Rule 17.2 plot key: the canonical decimal string of a soil tile index. */
function plotKeyIndex(key: string): number | null {
  const index = Number(key)
  if (!Number.isInteger(index) || index < 0 || index >= MAP_W * MAP_H || String(index) !== key) return null
  return tileAt(index % MAP_W, Math.floor(index / MAP_W)) === 'soil' ? index : null
}

function parsePlot(value: unknown, season: Season): Plot | null {
  if (!isPlainObject(value)) return null
  const watered = field(value, 'watered')
  if (typeof watered !== 'boolean') return null
  const crop = field(value, 'crop')
  if (crop === null) return { watered, crop: null }
  if (!isPlainObject(crop)) return null
  const kind = field(crop, 'kind')
  const days = field(crop, 'days')
  const withered = field(crop, 'withered')
  if (!isCropId(kind) || typeof withered !== 'boolean') return null
  if (!isIntIn(days, 0, cropDef(kind).growthDays)) return null
  if (!withered && !growsIn(kind, season)) return null
  const state: CropState = { kind, days, withered }
  return { watered, crop: state }
}

function parsePlots(value: unknown, season: Season): Record<string, Plot> | null {
  if (!isPlainObject(value)) return null
  const entries: { index: number; plot: Plot }[] = []
  for (const key of Object.keys(value)) {
    const index = plotKeyIndex(key)
    if (index === null) return null
    const plot = parsePlot(value[key], season)
    if (plot === null) return null
    entries.push({ index, plot })
  }
  entries.sort((a, b) => a.index - b.index)
  const plots: Record<string, Plot> = {}
  for (const e of entries) plots[String(e.index)] = e.plot
  return plots
}

function parseBin(value: unknown): ItemStack[] | null {
  if (!Array.isArray(value)) return null
  const bin: ItemStack[] = []
  for (let i = 0; i < value.length; i++) {
    const entry: unknown = value[i]
    if (!isPlainObject(entry)) return null
    const item = field(entry, 'item')
    const count = field(entry, 'count')
    if (!isCropId(item) || !isIntIn(count, 1, MAX_BIN_COUNT)) return null
    if (bin.some((e) => e.item === item)) return null
    bin.push({ item, count })
  }
  return bin
}

function parsePlayers(value: unknown): Record<string, PlayerRecord> | null {
  if (!Array.isArray(value)) return null
  const records: PlayerRecord[] = []
  for (let i = 0; i < value.length; i++) {
    const record: unknown = value[i]
    if (!isRecordUnsafe(record)) return null
    if (records.some((r) => r.id === record.id)) return null
    records.push(copyRecord(record))
  }
  records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const absent: Record<string, PlayerRecord> = {}
  for (const r of records) setOwn(absent, r.id, r)
  return absent
}

/**
 * Rule 17.2 field validation of an already-migrated object, version ignored: returns a fresh FarmState with
 * `players = {}` and every record in `absent` (rule 17.3), unknown fields dropped, or null if any field fails.
 * Never throws.
 */
export function validateSave(raw: Record<string, unknown>): FarmState | null {
  try {
    if (!isPlainObject(raw)) return null
    const seed = field(raw, 'seed')
    const rng = field(raw, 'rng')
    const time = field(raw, 'time')
    const clockMs = field(raw, 'clockMs')
    const year = field(raw, 'year')
    const season = field(raw, 'season')
    const day = field(raw, 'day')
    const gold = field(raw, 'gold')
    if (!isIntIn(seed, 0, U32_MAX) || !isIntIn(rng, 0, U32_MAX)) return null
    if (!isIntIn(time, 0, MAX_TIME) || time % TICK_MS !== 0) return null
    if (!isIntIn(clockMs, 0, MS_PER_DAY - TICK_MS) || clockMs % TICK_MS !== 0) return null
    if (!isIntIn(year, FIRST_YEAR, MAX_YEAR)) return null
    if (!isSeason(season)) return null
    if (!isIntIn(day, 1, DAYS_PER_SEASON)) return null
    if (!isIntIn(gold, 0, MAX_GOLD)) return null
    const plots = parsePlots(field(raw, 'plots'), season)
    if (plots === null) return null
    const bin = parseBin(field(raw, 'bin'))
    if (bin === null) return null
    const absent = parsePlayers(field(raw, 'players'))
    if (absent === null) return null
    return { seed, time, clockMs, year, season, day, gold, rng, plots, bin, players: {}, absent }
  } catch {
    // A hostile getter or proxy: not a save.
    return null
  }
}
