// Turns a router command into what the shell does (specs/farm/ui.md rules 7.5 to 7.7). Pure.
import { claimedTile, targetTile } from '../../engine/index.ts'
import type { FarmState, TileXY } from '../../engine/index.ts'
import { chooseTarget, interactResult, useResult, type InteractResult } from '../target.ts'
import { cycleSlot } from './mouse.ts'
import type { InputCommand } from './router.ts'

/** `ui`: open the inventory, the map panel or the book, or `back` (pause) in the nav reducer. */
export type CommandOutcome = InteractResult | { kind: 'ui'; command: 'inventory' | 'map' | 'ledger' | 'pause' }

/**
 * `move` is not handled here: the walker turns it into actions. `use` runs `useResult` at the target (`chooseTarget` with `hovered`); `interact` runs
 * `interactResult` at the target; `slot` sends `selectSlot`; `cycle` sends `selectSlot(cycleSlot(selected, dir))`.
 * Gives `none` when the player is absent.
 */
export function resolveCommand(
  state: FarmState,
  playerId: string,
  command: Exclude<InputCommand, { kind: 'move' }>,
  hovered: TileXY | null,
): CommandOutcome {
  switch (command.kind) {
    case 'inventory':
    case 'map':
    case 'ledger':
    case 'pause':
      return { kind: 'ui', command: command.kind }
    case 'slot':
      return { kind: 'send', action: { type: 'selectSlot', slot: command.slot } }
    default:
      break
  }
  const player = Object.prototype.hasOwnProperty.call(state.players, playerId) ? state.players[playerId] : undefined
  if (player === undefined) return { kind: 'none' }
  if (command.kind === 'ping') {
    // Rule 9.6: look marks the hovered tile (any tile of the map) or else the faced one; cheer shows above the sender.
    const at = command.ping === 'cheer' ? claimedTile(player) : (hovered ?? targetTile(state, playerId))
    return at === null ? { kind: 'none' } : { kind: 'send', action: { type: 'ping', kind: command.ping, tx: at.x, ty: at.y } }
  }
  if (command.kind === 'cycle') {
    return { kind: 'send', action: { type: 'selectSlot', slot: cycleSlot(player.selectedSlot, command.dir) } }
  }
  const target = chooseTarget(state, playerId, hovered)
  if (command.kind === 'interact') return interactResult(state, playerId, target)
  if (target === null) return { kind: 'none' }
  return useResult(state, playerId, target)
}
