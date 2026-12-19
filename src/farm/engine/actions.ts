// Tile actions: tools, planting and harvest, with their energy costs (specs/farm/game.md rules 8 and 10).
// Owner: Group D, task FE8. Depends on: constants, common (getPlayer, checkAwakeActor, playerInReach,
// isSeedId, cropOfSeed), map (tileAt, isTillable, tileIndex, plotAt), crops (growsIn, isRipe, cropDef), inventory
// (addItems, canAdd, removeFromSlot), orders (countHarvest), rarity, rng (nextInt). check<X>/apply<X> contract:
// see the header of economy.ts.
import { checkAwakeActor, cropOfSeed, getPlayer, isSeedId, playerInReach } from './common.ts'
import {
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  HARVEST_BONUS_PERCENT,
  RARITY_YIELD,
} from './constants.ts'
import { cropDef, growsIn, isRipe } from './crops.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import { isTillable, plotAt, tileAt, tileIndex } from './map.ts'
import { countHarvest } from './orders.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { nextInt } from './rng.ts'
import type { RngHolder } from './rng.ts'
import type {
  CropId,
  CropState,
  FarmState,
  GameEvent,
  HarvestIntent,
  InventorySlot,
  ItemId,
  Rarity,
  RejectReason,
  UseItemIntent,
} from './types.ts'

/** Percent scale of the harvest bonus draw (rule 8: `nextInt(100)`). */
const PERCENT = 100
/** Rule 8: a bonus adds exactly one more produce. */
const BONUS_YIELD = 1

/** Energy cost of `useItem` with this item: hoe ENERGY_HOE, wateringCan ENERGY_WATER, a seed ENERGY_PLANT,
 * produce null (not usable). Pure. */
export function useItemCost(item: ItemId): number | null {
  if (item === 'hoe') return ENERGY_HOE
  if (item === 'wateringCan') return ENERGY_WATER
  if (isSeedId(item)) return ENERGY_PLANT
  return null
}

/**
 * Rule 15.2 `useItem` row, in order: `unknownPlayer`, `asleep`, `outOfReach`, `noItem` (selected slot empty),
 * `notUsable` (produce); hoe: `notTillable` (not soil with no plot, and not a plot with a withered crop);
 * can: `notTilled` (no plot), `alreadyWatered`; seed: `notTilled` (no plot), `occupied` (crop not null),
 * `outOfSeason`; then `noEnergy` (cost > energy). Reads only.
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
  const plot = plotAt(state, tx, ty)
  if (stack.item === 'hoe') {
    const terrain = tileAt(tx, ty)
    const freshSoil = plot === null && terrain !== null && isTillable(terrain)
    const witheredCrop = plot !== null && plot.crop !== null && plot.crop.withered
    if (!freshSoil && !witheredCrop) return 'notTillable'
  } else if (stack.item === 'wateringCan') {
    if (plot === null) return 'notTilled'
    if (plot.watered) return 'alreadyWatered'
  } else if (isSeedId(stack.item)) {
    if (plot === null) return 'notTilled'
    if (plot.crop !== null) return 'occupied'
    if (!growsIn(cropOfSeed(stack.item), state.season)) return 'outOfSeason'
  }
  if (cost > player.energy) return 'noEnergy'
  return null
}

/**
 * Rule 8 table effect with the selected item; energy -= cost. Hoe on soil: new plot `{ watered: false, crop:
 * null }`, `tilled`; hoe on a withered crop: `crop = null`, `cleared { crop }`; can: `watered = true`,
 * `watered`; seed: `crop = { kind, days: 0, withered: false }`, seed count - 1 (null at 0), `planted { crop }`.
 * Events carry `t: state.time, playerId, tx, ty`.
 */
