// Tile actions: tools, planting and harvest, with their energy costs (specs/farm/game.md rules 8 and 10), over the
// swath of the upgrade level (almanac.md rules 4.3 to 4.6).
// Owner: Group D, task FE8. Depends on: constants, common (getPlayer, checkAwakeActor, playerInReach,
// isSeedId, cropOfSeed), channels (hasChannel), map (tileAt, isTillable, tileIndex, plotAt), crops (growsIn, isRipe,
// cropDef), inventory (addItems, canAdd, removeFromSlot), orders (countHarvest), rng (nextInt). check<X>/apply<X> contract: see the header of economy.ts.
import { hasChannel } from './channels.ts'
import { checkAwakeActor, cropOfSeed, getPlayer, isSeedId, playerInReach } from './common.ts'
import {
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  BRIGHT_BONUS_PERCENT,
  HARVEST_BONUS_PERCENT,
  HARVEST_YIELD,
  SWATH_MAX_ENERGY,
  SWATH_WIDTH,
} from './constants.ts'
import { cropDef, growsIn, isRipe } from './crops.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import { isTillable, plotAt, tileAt, tileIndex } from './map.ts'
import { countHarvest } from './orders.ts'
import { nextInt } from './rng.ts'
import { isWet, weatherToday } from './weather.ts'
import type { RngHolder } from './rng.ts'
import type {
  CropId,
  FarmState,
  GameEvent,
  HarvestIntent,
  InventorySlot,
  ItemId,
  Player,
  RejectReason,
  TileXY,
  UseItemIntent,
} from './types.ts'

/** Percent scale of the harvest bonus draw (rule 8: `nextInt(100)`). */
const PERCENT = 100
/** Rule 8: a bonus adds exactly one more produce. */
const BONUS_YIELD = 1

type SwathLine = keyof typeof SWATH_MAX_ENERGY
const BASE_ENERGY: Readonly<Record<SwathLine, number>> = { hoe: ENERGY_HOE, wateringCan: ENERGY_WATER, basket: ENERGY_HARVEST }

/** almanac.md rule 4.3: the target, then the tiles beside it across the facing, lower coordinate first. Not clipped to the map. */
function swath(state: FarmState, player: Player, line: SwathLine, tx: number, ty: number): TileXY[] {
  const tiles: TileXY[] = [{ x: tx, y: ty }]
  const alongX = player.facing === 'up' || player.facing === 'down'
  for (let d = 1; 2 * d < (SWATH_WIDTH[state.upgrades[line] - 1] ?? 1); d++) {
    for (const side of [-d, d]) tiles.push(alongX ? { x: tx + side, y: ty } : { x: tx, y: ty + side })
  }
  return tiles
}

/** almanac.md rule 4.4: energy for `n` tiles, the lowest among the owned levels that reach that many. */
function swathCost(state: FarmState, line: SwathLine, n: number): number {
  const base = BASE_ENERGY[line]
  const owned = SWATH_MAX_ENERGY[line].slice(0, state.upgrades[line])
  return Math.min(n * base, ...owned.filter((_, i) => (SWATH_WIDTH[i] ?? 0) >= n))
}

/** Energy cost of `useItem` with this item: hoe ENERGY_HOE, wateringCan ENERGY_WATER, a seed ENERGY_PLANT,
 * produce null (not usable). Pure. */
export function useItemCost(item: ItemId): number | null {
  if (item === 'hoe') return ENERGY_HOE
  if (item === 'wateringCan') return ENERGY_WATER
  if (isSeedId(item)) return ENERGY_PLANT
  return null
}

