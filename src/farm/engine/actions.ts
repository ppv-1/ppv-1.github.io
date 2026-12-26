// Tile actions: tools, planting and harvest, with their energy costs (specs/farm/game.md rules 8 and 10), over the
// swath of the upgrade level (almanac.md rules 4.3 to 4.6), and laying and lifting water channels (rules 5.2, 5.3).
// Owner: Group D, task FE8. Depends on: constants, common (getPlayer, checkAwakeActor, playerInReach,
// isSeedId, cropOfSeed), channels (hasChannel, canHoldChannel), map (tileAt, isTillable, tileIndex, plotAt), crops (growsIn, isRipe,
// cropDef), crop-effects (growTiles), inventory (addItems, canAdd, removeFromSlot), orders (countHarvest), rarity, rng (nextInt). check<X>/apply<X> contract: see the header of economy.ts.
import { giveSeedBack } from './caches.ts'
import { canHoldChannel, hasChannel } from './channels.ts'
import { applyLiftChest, applyPlaceChest, checkLiftChest, checkPlaceChest, chestAt } from './chest.ts'
import { applyClear, checkClear, clearTiles, isClearingTool } from './clearing.ts'
import {
  addTally,
  checkAwakeActor,
  compostOf,
  cropOfSeed,
  getPlayer,
  isDecorId,
  isMachineId,
  isProduceId,
  isSeedId,
  isToolId,
  playerInReach,
  speciesOfCrate,
  treeOfSapling,
} from './common.ts'
import { applyCompost, checkCompost } from './compost.ts'
import {
  CLEARING_TOOLS_ON,
  COMPOST_ON,
  DECOR_ON,
  ENERGY_CHANNEL,
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  BRIGHT_BONUS_PERCENT,
  HARVEST_BONUS_PERCENT,
  MACHINES_ON,
  ORCHARD_ON,
  PENS_ON,
  RARITY_YIELD,
  STORAGE_ON,
  WILD_SEEDS_ON,
  ZESTROOT_ENERGY,
} from './constants.ts'
import { cropDef, growsIn, isRipe } from './crops.ts'
import { growTiles } from './crop-effects.ts'
import { applyLiftDecor, applyPlaceDecor, checkLiftDecor, checkPlaceDecor } from './decor.ts'
import { fixtureAt, machineAt, penAt } from './fixtures.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import {
  applyLiftMachine,
  applyLoad,
  applyPlaceMachine,
  applyTakeOut,
  checkLiftMachine,
  checkLoad,
  checkPlaceMachine,
  checkTakeOut,
} from './machines.ts'
import { isTillable, plotAt, tileAt, tileIndex, tilesAround } from './map.ts'
import { objectAt } from './objects.ts'
import { applyLiftTree, applyPick, applyPlaceTree, checkLiftTree, checkPick, checkPlaceTree } from './orchard.ts'
import { countHarvest } from './orders.ts'
import { rarityOf, withRarity } from './rarity.ts'
import { maxEnergy } from './skills.ts'
import { nextInt } from './rng.ts'
import {
  applyCollect,
  applyFeed,
  applyLiftPen,
  applyMoveIn,
  applyPlacePen,
  checkCollect,
  checkFeed,
  checkLiftPen,
  checkMoveIn,
  checkPlacePen,
  penTiles,
} from './stock.ts'
import { swath, swathCost } from './upgrades.ts'
import { isWet, weatherToday } from './weather.ts'
import type { RngHolder } from './rng.ts'
import type {
  CropId,
  CropState,
  FarmState,
  GameEvent,
  HarvestIntent,
  InventorySlot,
  ItemId,
  Player,
  Rarity,
  RejectReason,
  TileXY,
  UseItemIntent,
} from './types.ts'

/** Percent scale of the harvest bonus draw (rule 8: `nextInt(100)`). */
const PERCENT = 100
/** Rule 8: a bonus adds exactly one more produce. */
const BONUS_YIELD = 1

/** Energy cost of `useItem` with this item: hoe ENERGY_HOE, wateringCan ENERGY_WATER, a seed ENERGY_PLANT,
 * a channel ENERGY_CHANNEL, anything else null (not usable; clearing tools, chests and the stock update answer in their own modules). Lifting a channel with the hoe costs ENERGY_CHANNEL instead. Pure. */
export function useItemCost(item: ItemId): number | null {
  if (item === 'hoe') return ENERGY_HOE
  if (item === 'wateringCan') return ENERGY_WATER
  if (isSeedId(item)) return ENERGY_PLANT
  if (item === 'channel') return ENERGY_CHANNEL
  return null
}