export function applyUseItem(state: FarmState, intent: UseItemIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const stack = player.inventory[player.selectedSlot] ?? null
  if (stack === null) return
  const cost = useItemCost(stack.item)
  if (cost === null) return
  const { tx, ty, playerId } = intent
  const t = state.time
  const plot = plotAt(state, tx, ty)
  if (stack.item === 'hoe') {
    if (plot === null) {
      state.plots[String(tileIndex(tx, ty))] = { watered: false, crop: null }
      events.push({ type: 'tilled', t, playerId, tx, ty })
    } else if (plot.crop !== null) {
      const crop = plot.crop.kind
      plot.crop = null
      events.push({ type: 'cleared', t, playerId, tx, ty, crop })
    }
  } else if (stack.item === 'wateringCan') {
    if (plot === null) return
    plot.watered = true
    events.push({ type: 'watered', t, playerId, tx, ty })
  } else if (isSeedId(stack.item)) {
    if (plot === null) return
    const kind = cropOfSeed(stack.item)
    plot.crop = { kind, days: 0, withered: false }
    removeFromSlot(player.inventory, player.selectedSlot, 1)
    events.push({ type: 'planted', t, playerId, tx, ty, crop: kind })
  }
  player.energy -= cost
}

/**
 * Rule 15.2 `harvest` row, in order: `unknownPlayer`, `asleep`, `outOfReach`, `nothingToHarvest` (no plot, no
 * crop, or not ripe), `noEnergy` (ENERGY_HARVEST > energy), `inventoryFull` (the RARITY_YIELD of
 * the crop's rarity does not fit).
 * Reads only; never draws the RNG.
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
  const rarity = rarityOf(plot.crop)
  if (!canAdd(player.inventory, plot.crop.kind, RARITY_YIELD[rarity], rarity)) return 'inventoryFull'
  return null
}

/** What one harvested crop put in the bag. */
export interface Picked {
  crop: CropId
  count: number
  bonus: boolean
  rarity?: Rarity
}

/**
 * The only place where a ripe crop turns into produce (rule 8, almanac.md rules 15.1, 15.5, 15.6): adds the RARITY_YIELD of
 * its rarity, or returns null without a draw when that does not fit. Then one draw, `bonus = nextInt(100) <
 * HARVEST_BONUS_PERCENT`, and 1 more of the same rarity if bonus and it fits (else bonus = false). MUTATES `bag` and `rng`.
 */
export function pickCrop(crop: CropState, bag: InventorySlot[], rng: RngHolder): Picked | null {
  const rarity = rarityOf(crop)
  const count = RARITY_YIELD[rarity]
  if (!addItems(bag, crop.kind, count, rarity)) return null
  const bonus = nextInt(rng, PERCENT) < HARVEST_BONUS_PERCENT && addItems(bag, crop.kind, BONUS_YIELD, rarity)
  return withRarity({ crop: crop.kind, count: count + (bonus ? BONUS_YIELD : 0), bonus }, rarity)
}

/**
 * Rule 8 harvest effect: `pickCrop`; energy -= ENERGY_HARVEST; a crop with regrowDays starts again, common, at
 * `growthDays - regrowDays` (almanac.md rule 15.4), any other crop becomes null; `watered` untouched.
 * Appends `harvested { t: state.time, playerId, tx, ty, crop, count, rarity (above common only), bonus, regrows }`, then
 * `orderDone` if the harvest order is finished (almanac.md rule 3.6).
 */
export function applyHarvest(state: FarmState, intent: HarvestIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const { tx, ty, playerId } = intent
  const plot = plotAt(state, tx, ty)
  if (plot === null || plot.crop === null) return
  const picked = pickCrop(plot.crop, player.inventory, state)
  if (picked === null) return
  player.energy -= ENERGY_HARVEST
  const { growthDays, regrowDays } = cropDef(picked.crop)
  plot.crop = regrowDays === null ? null : { kind: picked.crop, days: growthDays - regrowDays, withered: false }
  events.push({ type: 'harvested', t: state.time, playerId, tx, ty, ...picked, regrows: regrowDays !== null })
  countHarvest(state, picked.count, events)
}
