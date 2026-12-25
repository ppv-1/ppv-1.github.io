// The HUD context hint lines (specs/farm/ui.md rule 9, clearing.md rule 10.1, stock.md rule 15.3, pantry.md rule 7.1). Reads the state only. `context` and `messages` are passed in.
import {
  COMPOST_ON,
  ITEM_NAMES,
  OBJECTS,
  SPECIES,
  STORM_GROWTH_DAYS,
  TREES,
  TREE_FRUIT_DAYS,
  TREE_GROWTH_DAYS,
  chestAt,
  compostOf,
  cropDef,
  feedCount,
  fixtureAt,
  hasChannel,
  isDecorId,
  isMachineId,
  isRipe,
  isShopOpen,
  plotAt,
  selectedItem,
  speciesOfCrate,
  tileIndex,
  treeStage,
  validateIntent,
} from '../../engine/index.ts'
import type { CropState, FarmState, Fixture, ItemId, ItemStack, OrchardTree, Pen, RejectReason, TileXY } from '../../engine/index.ts'
import { rejectText } from '../messages.ts'
import { liftWords } from '../panels/lift-prompt.ts'
import { objectTarget, useReason } from '../target.ts'
import type { ContextAction, ObjectTarget } from '../target.ts'
import { machineCard } from './machine-card.ts'
import { weatherOf } from './weather-text.ts'

const USE_KEY = 'Space'
const INTERACT_KEY = 'E'
/** Pantry.md rule 3.5: from the cast to the bite. */
export const LINE_OUT_TEXT = 'Wait for a tug. Walk away to pull in the line.'

/** "Crate the Quibbin (happiness is lost)". */
function liftText(fixture: Fixture): string {
  const { act, loses } = liftWords(fixture)
  return loses === null ? act : `${act} (${loses})`
}

/** The verb a valid `useItem` of `item` performs on the target, for "Space: Till". */
function useVerb(state: FarmState, item: ItemId, target: TileXY): string {
  if (item === 'hoe') {
    const fixture = fixtureAt(state, tileIndex(target.x, target.y))
    if (fixture !== null) return liftText(fixture)
    if (chestAt(state, tileIndex(target.x, target.y)) !== null) return 'Lift chest'
    if (hasChannel(state, tileIndex(target.x, target.y))) return 'Lift channel'
    return plotAt(state, target.x, target.y) === null ? 'Till' : 'Clear'
  }
  if (item === 'channel') return 'Lay channel'
  if (item === 'chest') return 'Place chest'
  if (item === 'wateringCan') return 'Water'
  if (item === 'withyRod') return 'Cast'
  if (item === 'pen' || isDecorId(item) || isMachineId(item)) return `Place ${ITEM_NAMES[item].toLowerCase()}`
  if (compostOf(item) !== null) return `Add ${ITEM_NAMES[item].toLowerCase()}`
  return `Plant ${ITEM_NAMES[item]}`
}

/** Rule 17.3: the hint for a planted tile that is not ripe. Null when the crop leaves the generic rules alone. */
function plantedHint(state: FarmState, crop: CropState, watered: boolean, reason: RejectReason | null, item: ItemId | null, messages: Readonly<Record<RejectReason, string>>): string {
  const name = cropDef(crop.kind).name
  if (reason === 'noEnergy') return messages.noEnergy
  if (crop.withered) {
    return reason === null && item === 'hoe' ? `${USE_KEY}: Clear withered ${name}` : `Withered ${name}. Clear it with the Hoe.`
  }
  // A storm night grows a crop more than one day, so fewer nights are left.
  const stormDays = weatherOf(state)?.today.kind === 'storm' ? STORM_GROWTH_DAYS - 1 : 0
  const left = Math.max(1, cropDef(crop.kind).growthDays - crop.days - stormDays)
  const eta = `${left} ${left === 1 ? 'day' : 'days'} to ripe`
  if (reason === null && item === 'wateringCan') return `${USE_KEY}: Water ${name}, ${eta}`
  const compost = compostOf(item)
  if (reason === null && compost !== null) return `${USE_KEY}: Add ${ITEM_NAMES[`${compost}Compost`].toLowerCase()} to ${name}, ${eta}`
  return `${name}: ${watered ? 'watered' : 'needs water'}, ${eta}`
}

