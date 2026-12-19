// The HUD context hint line (specs/farm/ui.md rule 9). Pure. `context` and `messages` are passed in so `hud/`
// imports only the `ContextAction` type of `target.ts` and not `messages.ts` (rule 13.2).
import { ITEM_NAMES, canUseItem, cropDef, isRipe, isShopOpen, plotAt, selectedItem } from '../../engine/index.ts'
import type { FarmState, ItemId, RejectReason, TileXY } from '../../engine/index.ts'
import type { ContextAction } from '../target.ts'

const USE_KEY = 'Space'
const INTERACT_KEY = 'E'

/** The verb a valid `useItem` of `item` performs on the target, for "Space: Till". */
function useVerb(state: FarmState, item: ItemId, target: TileXY): string {
  if (item === 'hoe') return plotAt(state, target.x, target.y) === null ? 'Till' : 'Clear'
  if (item === 'wateringCan') return 'Water'
  return `Plant ${ITEM_NAMES[item]}`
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
    case 'none':
      return ''
  }
}

/**
 * One line for the target, in priority order: absent player gives ""; asleep gives "E: Get up"; a ripe crop on the
 * target gives "E: Harvest <Crop>"; a valid use gives "Space: Till" / "Clear" / "Water" / "Plant <Seed name>";
 * another context action gives its "E: ..." text (closed shop: the `shopClosed` message); otherwise the reject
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
  if (target !== null) {
    const crop = plotAt(state, target.x, target.y)?.crop
    if (crop !== null && crop !== undefined && isRipe(crop) && !crop.withered) return contextText(state, 'harvest', target, messages)
  }
  const reason = target === null ? null : canUseItem(state, me, target.x, target.y)
  const item = selectedItem(state, me)
  if (target !== null && reason === null && item !== null) return `${USE_KEY}: ${useVerb(state, item.item, target)}`
  if (context !== 'none') return contextText(state, context, target, messages)
  return reason === null ? '' : messages[reason]
}
