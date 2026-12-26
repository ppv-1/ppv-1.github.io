// Orchard trees (specs/farm/stock.md rule 6). Owner: SK2. The shared files call every `check` and `apply` here only while ORCHARD_ON.
// Placing and lifting go through place-fixture.ts. Picked fruit is counted with `countCollected` of orders.ts.
// Do not import actions.ts, movement.ts or day-end.ts. check<X>/apply<X> contract: see the header of economy.ts.
import { ENERGY_HARVEST, RARITY_YIELD, TREE_FRUIT_DAYS, TREE_GROWTH_DAYS, TREES } from './constants.ts'
import { addItems, canAdd } from './inventory.ts'
import { tileIndex } from './map.ts'
import { countCollected } from './orders.ts'
import { checkLift, checkPlace, payLifted, payPlaced } from './place-fixture.ts'
import { rarityOf, rollRarity, settingsLuck, withRarity } from './rarity.ts'
import { rareExtra } from './skills.ts'
import type { CropStage, FarmState, GameEvent, HarvestIntent, OrchardTree, Player, RejectReason, TreeId, UseItemIntent } from './types.ts'
import { dayIndexOf } from './weather.ts'

const RIPE_STAGE = 3
const RIPE_DAYS = TREE_GROWTH_DAYS + TREE_FRUIT_DAYS

/** Rule 6.9: 0 sapling, 1 young, 2 grown, 3 ripe. Pure. */
export function treeStage({ days }: OrchardTree): CropStage {
  if (days >= RIPE_DAYS) return RIPE_STAGE
  if (days >= TREE_GROWTH_DAYS) return 2
  return 2 * days > TREE_GROWTH_DAYS ? 1 : 0
}

/** `useItem` with a sapling: `checkPlace` on the target. Reads only. */
export function checkPlaceTree(state: FarmState, player: Player, kind: TreeId, tx: number, ty: number): RejectReason | null {
  return checkPlace(state, player, `${kind}Sapling`, [{ x: tx, y: ty }])
}

/** Rule 6.2: a tree at day 0. Appends `placed`. MUTATES `state`. */
export function applyPlaceTree(state: FarmState, player: Player, kind: TreeId, intent: UseItemIntent, events: GameEvent[]): void {
  payPlaced(state, player, `${kind}Sapling`, [{ x: intent.tx, y: intent.ty }], intent, events)
  state.trees[String(tileIndex(intent.tx, intent.ty))] = { kind, days: 0 }
}

/** Rule 6.7, the hoe on a tree: `occupied` (ripe), then `checkLift` for its sapling. Reads only. */
export function checkLiftTree(player: Player, tree: OrchardTree): RejectReason | null {
  return treeStage(tree) === RIPE_STAGE ? 'occupied' : checkLift(player, `${tree.kind}Sapling`)
}

/** Rule 6.7: the sapling goes back to the bag and the growth is lost. Appends `lifted`. MUTATES `state`. */
export function applyLiftTree(state: FarmState, player: Player, intent: UseItemIntent, events: GameEvent[]): void {
  const key = String(tileIndex(intent.tx, intent.ty))
  const tree = state.trees[key]
  if (tree === undefined) return
  delete state.trees[key]
  payLifted(state, player, `${tree.kind}Sapling`, intent, events)
}

/** Rule 6.5, `harvest` on a tree after `outOfReach`: `nothingToHarvest`, `noEnergy`, `inventoryFull`. Reads only. */
export function checkPick(player: Player, tree: OrchardTree): RejectReason | null {
  if (treeStage(tree) !== RIPE_STAGE) return 'nothingToHarvest'
  if (ENERGY_HARVEST > player.energy) return 'noEnergy'
  const rarity = rarityOf(tree)
  return canAdd(player.inventory, tree.kind, RARITY_YIELD[rarity], rarity) ? null : 'inventoryFull'
}

/** Rule 6.5: the fruit goes in the bag and the tree back to TREE_GROWTH_DAYS. Never draws `state.rng`. Appends `collected`. MUTATES `state` and `tree`. */
export function applyPick(state: FarmState, player: Player, tree: OrchardTree, { playerId, tx, ty }: HarvestIntent, events: GameEvent[]): void {
  const rarity = rarityOf(tree)
  const count = RARITY_YIELD[rarity]
  addItems(player.inventory, tree.kind, count, rarity)
  player.energy -= ENERGY_HARVEST
  tree.days = TREE_GROWTH_DAYS
  delete tree.rarity
  events.push(withRarity({ type: 'collected', t: state.time, playerId, tx, ty, item: tree.kind, count }, rarity))
  countCollected(state, player, count, 'tree', events)
}

/** Rules 6.3 and 6.4: one night for every tree, ascending tile. `endDay` calls it before the date advances. Never draws `state.rng`. MUTATES `state.trees`. */
export function growTrees(state: FarmState): void {
  // Integer keys are always listed in ascending order.
  for (const [key, tree] of Object.entries(state.trees)) {
    const fruits = tree.days < RIPE_DAYS && TREES[tree.kind].seasons.includes(state.season)
    if (tree.days >= TREE_GROWTH_DAYS && !fruits) continue
    tree.days += 1
    if (tree.days < RIPE_DAYS) continue
    const rarity = rollRarity(state.seed, dayIndexOf(state, state.settings), Number(key), settingsLuck(state.settings), rareExtra(state, 'stock'))
    if (rarity !== 'common') tree.rarity = rarity
  }
}