/** almanac.md rule 5.3: the hoe on a channel lifts it instead of tilling. */
function lifts(state: FarmState, item: ItemId, tx: number, ty: number): boolean {
  return item === 'hoe' && hasChannel(state, tileIndex(tx, ty))
}

/** One `useItem` of the stock or the pantry update: its checks after `noItem`, its effect, and the tiles it changes. */
interface StockUse {
  check: () => RejectReason | null
  apply: (intent: UseItemIntent, events: GameEvent[]) => void
  tiles: TileXY[]
}

/**
 * stock.md rule 11.1: what the selected stack does on this tile when that is a row of the stock update, else null: the hoe on a fixture, feed mix or
 * produce on a pen, and the fixtures, crates and composts whose switch is on. pantry.md rules 6.3 and 6.5: a machine in hand is placed, and on a
 * machine every item without a placing row of its own is a load (`checkLoad` refuses the wrong ones). Reads only.
 */
function stockUse(state: FarmState, player: Player, tx: number, ty: number): StockUse | null {
  const stack = player.inventory[player.selectedSlot] ?? null
  if (stack === null) return null
  const { item } = stack
  const tile = tileIndex(tx, ty)
  const tiles = [{ x: tx, y: ty }]
  if (item === 'hoe') {
    const fixture = fixtureAt(state, tile)
    if (fixture === null) return null
    if (fixture.kind === 'pen') return { check: () => checkLiftPen(player, fixture.pen), apply: (i, e) => applyLiftPen(state, player, fixture.tile, i, e), tiles }
    if (fixture.kind === 'tree') return { check: () => checkLiftTree(player, fixture.tree), apply: (i, e) => applyLiftTree(state, player, i, e), tiles }
    if (fixture.kind === 'machine') return { check: () => checkLiftMachine(state, player, fixture.machine), apply: (i, e) => applyLiftMachine(state, player, fixture.machine, i, e), tiles }
    return { check: () => checkLiftDecor(player, fixture.decor), apply: (i, e) => applyLiftDecor(state, player, fixture.decor, i, e), tiles }
  }
  if (PENS_ON) {
    if (item === 'pen') {
      return { check: () => checkPlacePen(state, player, tx, ty), apply: (i, e) => applyPlacePen(state, player, i, e), tiles: penTiles(player.facing, tx, ty) }
    }
    const pen = penAt(state, tile)?.pen ?? null
    const species = speciesOfCrate(item)
    if (species !== null) {
      return { check: () => checkMoveIn(player, pen, species), apply: (i, e) => (pen === null ? undefined : applyMoveIn(state, player, pen, species, i, e)), tiles }
    }
    if (pen !== null && (item === 'feedMix' || isProduceId(item))) {
      return { check: () => checkFeed(player, pen, stack), apply: (i, e) => applyFeed(state, player, pen, i, e), tiles }
    }
  }
  const tree = ORCHARD_ON ? treeOfSapling(item) : null
  if (tree !== null) return { check: () => checkPlaceTree(state, player, tree, tx, ty), apply: (i, e) => applyPlaceTree(state, player, tree, i, e), tiles }
  if (DECOR_ON && isDecorId(item)) {
    return { check: () => checkPlaceDecor(state, player, item, tx, ty), apply: (i, e) => applyPlaceDecor(state, player, item, i, e), tiles }
  }
  if (MACHINES_ON && isMachineId(item)) {
    return { check: () => checkPlaceMachine(state, player, item, tx, ty), apply: (i, e) => applyPlaceMachine(state, player, item, i, e), tiles }
  }
  const machine = machineAt(state, tile)
  if (machine !== null && !isToolId(item) && item !== 'channel') {
    return { check: () => checkLoad(machine, stack), apply: (i, e) => applyLoad(state, player, machine, i, e), tiles }
  }
  const compost = COMPOST_ON ? compostOf(item) : null
  if (compost !== null) return { check: () => checkCompost(state, player, tx, ty), apply: (i, e) => applyCompost(state, player, compost, i, e), tiles }
  return null
}

/** True if a channel, a chest or a fixture takes up the tile. */
function isTaken(state: FarmState, tile: number): boolean {
  return hasChannel(state, tile) || chestAt(state, tile) !== null || fixtureAt(state, tile) !== null
}

