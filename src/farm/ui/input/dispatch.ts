// Turns a router command into what the shell does (specs/farm/ui.md rules 7.5 to 7.7). Pure.
import type { FarmState, TileXY } from '../../engine/index.ts'
import { chooseTarget, interactResult, type InteractResult } from '../target.ts'
import { cycleSlot } from './mouse.ts'
import type { InputCommand } from './router.ts'

/** `ui`: open the inventory, or `back` (pause) in the nav reducer. */
export type CommandOutcome = InteractResult | { kind: 'ui'; command: 'inventory' | 'pause' }

/**
 * `move` sends `move`; `use` sends `useItem` at the target (`chooseTarget` with `hovered`); `interact` runs
 * `interactResult` at the target; `slot` sends `selectSlot`; `cycle` sends `selectSlot(cycleSlot(selected, dir))`.
 * Gives `none` when the player is absent.
 */
export function resolveCommand(
  state: FarmState,
  playerId: string,
  command: InputCommand,
  hovered: TileXY | null,
): CommandOutcome {
  switch (command.kind) {
    case 'inventory':
    case 'pause':
      return { kind: 'ui', command: command.kind }
    case 'move':
      return { kind: 'send', action: { type: 'move', dx: command.dx, dy: command.dy } }
    case 'slot':
      return { kind: 'send', action: { type: 'selectSlot', slot: command.slot } }
    default:
      break
  }
  const player = Object.prototype.hasOwnProperty.call(state.players, playerId) ? state.players[playerId] : undefined
  if (player === undefined) return { kind: 'none' }
  if (command.kind === 'cycle') {
    return { kind: 'send', action: { type: 'selectSlot', slot: cycleSlot(player.selectedSlot, command.dir) } }
  }
  const target = chooseTarget(state, playerId, hovered)
  if (command.kind === 'interact') return interactResult(state, playerId, target)
  if (target === null) return { kind: 'none' }
  return { kind: 'send', action: { type: 'useItem', tx: target.x, ty: target.y } }
}
