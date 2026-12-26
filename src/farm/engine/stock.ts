// Pens and their animals (specs/farm/stock.md rules 2 to 4). Owner: SK1. The shared files call the
// checks and effects only while PENS_ON. Placing and lifting go through place-fixture.ts. Tended and collected animals are counted with
// `countTend` and `countCollected` of orders.ts. Do not import actions.ts, movement.ts or day-end.ts.
// check<X>/apply<X> contract: see the header of economy.ts; the shared checks up to `outOfReach` and `noItem` have passed.
// Depends on: constants, common, fixtures, inventory, map, orders, place-fixture, rarity, weather (dayIndexOf).
import { checkAwakeActor, getPlayer, playerInReach } from './common.ts'
import {
  ENERGY_FEED,
  ENERGY_HARVEST,
  ENERGY_PLACE,
  ENERGY_TEND,
  FEED_PER_CROP,
  HAPPY_HUNGRY,
  HAPPY_LEFT_ALONE,
  HAPPY_LUCK,
  HAPPY_MAX,
  HAPPY_PRODUCES,
  HAPPY_START,
  HAPPY_TENDED,
  PEN_ANIMALS,
  PEN_SIZE,
  RARITY_YIELD,
  SPECIES,
  TROUGH_MAX,
} from './constants.ts'
import { penAt } from './fixtures.ts'
import { addItems, canAdd, removeFromSlot } from './inventory.ts'
import { tileIndex } from './map.ts'
import { countCollected, countTend } from './orders.ts'
import { checkLift, checkPlace, payLifted, payPlaced } from './place-fixture.ts'
import { rarityOf, rollRarity, settingsLuck, withRarity } from './rarity.ts'
import { rareExtra } from './skills.ts'
import type { FarmState, Facing, GameEvent, HarvestIntent, ItemStack, Pen, Player, RejectReason, SpeciesId, StockItemId, TendIntent, TileXY, UseItemIntent } from './types.ts'
import { dayIndexOf } from './weather.ts'

/** Rule 2.1: the 9 tiles a pen placed at (tx, ty) would cover, row by row, so the first is its key; not clipped to the map. Pure. */
export function penTiles(facing: Facing, tx: number, ty: number): TileXY[] {
  const half = (PEN_SIZE - 1) / 2
  const left = facing === 'left' ? tx - PEN_SIZE + 1 : facing === 'right' ? tx : tx - half
  const top = facing === 'up' ? ty - PEN_SIZE + 1 : facing === 'down' ? ty : ty - half
  return Array.from({ length: PEN_SIZE * PEN_SIZE }, (_, i) => ({ x: left + (i % PEN_SIZE), y: top + Math.floor(i / PEN_SIZE) }))
}

/** `useItem` with a pen: `checkPlace` on `penTiles`. Reads only. */
export function checkPlacePen(state: FarmState, player: Player, tx: number, ty: number): RejectReason | null {
  return checkPlace(state, player, 'pen', penTiles(player.facing, tx, ty))
}

/** Rules 2.1 and 2.4: an empty pen with an empty trough. Appends `placed`. */
export function applyPlacePen(state: FarmState, player: Player, intent: UseItemIntent, events: GameEvent[]): void {
  const tiles = penTiles(player.facing, intent.tx, intent.ty)
  const [corner] = tiles
  if (corner === undefined) return
  payPlaced(state, player, 'pen', tiles, intent, events)
  state.pens[String(tileIndex(corner.x, corner.y))] = { species: null, trough: 0, animals: [] }
}

/** What the next lift takes out: the crate of the last animal, or the empty pen. */
function liftedItem(pen: Pen): StockItemId {
  return pen.species === null ? 'pen' : `${pen.species}Crate`
}

/** Rule 2.5, the hoe on a pen: `occupied` (the last animal's product waits, or it was tended today: moved in again it could be tended twice), then `checkLift` for its crate, or for the pen when it is empty. Reads only. */
export function checkLiftPen(player: Player, pen: Pen): RejectReason | null {
  const last = pen.animals.at(-1)
  if (last !== undefined && (last.product !== null || last.tended)) return 'occupied'
  return checkLift(player, liftedItem(pen))
}