/** Clearing.md rule 10.1: what a hit does, or the tool the object needs. */
function objectHint({ kind, hp, needs }: ObjectTarget, reason: RejectReason | null, messages: Readonly<Record<RejectReason, string>>): string {
  const { name } = OBJECTS[kind]
  if (needs !== null) return `${name}: needs the ${ITEM_NAMES[needs.tool]}${needs.level === null ? '' : ` at level ${needs.level}`}`
  if (reason !== null) return messages[reason]
  return kind === 'weed' ? `${USE_KEY}: Clear weed` : `${USE_KEY}: Hit ${name.toLowerCase()} (${hp} left)`
}

function contextText(state: FarmState, context: ContextAction, target: TileXY | null, messages: Readonly<Record<RejectReason, string>>): string {
  switch (context) {
    case 'harvest': {
      const crop = target === null ? null : plotAt(state, target.x, target.y)?.crop
      return crop === null || crop === undefined ? `${INTERACT_KEY}: Harvest` : `${INTERACT_KEY}: Harvest ${cropDef(crop.kind).name}`
    }
    case 'sleep':
      return `${INTERACT_KEY}: Sleep`
    case 'shop':
      // A closed counter still opens the panel, but the hours are what the player needs to know first.
      return isShopOpen(state) ? `${INTERACT_KEY}: Open shop` : messages.shopClosed
    case 'ship':
      return `${INTERACT_KEY}: Ship produce`
    case 'orders':
      return `${INTERACT_KEY}: Read the board`
    case 'chest':
      return `${INTERACT_KEY}: Open chest`
    // `hintLines` words these two: they need the pen or tree.
    case 'collect':
    case 'tend':
    case 'none':
      return ''
  }
}

/**
 * One line for the target, in priority order: absent player gives ""; asleep gives "E: Get up"; a ripe crop on the
 * target gives "E: Harvest <Crop>"; a planted crop gives its state or, when the tool fits, "Space: Water <Crop>" (rule 17.3); a valid use gives "Space: Till" / "Clear" / "Water" / "Plant <Seed name>";
 * an object gives its hit or the tool it needs (clearing.md rule 10.1); another context action gives its "E: ..." text (closed shop: the `shopClosed` message); otherwise the reject
 * message of the use action, or "" with no target.
 */
export function hintFor(
  state: FarmState,
  me: string,
  target: TileXY | null,
  context: ContextAction,
  messages: Readonly<Record<RejectReason, string>>,
): string {
  const player = state.players[me]
  if (player === undefined) return ''
  if (player.asleep) return `${INTERACT_KEY}: Get up`
  if (player.line !== null) return LINE_OUT_TEXT
  const plot = target === null ? undefined : plotAt(state, target.x, target.y)
  const crop = plot?.crop
  if (crop !== null && crop !== undefined && isRipe(crop)) return contextText(state, 'harvest', target, messages)
  const reason = target === null ? null : useReason(state, me, target)
  const item = selectedItem(state, me)
  if (crop !== null && crop !== undefined && plot !== null && plot !== undefined) return plantedHint(state, crop, plot.watered, reason, item?.item ?? null, messages)
  const object = objectTarget(state, me, target)
  if (object !== null) return objectHint(object, reason, messages)
  if (target !== null && reason === null && item !== null) return `${USE_KEY}: ${useVerb(state, item.item, target)}`
  if (context !== 'none') return contextText(state, context, target, messages)
  // On a fence, gate or slab the refusal would speak of the soil under it.
  const fixture = target === null ? null : fixtureAt(state, tileIndex(target.x, target.y))
  if (fixture?.kind === 'decor' && item?.item !== 'hoe') return `${ITEM_NAMES[fixture.decor]}. Lift it with the ${ITEM_NAMES.hoe}.`
  if (reason === 'cannotPlace' || reason === 'notUsable') return rejectText(reason, item?.item)
  return reason === null ? '' : messages[reason]
}

export interface HintLines {
  /** "E: Tend the Quibbin (2 of 3)", or plain text; "" for none. */ hint: string
  /** The other key when both work now: "Space: Add 8 feed mix"; "" for none. */ second: string
  /** A line without a key under them: "Rich compost"; "" for none. */ note: string
}