/** The target part of the `useItem` row: why `item` cannot work on this one tile, or null. */
function tileReason(state: FarmState, item: ItemId, tx: number, ty: number): RejectReason | null {
  const plot = plotAt(state, tx, ty)
  if (item === 'hoe') {
    const terrain = tileAt(tx, ty)
    const freshSoil = plot === null && terrain !== null && isTillable(terrain) && !hasChannel(state, tileIndex(tx, ty))
    const witheredCrop = plot !== null && plot.crop !== null && plot.crop.withered
    if (!freshSoil && !witheredCrop) return 'notTillable'
  } else if (item === 'wateringCan') {
    if (plot === null) return 'notTilled'
    if (plot.watered) return 'alreadyWatered'
  } else if (isSeedId(item)) {
    if (plot === null) return 'notTilled'
    if (plot.crop !== null) return 'occupied'
    if (!growsIn(cropOfSeed(item), state.season)) return 'outOfSeason'
  }
  return null
}

/**
 * Rule 15.2 `useItem` row, in order: `unknownPlayer`, `asleep`, `outOfReach`, `noItem` (selected slot empty),
 * `notUsable` (produce); hoe: `notTillable` (not soil with no plot, and not a plot with a withered crop);
 * can: `notTilled` (no plot), `alreadyWatered`; seed: `notTilled` (no plot), `occupied` (crop not null),
 * `outOfSeason`; then `noEnergy` (cost > energy). Answers for the target only. Reads only.
 */
export function checkUseItem(state: FarmState, intent: UseItemIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  const { tx, ty } = intent
  if (!playerInReach(player, tx, ty)) return 'outOfReach'
  const stack = player.inventory[player.selectedSlot] ?? null
  if (stack === null) return 'noItem'
  const cost = useItemCost(stack.item)
  if (cost === null) return 'notUsable'
  const reason = tileReason(state, stack.item, tx, ty)
  if (reason !== null) return reason
  if (cost > player.energy) return 'noEnergy'
  return null
}

/**
 * The tiles `useItem` changes once `checkUseItem` passed: a seed the target only, a tool the valid tiles of its swath,
 * dropped from the end until the player can pay (almanac.md rules 4.3, 4.4). Reads only.
 */
export function useTiles(state: FarmState, player: Player, tx: number, ty: number): TileXY[] {
  const item = player.inventory[player.selectedSlot]?.item
  if (item !== 'hoe' && item !== 'wateringCan') return [{ x: tx, y: ty }]
  const tiles = swath(state, player, item, tx, ty).filter((p) => tileReason(state, item, p.x, p.y) === null)
  while (swathCost(state, item, tiles.length) > player.energy) tiles.pop()
  return tiles
}

/**
 * Rule 8 table effect with the selected item on each of `useTiles`, one event per tile; energy -= cost. Hoe on soil:
 * new plot `{ watered, crop: null }`, watered only on a wet day (almanac.md rule 2.1), `tilled`; hoe on a withered crop: `crop = null`, `cleared { crop }`; can:
 * `watered = true`, `watered`; seed: `crop = { kind, days: 0, withered: false }`, seed count - 1 (null at 0),
 * `planted { crop }`. Events carry `t: state.time, playerId, tx, ty`.
 */
export function applyUseItem(state: FarmState, intent: UseItemIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const item = player.inventory[player.selectedSlot]?.item
  if (item === undefined) return
  const { playerId } = intent
  const t = state.time
  const tiles = useTiles(state, player, intent.tx, intent.ty)
  for (const { x: tx, y: ty } of tiles) {
    const plot = plotAt(state, tx, ty)
    if (item === 'hoe') {
      if (plot === null) {
        state.plots[String(tileIndex(tx, ty))] = { watered: isWet(weatherToday(state)), crop: null }
        events.push({ type: 'tilled', t, playerId, tx, ty })
      } else if (plot.crop !== null) {
        const crop = plot.crop.kind
        plot.crop = null
        events.push({ type: 'cleared', t, playerId, tx, ty, crop })
      }
    } else if (item === 'wateringCan') {
      if (plot === null) return
      plot.watered = true
      events.push({ type: 'watered', t, playerId, tx, ty })
    } else if (isSeedId(item)) {
      if (plot === null) return
      const kind = cropOfSeed(item)
      plot.crop = { kind, days: 0, withered: false }
      removeFromSlot(player.inventory, player.selectedSlot, 1)
      events.push({ type: 'planted', t, playerId, tx, ty, crop: kind })
    }
  }
  player.energy -= item === 'hoe' || item === 'wateringCan' ? swathCost(state, item, tiles.length) : (useItemCost(item) ?? 0)
}

