// The HUD context hint line (specs/farm/ui.md rule 9, clearing.md rule 10.1). Reads the state only. `context` and `messages` are passed in.
import { ITEM_NAMES, OBJECTS, STORM_GROWTH_DAYS, chestAt, cropDef, hasChannel, isRipe, isShopOpen, plotAt, selectedItem, tileIndex } from '../../engine/index.ts'
import type { CropState, FarmState, ItemId, RejectReason, TileXY } from '../../engine/index.ts'
import { rejectText } from '../messages.ts'
import { objectTarget, useReason } from '../target.ts'
import type { ContextAction, ObjectTarget } from '../target.ts'
import { weatherOf } from './weather-text.ts'

const USE_KEY = 'Space'
const INTERACT_KEY = 'E'

/** The verb a valid `useItem` of `item` performs on the target, for "Space: Till". */
function useVerb(state: FarmState, item: ItemId, target: TileXY): string {
  if (item === 'hoe') {
    if (chestAt(state, tileIndex(target.x, target.y)) !== null) return 'Lift chest'
    if (hasChannel(state, tileIndex(target.x, target.y))) return 'Lift channel'
    return plotAt(state, target.x, target.y) === null ? 'Till' : 'Clear'
  }
  if (item === 'channel') return 'Lay channel'
  if (item === 'chest') return 'Place chest'
  if (item === 'wateringCan') return 'Water'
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
  if (reason === 'cannotPlace' && item?.item === 'chest') return rejectText(reason, 'chest')
  return reason === null ? '' : messages[reason]
}