/** "2 of 3": the first untended animal, which is the one the next `tend` takes. */
function tendText({ species, animals }: Pen): string {
  const place = animals.findIndex((animal) => !animal.tended) + 1
  return `Tend the ${species === null ? 'animal' : SPECIES[species].name}${animals.length > 1 ? ` (${place} of ${animals.length})` : ''}`
}

/** What Space does on a pen or tree, for an item the engine takes there. */
function fixtureUseText(fixture: Fixture, stack: ItemStack): string {
  const { item } = stack
  const crated = speciesOfCrate(item)
  if (crated !== null) return `Move in the ${SPECIES[crated].name}`
  if (item === 'hoe' || fixture.kind !== 'pen') return liftText(fixture)
  const count = feedCount(fixture.pen, stack)
  return `Add ${count} ${ITEM_NAMES[item].toLowerCase()}${item === 'feedMix' || count === 1 ? '' : 's'}`
}

/** Stock.md rule 15.3d: how far the tree is, because its picture does not say. */
export function treeText({ season, day, settings }: Pick<FarmState, 'season' | 'day' | 'settings'>, tree: OrchardTree): string {
  const { name, seasons } = TREES[tree.kind]
  const nights = (n: number): string => `${n} ${n === 1 ? 'night' : 'nights'}`
  if (treeStage(tree) === 3) return `${name}: ripe`
  if (tree.days < TREE_GROWTH_DAYS) return `${name}: grown in ${nights(TREE_GROWTH_DAYS - tree.days)}`
  const left = TREE_GROWTH_DAYS + TREE_FRUIT_DAYS - tree.days
  // The two fruiting seasons follow each other. Too little of the last one left: the tree waits for the first.
  const at = seasons.indexOf(season)
  const inSeason = at < 0 ? 0 : settings.seasonDays - day + 1 + (seasons.length - 1 - at) * settings.seasonDays
  return left <= inSeason ? `${name}: fruit in ${nights(left)}` : `${name}: no fruit until ${seasons[0]}`
}

/** Stock.md rule 15.3b: on a pen or tree every key that works now, E first. A key that would be refused is not shown. */
function fixtureLines(state: FarmState, me: string, target: TileXY, fixture: Fixture, context: ContextAction): HintLines {
  const lines: string[] = []
  const at = { t: state.time, playerId: me, tx: target.x, ty: target.y }
  if (context === 'collect' && validateIntent(state, { type: 'harvest', ...at }) === null) lines.push(`${INTERACT_KEY}: Collect`)
  if (context === 'tend' && fixture.kind === 'pen' && validateIntent(state, { type: 'tend', ...at }) === null) lines.push(`${INTERACT_KEY}: ${tendText(fixture.pen)}`)
  const stack = selectedItem(state, me)
  if (stack !== null && useReason(state, me, target) === null) lines.push(`${USE_KEY}: ${fixtureUseText(fixture, stack)}`)
  const how = fixture.kind === 'tree' ? treeText(state, fixture.tree) : ''
  const [hint = how, second = ''] = lines
  return { hint, second, note: lines.length > 0 ? how : '' }
}

/** Everything the action line shows for the target. */
export function hintLines(state: FarmState, me: string, target: TileXY | null, context: ContextAction, messages: Readonly<Record<RejectReason, string>>): HintLines {
  // With a line out the player looks at the float, not at what is under the pointer.
  const awake = state.players[me]?.asleep === false && state.players[me].line === null
  const fixture = target === null || !awake ? null : fixtureAt(state, tileIndex(target.x, target.y))
  // The machine card has the words; they are here for the live region.
  if (fixture?.kind === 'machine') return { hint: machineCard(state, me, target, false, messages)?.live ?? '', second: '', note: '' }
  if (target !== null && fixture !== null && fixture.kind !== 'decor') return fixtureLines(state, me, target, fixture, context)
  const compost = COMPOST_ON && target !== null && awake ? plotAt(state, target.x, target.y)?.compost : undefined
  return { hint: hintFor(state, me, target, context, messages), second: '', note: compost === undefined ? '' : ITEM_NAMES[`${compost}Compost`] }
}