/** Rule 2.5: the last animal goes back in its crate, or the empty pen into the bag. `penTile` is the pen's key. Appends `lifted`. */
export function applyLiftPen(state: FarmState, player: Player, penTile: number, intent: UseItemIntent, events: GameEvent[]): void {
  const pen = state.pens[String(penTile)]
  if (pen === undefined) return
  payLifted(state, player, liftedItem(pen), intent, events)
  if (pen.species === null) {
    delete state.pens[String(penTile)]
    return
  }
  pen.animals.pop()
  if (pen.animals.length === 0) pen.species = null
}

/** Rule 3.3, `useItem` with a crate; `pen` is null when the target is no pen: `cannotPlace`, `wrongItem`, `penFull`, `noEnergy`. Reads only. */
export function checkMoveIn(player: Player, pen: Pen | null, species: SpeciesId): RejectReason | null {
  if (pen === null) return 'cannotPlace'
  if (pen.species !== null && pen.species !== species) return 'wrongItem'
  if (pen.animals.length >= PEN_ANIMALS) return 'penFull'
  return ENERGY_PLACE > player.energy ? 'noEnergy' : null
}

/** Rule 3.3: the animal moves in at HAPPY_START. Appends `placed` with the crate. */
export function applyMoveIn(state: FarmState, player: Player, pen: Pen, species: SpeciesId, intent: UseItemIntent, events: GameEvent[]): void {
  payPlaced(state, player, `${species}Crate`, [], intent, events)
  pen.species = species
  pen.animals.push({ happiness: HAPPY_START, tended: false, product: null })
}

/** Rules 4.1a, 4.1b and 4.1d: the servings of one item of `stack` in this pen; 0 when the pen does not take it. */
function servingsEach(pen: Pen, stack: ItemStack): number {
  if (pen.species === null) return 0
  if (stack.item === 'feedMix') return 1
  const liked = SPECIES[pen.species].eats.some((crop) => crop === stack.item)
  return liked && rarityOf(stack) === 'common' ? FEED_PER_CROP : 0
}

/** Rules 4.1b to 4.1d: how many items of `stack` one press puts in the trough; 0 when none fits or the pen does not take it. The hint uses it too. Pure. */
export function feedCount(pen: Pen, stack: ItemStack): number {
  const each = servingsEach(pen, stack)
  return each === 0 ? 0 : Math.min(stack.count, Math.floor((TROUGH_MAX - pen.trough) / each))
}

/** Rule 4.1, `useItem` with feed mix or any produce on a pen: `wrongItem`, `troughFull`, `noEnergy`. Reads only. */
export function checkFeed(player: Player, pen: Pen, stack: ItemStack): RejectReason | null {
  if (servingsEach(pen, stack) === 0) return 'wrongItem'
  if (feedCount(pen, stack) === 0) return 'troughFull'
  return ENERGY_FEED > player.energy ? 'noEnergy' : null
}

/** Rule 4.1: `feedCount` items of the selected slot become servings. Appends `fed`. */
export function applyFeed(state: FarmState, player: Player, pen: Pen, { playerId, tx, ty }: UseItemIntent, events: GameEvent[]): void {
  const stack = player.inventory[player.selectedSlot] ?? null
  if (stack === null) return
  const { item } = stack
  const count = feedCount(pen, stack)
  const servings = count * servingsEach(pen, stack)
  removeFromSlot(player.inventory, player.selectedSlot, count)
  pen.trough += servings
  player.energy -= ENERGY_FEED
  events.push({ type: 'fed', t: state.time, playerId, tx, ty, item, count, servings })
}