/** The target part of the `useItem` row: why `item` cannot work on this one tile, or null. */
function tileReason(state: FarmState, item: ItemId, tx: number, ty: number): RejectReason | null {
  const plot = plotAt(state, tx, ty)
  const tile = tileIndex(tx, ty)
  if ((item === 'hoe' || item === 'channel') && objectAt(state, tile) !== null) return 'overgrown'
  if (item === 'hoe') {
    const terrain = tileAt(tx, ty)
    const freshSoil = plot === null && terrain !== null && isTillable(terrain) && !isTaken(state, tile)
    const witheredCrop = plot !== null && plot.crop !== null && plot.crop.withered
    if (!freshSoil && !witheredCrop) return 'notTillable'
  } else if (item === 'wateringCan') {
    if (plot === null) return 'notTilled'
    if (plot.watered) return 'alreadyWatered'
  } else if (isSeedId(item)) {
    if (plot === null) return 'notTilled'
    if (plot.crop !== null) return 'occupied'
    if (!growsIn(cropOfSeed(item), state.season)) return 'outOfSeason'
  } else if (item === 'channel') {
    if (!canHoldChannel(tile) || isTaken(state, tile)) return 'cannotPlace'
    if (plot !== null && plot.crop !== null) return 'occupied'
  }
  return null
}

/**
 * Rule 15.2 `useItem` row, in order: `unknownPlayer`, `asleep`, `outOfReach`, `noItem` (selected slot empty),
 * `notUsable` (produce, materials, the rod; any tool but the hoe on a machine, pantry.md rule 6.5); a clearing tool, a chest and the hoe on a chest: the rows of clearing.ts and chest.ts;
 * the items of stock.md and pantry.md, and the hoe on a fixture: `stockUse`;
 * hoe and channel: `overgrown` first; hoe: `notTillable` (not soil with no plot, and not a plot with a withered crop);
 * can: `notTilled` (no plot), `alreadyWatered`; seed: `notTilled` (no plot), `occupied` (crop not null),
 * `outOfSeason`; channel: `cannotPlace`, `occupied` (any crop); then `noEnergy` (cost > energy). The hoe on a channel:
 * `noEnergy`, `inventoryFull` (almanac.md rule 10.1). Answers for the target only. Reads only.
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
  const { item } = stack
  if (item !== 'hoe' && isToolId(item) && machineAt(state, tileIndex(tx, ty)) !== null) return 'notUsable'
  if (CLEARING_TOOLS_ON && isClearingTool(item)) return checkClear(state, player, item, tx, ty)
  if (STORAGE_ON && item === 'chest') return checkPlaceChest(state, player, tx, ty)
  if (item === 'hoe' && chestAt(state, tileIndex(tx, ty)) !== null) return checkLiftChest(state, player, tx, ty)
  const stock = stockUse(state, player, tx, ty)
  if (stock !== null) return stock.check()
  if (lifts(state, item, tx, ty)) {
    if (ENERGY_CHANNEL > player.energy) return 'noEnergy'
    return canAdd(player.inventory, 'channel', 1) ? null : 'inventoryFull'
  }
  const cost = useItemCost(item)
  if (cost === null) return 'notUsable'
  const reason = tileReason(state, item, tx, ty)
  if (reason !== null) return reason
  if (cost > player.energy) return 'noEnergy'
  return null
}

/**
 * The tiles `useItem` changes once `checkUseItem` passed: a pen its 9 tiles, a seed, a channel or a chest (laid or lifted) the target only, a tool the valid tiles of its swath,
 * dropped from the end until the player can pay (almanac.md rules 4.3, 4.4). Reads only.
 */
export function useTiles(state: FarmState, player: Player, tx: number, ty: number): TileXY[] {
  const item = player.inventory[player.selectedSlot]?.item
  if (isClearingTool(item)) return clearTiles(state, player, item, tx, ty)
  const stock = stockUse(state, player, tx, ty)
  if (stock !== null) return stock.tiles
  if ((item !== 'hoe' && item !== 'wateringCan') || lifts(state, item, tx, ty) || chestAt(state, tileIndex(tx, ty)) !== null) return [{ x: tx, y: ty }]
  const tiles = swath(state, player, item, tx, ty).filter((p) => tileReason(state, item, p.x, p.y) === null)
  while (swathCost(state, item, tiles.length) > player.energy) tiles.pop()
  return tiles
}

/** almanac.md rule 5.2: one channel from the selected slot onto the tile; a tilled plot there goes away. Appends `channelLaid`. */
function layChannel(state: FarmState, player: Player, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const tile = tileIndex(tx, ty)
  delete state.plots[String(tile)]
  state.channels = [...state.channels, tile].sort((a, b) => a - b)
  removeFromSlot(player.inventory, player.selectedSlot, 1)
  player.energy -= ENERGY_CHANNEL
  events.push({ type: 'channelLaid', t: state.time, playerId, tx, ty })
}

