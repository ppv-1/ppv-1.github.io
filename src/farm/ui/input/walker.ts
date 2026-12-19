// Turns the router's move commands into `move` actions on the grid (specs/farm/ui.md rules 7.3a and 7.3b). Pure: the
// caller passes the time and the local player. The engine decides between turning and walking (game.md rule 6.6).
import { isStepping } from '../../engine/index.ts'
import type { Axis, Player } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'

/** A key held this long after a turn starts the walk; shorter is a tap that only turns. */
export const TURN_HOLD_MS = 100

type Direction = { dx: Axis; dy: Axis; run: boolean }

export interface Walker {
  /** A `move` command of the router: one direction, or (0,0) when no movement key is held. */
  command(dx: Axis, dy: Axis, run: boolean, nowMs: number): void
  /** Once per frame, with the local player as drawn. */
  frame(nowMs: number, player: Player | undefined): void
  /** Forgets the held direction without sending anything (the player fell asleep). */
  reset(): void
}

export function createWalker(send: (action: LocalAction) => void): Walker {
  let held: Direction | null = null
  let sentAt = 0

  return {
    command(dx, dy, run, nowMs): void {
      held = dx === 0 && dy === 0 ? null : { dx, dy, run }
      sentAt = nowMs
      send({ type: 'move', dx, dy, run })
    },
    frame(nowMs, player): void {
      // Only ever repeats a direction whose key is down, so a stop always follows it.
      if (held === null || player === undefined || player.asleep || nowMs - sentAt < TURN_HOLD_MS) return
      if (isStepping(player) || player.moveX !== 0 || player.moveY !== 0) return
      sentAt = nowMs
      send({ type: 'move', ...held })
    },
    reset(): void {
      held = null
    },
  }
}
