// DEV-only `?seed=N` override of the new-farm seed (specs/farm/ui.md rule 3.9). Pure: the caller passes
// `location.search`, and only calls this in DEV builds. Also the farms the playtests start from (rule 12).
import {
  advance,
  createFarm,
  currentBoard,
  DEFAULT_SETTINGS,
  fromSave,
  HAPPY_START,
  objectAt,
  penCover,
  STARTING_GOLD,
  STOCK_ORDERS_ON,
  TICK_MS,
  tileIndex,
  toSave,
} from '../engine/index.ts'
import type { Animal, CompostKind, CropId, DecorId, FarmSave, FarmState, ItemStack, OrchardTree, Season, SpeciesId, TileXY, WorldSettings } from '../engine/index.ts'

const MAX_SEED = 0xffffffff

/** The u32 seed in `?seed=N` (decimal digits only, 0..4294967295), or null when absent or invalid. */
export function devSeed(search: string): number | null {
  const raw = new URLSearchParams(search).get('seed')
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null
  const seed = Number(raw)
  return seed <= MAX_SEED ? seed : null
}

export interface DevFarm {
  seed?: number
  overgrowth?: WorldSettings['overgrowth']
  gold?: number
  season?: Season
  day?: number
  upgrades?: Partial<FarmState['upgrades']>
  /** Each goes, as one stack, into the first empty slot after the starter kit. */
  bag?: readonly ItemStack[]
  rarity?: WorldSettings['rarity']
  recap?: WorldSettings['recap']
  /** x and y are the top-left tile. */
  pens?: readonly (TileXY & { species?: SpeciesId; trough?: number; animals?: readonly Partial<Animal>[] })[]
  trees?: readonly (TileXY & Pick<OrchardTree, 'kind' | 'rarity'> & { days?: number })[]
  decor?: readonly (TileXY & { item: DecorId })[]
  /** Tilled soil. */
  plots?: readonly (TileXY & { crop?: CropId; days?: number; watered?: boolean; compost?: CompostKind })[]
  /** Animals counted for this season's board. */
  orderAnimals?: number
  /** Nights that pass with nobody working. */
  nights?: number
}

/** Puts the fixtures and plots on the farm; what stands there of the overgrowth is cleared. The load after it refuses what cannot be. */
function furnish(state: FarmState, { pens = [], trees = [], decor = [], plots = [] }: DevFarm): void {
  const claim = (tile: number): string => {
    if (objectAt(state, tile) !== null) state.objects[String(tile)] = null
    return String(tile)
  }
  for (const { x, y, species, trough = 0, animals = [] } of pens) {
    const tile = tileIndex(x, y)
    for (const covered of penCover(tile)) claim(covered)
    state.pens[String(tile)] = {
      species: species ?? null,
      trough,
      animals: animals.map(({ happiness = HAPPY_START, tended = false, product = null }) => ({ happiness, tended, product })),
    }
  }
  for (const { x, y, kind, days = 0, rarity } of trees) state.trees[claim(tileIndex(x, y))] = { kind, days, ...(rarity === undefined || rarity === 'common' ? {} : { rarity }) }
  for (const { x, y, item } of decor) state.decor[claim(tileIndex(x, y))] = item
  for (const { x, y, crop, days = 0, watered = false, compost } of plots) {
    state.plots[claim(tileIndex(x, y))] = { watered, crop: crop === undefined ? null : { kind: crop, days, withered: false }, ...(compost === undefined ? {} : { compost }) }
  }
}

/** A new farm that already knows the player, or null when the options make no farm that loads. */
export function devFarm(options: DevFarm, playerId: string, name: string): FarmSave | null {
  try {
    const { seed = 1, overgrowth = DEFAULT_SETTINGS.overgrowth, gold = STARTING_GOLD, season = 'spring', day = 1, upgrades, bag = [], orderAnimals = 0, nights = 0 } = options
    const { rarity = DEFAULT_SETTINGS.rarity, recap = DEFAULT_SETTINGS.recap } = options
    const state = createFarm(seed, { ...DEFAULT_SETTINGS, overgrowth, rarity, recap }, gold)
    // Joining gives the starter kit of this build, with the clearing tools once they are on.
    advance(state, [{ type: 'join', t: 0, playerId, name, record: null }], TICK_MS)
    Object.assign(state, { season, day, upgrades: { ...state.upgrades, ...upgrades } })
    const slots = state.players[playerId]?.inventory ?? []
    for (const stack of bag) {
      const free = slots.indexOf(null)
      if (free < 0) return null
      slots[free] = { ...stack }
    }
    furnish(state, options)
    state.orders.animals = orderAnimals
    if (STOCK_ORDERS_ON && orderAnimals > 0) state.orders.progress = Array.from({ length: currentBoard(state).length }, () => 0)
    for (let night = 0; night < nights; night++) {
      for (const player of Object.values(state.players)) player.asleep = true
      advance(state, [], state.time + TICK_MS)
    }
    const loaded = fromSave(toSave(state))
    return loaded === null ? null : toSave(loaded)
  } catch {
    return null
  }
}