/** almanac.md rule 5.3: the channel goes back to the bag; soil becomes a plot, path stays path. Appends `channelLifted`. */
function liftChannel(state: FarmState, player: Player, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const tile = tileIndex(tx, ty)
  state.channels = state.channels.filter((c) => c !== tile)
  addItems(player.inventory, 'channel', 1)
  if (tileAt(tx, ty) === 'soil') state.plots[String(tile)] = { watered: isWet(weatherToday(state)), crop: null }
  player.energy -= ENERGY_CHANNEL
  events.push({ type: 'channelLifted', t: state.time, playerId, tx, ty })
}

/**
 * Rule 8 table effect with the selected item on each of `useTiles`, one event per tile; energy -= cost. Hoe on soil:
 * new plot `{ watered, crop: null }`, watered only on a wet day (almanac.md rule 2.1), `tilled`; hoe on a withered crop: `crop = null`, `cleared { crop }`; can:
 * `watered = true`, `watered`; seed: `crop = { kind, days: 0, withered: false }`, seed count - 1 (null at 0),
 * `planted { crop }`; channel: `layChannel`; hoe on a channel: `liftChannel`. Events carry `t: state.time, playerId, tx, ty`.
 */
export function applyUseItem(state: FarmState, intent: UseItemIntent, events: GameEvent[]): void {
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const item = player.inventory[player.selectedSlot]?.item
  if (item === undefined) return
  const { playerId } = intent
  const t = state.time
  if (isClearingTool(item)) return applyClear(state, player, item, intent, events)
  if (item === 'chest') return applyPlaceChest(state, player, intent, events)
  if (item === 'hoe' && chestAt(state, tileIndex(intent.tx, intent.ty)) !== null) return applyLiftChest(state, player, intent, events)
  const stock = stockUse(state, player, intent.tx, intent.ty)
  if (stock !== null) return stock.apply(intent, events)
  if (lifts(state, item, intent.tx, intent.ty)) return liftChannel(state, player, intent, events)
  if (item === 'channel') return layChannel(state, player, intent, events)
  const tiles = useTiles(state, player, intent.tx, intent.ty)
  for (const { x: tx, y: ty } of tiles) {
    const plot = plotAt(state, tx, ty)
    if (item === 'hoe') {
      if (plot === null) {
        state.plots[String(tileIndex(tx, ty))] = { watered: isWet(weatherToday(state)), crop: null }
        events.push({ type: 'tilled', t, playerId, tx, ty })
        addTally(player, 'tilled', 1)
      } else if (plot.crop !== null) {
        const crop = plot.crop.kind
        plot.crop = null
        events.push({ type: 'cleared', t, playerId, tx, ty, crop })
      }
    } else if (item === 'wateringCan') {
      if (plot === null) return
      plot.watered = true
      events.push({ type: 'watered', t, playerId, tx, ty })
      addTally(player, 'watered', 1)
    } else if (isSeedId(item)) {
      if (plot === null) return
      const kind = cropOfSeed(item)
      plot.crop = { kind, days: 0, withered: false }
      removeFromSlot(player.inventory, player.selectedSlot, 1)
      events.push({ type: 'planted', t, playerId, tx, ty, crop: kind })
      addTally(player, 'planted', 1)
    }
  }
  player.energy -= item === 'hoe' || item === 'wateringCan' ? swathCost(state, item, tiles.length) : (useItemCost(item) ?? 0)
}

/**
 * Rule 15.2 `harvest` row, in order: `unknownPlayer`, `asleep`, `outOfReach`, `nothingToHarvest` (no plot, no
 * crop, or not ripe), `noEnergy` (ENERGY_HARVEST > energy), `inventoryFull` (the RARITY_YIELD of
 * the crop's rarity does not fit).
 * On a pen or tree the rows of stock.md rule 11.1, on a machine that of pantry.md rule 6.6. Answers for the target only. Reads only; never draws the RNG.
 */
