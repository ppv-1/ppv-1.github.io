// Rotation with kicks (specs/tet/engine.md rules 5, 6, 8.6, 8.7).
import { collides, isGrounded } from './board.ts'
import { getKicks } from './kicks.ts'
import { noteAction } from './moves.ts'
import type { GameEvent, GameState, Rotation } from './types.ts'

/** Quarter turns: 1 = clockwise, 3 = counter-clockwise, 2 = 180. */
export type Turn = 1 | 2 | 3

/** Tries every kick test in order; the first that fits wins. A failed rotation changes nothing. */
export function tryRotate(state: GameState, turn: Turn, out: GameEvent[], t: number): boolean {
  const p = state.active
  if (p === null) return false
  const to = ((p.rotation + turn) % 4) as Rotation
  const kicks = getKicks(p.kind, p.rotation, to)
  for (let k = 0; k < kicks.length; k++) {
    const nx = p.x + kicks[k].x
    const ny = p.y + kicks[k].y
    if (collides(state.board, p.kind, to, nx, ny)) continue
    const groundedBefore = isGrounded(state.board, p)
    p.x = nx
    p.y = ny
    p.rotation = to
    const half = turn === 2
    noteAction(p, groundedBefore, half ? 'rotate180' : 'rotate', k)
    out.push({ type: 'rotate', t, rotation: to, kick: k, half })
    return true
  }
  return false
}