/**
 * Rule 15.2 `harvest` row, in order: `unknownPlayer`, `asleep`, `outOfReach`, `nothingToHarvest` (no plot, no
 * crop, or not ripe), `noEnergy` (ENERGY_HARVEST > energy), `inventoryFull` (HARVEST_YIELD does not fit).
 * Answers for the target only. Reads only; never draws the RNG.
 */
export function checkHarvest(state: FarmState, intent: HarvestIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, intent.tx, intent.ty)) return 'outOfReach'
  const plot = plotAt(state, intent.tx, intent.ty)
  if (plot === null || plot.crop === null || !isRipe(plot.crop)) return 'nothingToHarvest'
  if (ENERGY_HARVEST > player.energy) return 'noEnergy'
  if (!canAdd(player.inventory, plot.crop.kind, HARVEST_YIELD)) return 'inventoryFull'
  return null
}

/** One harvested tile. */
interface Picked {
  tile: TileXY
  crop: CropId
  count: number
  bonus: boolean
}

/**
 * Rule 8 and almanac.md rules 4.4, 4.5: the ripe tiles of the swath in order, as far as the energy goes. Each makes
 * one draw, `bonus = nextInt(100) < HARVEST_BONUS_PERCENT` (BRIGHT_BONUS_PERCENT on a bright day), and adds HARVEST_YIELD produce to `bag`, plus 1 more if
 * bonus and it fits (else bonus = false). A tile whose produce does not fit is skipped without a draw. MUTATES only
 * `bag` and `rng`: the player's own to harvest, copies to look ahead.
 */
export function takeHarvest(state: FarmState, player: Player, tx: number, ty: number, bag: InventorySlot[], rng: RngHolder): Picked[] {
  const picked: Picked[] = []
  const bonusPercent = weatherToday(state) === 'bright' ? BRIGHT_BONUS_PERCENT : HARVEST_BONUS_PERCENT
  for (const tile of swath(state, player, 'basket', tx, ty)) {
    if (swathCost(state, 'basket', picked.length + 1) > player.energy) break
    const crop = plotAt(state, tile.x, tile.y)?.crop ?? null
    if (crop === null || !isRipe(crop) || !addItems(bag, crop.kind, HARVEST_YIELD)) continue
    const bonus = nextInt(rng, PERCENT) < bonusPercent && addItems(bag, crop.kind, BONUS_YIELD)
    picked.push({ tile, crop: crop.kind, count: HARVEST_YIELD + (bonus ? BONUS_YIELD : 0), bonus })
  }
  return picked
}

/**
 * Harvests every tile of `takeHarvest`; energy -= its cost. A crop with regrowDays gets `days = growthDays -
 * regrowDays`, any other crop `crop = null`; `watered` untouched. Appends one
 * `harvested { t: state.time, playerId, tx, ty, crop, count, bonus, regrows }` per tile, then `orderDone` if the harvest order is finished (almanac.md rule 3.6).
 */
export function applyHarvest(state: FarmState, intent: HarvestIntent, events: GameEvent[]): void {
  const { playerId } = intent
  const player = getPlayer(state, playerId)
  if (player === null) return
  const picked = takeHarvest(state, player, intent.tx, intent.ty, player.inventory, state)
  for (const { tile, ...harvest } of picked) {
    const plot = plotAt(state, tile.x, tile.y)
    if (plot === null || plot.crop === null) continue
    const def = cropDef(harvest.crop)
    const regrows = def.regrowDays !== null
    if (def.regrowDays !== null) plot.crop.days = def.growthDays - def.regrowDays
    else plot.crop = null
    events.push({ type: 'harvested', t: state.time, playerId, tx: tile.x, ty: tile.y, ...harvest, regrows })
  }
  player.energy -= swathCost(state, 'basket', picked.length)
  countHarvest(state, picked.reduce((sum, p) => sum + p.count, 0), events)
}
