// T-spin, 3-corner rule (specs/tet/engine.md rule 13).
import { isBlocked } from './board.ts'
import type { ActivePiece, Board } from './types.ts'

export type SpinClass = 'none' | 'mini' | 'full'

const KICK_UPGRADE_INDEX = 4

// Front corners per rotation as [dx1, dy1, dx2, dy2] (rule 13.3).
const FRONT: readonly (readonly [number, number, number, number])[] = [
  [-1, 1, 1, 1],
  [1, 1, 1, -1],
  [-1, -1, 1, -1],
  [-1, 1, -1, -1],
]

export function classifyTspin(board: Board, p: ActivePiece): SpinClass {
  if (p.kind !== 'T') return 'none'
  if (p.lastAction !== 'rotate' && p.lastAction !== 'rotate180') return 'none'
  const { x, y } = p
  let corners = 0
  if (isBlocked(board, x - 1, y + 1)) corners++
  if (isBlocked(board, x + 1, y + 1)) corners++
  if (isBlocked(board, x - 1, y - 1)) corners++
  if (isBlocked(board, x + 1, y - 1)) corners++
  if (corners < 3) return 'none'
  const f = FRONT[p.rotation]
  if (isBlocked(board, x + f[0], y + f[1]) && isBlocked(board, x + f[2], y + f[3])) return 'full'
  if (p.lastAction === 'rotate' && p.lastKick === KICK_UPGRADE_INDEX) return 'full'
  return 'mini'
}
