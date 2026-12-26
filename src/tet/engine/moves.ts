// Movement primitives on the active piece (specs/tet/engine.md rules 8.4, 8.5, 8.7, 8.13).
// They run inside the tick loop, so they allocate only when they emit an event.
import { collides, isGrounded } from './board.ts'
import { LOCK_RESET_CAP } from './constants.ts'
import type { ActivePiece, Cell, GameEvent, GameState, LastAction, TopOutReason } from './types.ts'

/** Rule 8.7: lock bookkeeping after a successful shift or rotation. */
export function noteAction(p: ActivePiece, groundedBefore: boolean, action: LastAction, kick: number): void {
  if (groundedBefore && p.lockResets < LOCK_RESET_CAP) {
    p.lockTimer = 0
    p.lockResets += 1
  }
  p.lastAction = action
  p.lastKick = kick
}

/** A downward move of `rows` >= 1 (rules 8.4 and 8.7). */
export function moveDown(p: ActivePiece, rows: number): void {
  p.y -= rows
  p.lastAction = 'fall'
  p.lastKick = -1
  if (p.y < p.lowestY) {
    p.lowestY = p.y
    p.lockResets = 0
    p.lockTimer = 0
  }
}

/** Shifts the active piece by `dx` (-1 or 1) one cell. Returns true if it moved. */
export function shiftOne(state: GameState, dx: number, out: GameEvent[], t: number): boolean {
  const p = state.active
  if (p === null || collides(state.board, p.kind, p.rotation, p.x + dx, p.y)) return false
  const groundedBefore = isGrounded(state.board, p)
  p.x += dx
  noteAction(p, groundedBefore, 'shift', -1)
  out.push({ type: 'shift', t, dx })
  return true
}

/** Shifts until blocked; counts as one action (rule 8.5). Returns true if it moved. */
export function shiftToWall(state: GameState, dx: number, out: GameEvent[], t: number): boolean {
  const p = state.active
  if (p === null) return false
  let n = 0
  while (!collides(state.board, p.kind, p.rotation, p.x + dx * (n + 1), p.y)) n++
  if (n === 0) return false
  const groundedBefore = isGrounded(state.board, p)
  p.x += dx * n
  noteAction(p, groundedBefore, 'shift', -1)
  out.push({ type: 'shift', t, dx: dx * n })
  return true
}

function byYThenX(a: Cell, b: Cell): number {
  return a.y - b.y || a.x - b.x
}

/** Rule 8.13. `cells` is sorted here. */
export function topOut(state: GameState, reason: TopOutReason, cells: Cell[], out: GameEvent[], t: number): void {
  state.toppedOut = true
  state.topOutReason = reason
  state.active = null
  cells.sort(byYThenX)
  out.push({ type: 'topOut', t, reason, topOutCells: cells })
}