/** Rule 4.2 `tend` row, whole: `unknownPlayer`, `asleep`, `outOfReach`, `nothingToTend`, `noEnergy`. Reads only. */
export function checkTend(state: FarmState, intent: TendIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, intent.tx, intent.ty)) return 'outOfReach'
  const pen = penAt(state, tileIndex(intent.tx, intent.ty))?.pen
  if (pen === undefined || pen.animals.every((animal) => animal.tended)) return 'nothingToTend'
  return ENERGY_TEND > player.energy ? 'noEnergy' : null
}

/** Rule 4.2: the first untended animal. Appends `tended`. */
export function applyTend(state: FarmState, { playerId, tx, ty }: TendIntent, events: GameEvent[]): void {
  const player = getPlayer(state, playerId)
  const pen = penAt(state, tileIndex(tx, ty))?.pen
  const animal = pen?.animals.find((a) => !a.tended)
  if (player === null || pen === undefined || pen.species === null || animal === undefined) return
  animal.tended = true
  player.energy -= ENERGY_TEND
  events.push({ type: 'tended', t: state.time, playerId, tx, ty, species: pen.species, happiness: animal.happiness })
  countTend(state, player, events)
}

/** Rule 4.3, `harvest` on a pen after `outOfReach`: `nothingToHarvest`, `noEnergy`, `inventoryFull` (none fits). Reads only. */
export function checkCollect(player: Player, pen: Pen): RejectReason | null {
  const { species, animals } = pen
  const waiting = animals.flatMap(({ product }) => product ?? [])
  if (species === null || waiting.length === 0) return 'nothingToHarvest'
  if (ENERGY_HARVEST > player.energy) return 'noEnergy'
  return waiting.some((rarity) => canAdd(player.inventory, SPECIES[species].product, RARITY_YIELD[rarity], rarity)) ? null : 'inventoryFull'
}

/** Rule 4.3: every waiting product that fits, in order. Never draws `state.rng`. Appends one `collected` per product. */
export function applyCollect(state: FarmState, player: Player, pen: Pen, { playerId, tx, ty }: HarvestIntent, events: GameEvent[]): void {
  if (pen.species === null) return
  const item = SPECIES[pen.species].product
  let taken = 0
  for (const animal of pen.animals) {
    const rarity = animal.product
    if (rarity === null) continue
    const count = RARITY_YIELD[rarity]
    if (!addItems(player.inventory, item, count, rarity)) continue
    animal.product = null
    taken += count
    events.push(withRarity({ type: 'collected' as const, t: state.time, playerId, tx, ty, item, count }, rarity))
  }
  player.energy -= ENERGY_HARVEST
  countCollected(state, player, taken, 'pen', events)
}

/** Rules 4.4 and 4.5, the night in every pen, ascending tile: eat, happiness, products, untended. `endDay` calls it before the date advances.
 * Returns the number of animals that did not eat. Never draws `state.rng`. MUTATES `state.pens`. */
export function endPensDay(state: FarmState): number {
  const dayIndex = dayIndexOf(state, state.settings)
  const luck = settingsLuck(state.settings)
  let unfed = 0
  // Integer keys iterate in ascending order.
  for (const [penTile, pen] of Object.entries(state.pens)) {
    if (pen.species === null) continue
    const { servings } = SPECIES[pen.species]
    pen.animals.forEach((animal, i) => {
      const ate = pen.trough >= servings
      if (ate) pen.trough -= servings
      else unfed += 1
      const change = !ate ? HAPPY_HUNGRY : animal.tended ? HAPPY_TENDED : HAPPY_LEFT_ALONE
      animal.happiness = Math.min(HAPPY_MAX, Math.max(0, animal.happiness + change))
      animal.tended = false
      if (!ate || animal.product !== null || animal.happiness < HAPPY_PRODUCES) return
      const mood = HAPPY_LUCK.filter(({ from }) => animal.happiness >= from).at(-1)?.luck ?? 0
      animal.product = rollRarity(state.seed, dayIndex, Number(penTile) + i, luck * mood, rareExtra(state, 'stock'))
    })
  }
  return unfed
}