export function checkHarvest(state: FarmState, intent: HarvestIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, intent.tx, intent.ty)) return 'outOfReach'
  const fixture = fixtureAt(state, tileIndex(intent.tx, intent.ty))
  if (fixture?.kind === 'pen') return checkCollect(player, fixture.pen)
  if (fixture?.kind === 'tree') return checkPick(player, fixture.tree)
  if (fixture?.kind === 'machine') return checkTakeOut(state, player, fixture.machine)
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
 * bonusPercent`, and 1 more of the same rarity if bonus and it fits (else bonus = false). MUTATES `bag` and `rng`.
 */
export function pickCrop(crop: CropState, bag: InventorySlot[], rng: RngHolder, bonusPercent: number): Picked | null {
  const rarity = rarityOf(crop)
  const count = RARITY_YIELD[rarity]
  if (!addItems(bag, crop.kind, count, rarity)) return null
  const bonus = nextInt(rng, PERCENT) < bonusPercent && addItems(bag, crop.kind, BONUS_YIELD, rarity)
  return withRarity({ crop: crop.kind, count: count + (bonus ? BONUS_YIELD : 0), bonus }, rarity)
}

/**
 * Almanac.md rules 4.4, 4.5: `pickCrop` for the ripe tiles of the swath in order, as far as the energy goes, with
 * HARVEST_BONUS_PERCENT (BRIGHT_BONUS_PERCENT on a bright day). A tile whose produce does not fit is skipped without a
 * draw. MUTATES only `bag` and `rng`: the player's own to harvest, copies to look ahead.
 */
export function takeHarvest(state: FarmState, player: Player, tx: number, ty: number, bag: InventorySlot[], rng: RngHolder): (Picked & { tile: TileXY; seedBack: boolean })[] {
  const picked: (Picked & { tile: TileXY; seedBack: boolean })[] = []
  const bonusPercent = weatherToday(state) === 'bright' ? BRIGHT_BONUS_PERCENT : HARVEST_BONUS_PERCENT
  for (const tile of swath(state, player, 'basket', tx, ty)) {
    if (swathCost(state, 'basket', picked.length + 1) > player.energy) break
    const crop = plotAt(state, tile.x, tile.y)?.crop ?? null
    const harvest = crop !== null && isRipe(crop) ? pickCrop(crop, bag, rng, bonusPercent) : null
    if (harvest === null) continue
    const seedBack = WILD_SEEDS_ON && giveSeedBack(state, tileIndex(tile.x, tile.y), harvest.crop, bag)
    picked.push({ tile, ...harvest, seedBack })
  }
  return picked
}

/**
 * On a pen, tree or machine: `applyCollect`, `applyPick` or `applyTakeOut`. Else harvests every tile of `takeHarvest`; energy -= its cost. A crop with regrowDays starts again, common, at
 * `growthDays - regrowDays` (almanac.md rule 15.4), any other crop becomes null; `watered` untouched. Once all are picked
 * and paid for, each zestroot gives energy and each hastebloom grows the crops around it (rules 17.6b, 17.6c). Appends one
 * `harvested { t: state.time, playerId, tx, ty, crop, count, rarity (above common only), bonus, seedBack, regrows }` per tile, then `orderDone` if the harvest order is finished (almanac.md rule 3.6).
 */
export function applyHarvest(state: FarmState, intent: HarvestIntent, events: GameEvent[]): void {
  const { playerId } = intent
  const player = getPlayer(state, playerId)
  if (player === null) return
  const fixture = fixtureAt(state, tileIndex(intent.tx, intent.ty))
  if (fixture?.kind === 'pen') return applyCollect(state, player, fixture.pen, intent, events)
  if (fixture?.kind === 'tree') return applyPick(state, player, fixture.tree, intent, events)
  if (fixture?.kind === 'machine') return applyTakeOut(state, player, fixture.machine, intent, events)
  const picked = takeHarvest(state, player, intent.tx, intent.ty, player.inventory, state)
  for (const { tile, ...harvest } of picked) {
    const plot = plotAt(state, tile.x, tile.y)
    if (plot === null || plot.crop === null) continue
    const { growthDays, regrowDays } = cropDef(harvest.crop)
    plot.crop = regrowDays === null ? null : { kind: harvest.crop, days: growthDays - regrowDays, withered: false }
    events.push({ type: 'harvested', t: state.time, playerId, tx: tile.x, ty: tile.y, ...harvest, regrows: regrowDays !== null })
  }
  player.energy -= swathCost(state, 'basket', picked.length)
  for (const { crop, tile } of picked) {
    const { effect } = cropDef(crop)
    if (effect === 'refreshes') player.energy = Math.min(maxEnergy(state), player.energy + ZESTROOT_ENERGY)
    if (effect === 'hurries') growTiles(state, tilesAround(tileIndex(tile.x, tile.y)), 1)
  }
  const count = picked.reduce((sum, p) => sum + p.count, 0)
  addTally(player, 'harvested', count)
  countHarvest(state, count, events)
}
