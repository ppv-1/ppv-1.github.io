// DAS, ARR and soft drop (specs/tet/engine.md rules 8.2, 8.3, 9). Runs every tick: no allocation
// except the events that successful shifts emit.
import { dropDistance, isGrounded } from './board.ts'
import { GRAVITY_MS } from './constants.ts'
import { moveDown, shiftOne, shiftToWall } from './moves.ts'
import type { GameEvent, GameState } from './types.ts'

/** Rule 9.2: press of a direction: restart DAS and tap once. */
export function directionPress(state: GameState, dir: -1 | 1, out: GameEvent[], t: number): void {
  const input = state.input
  input.dir = dir
  input.dasTimer = 0
  input.arrTimer = 0
  shiftOne(state, dir, out, t)
}

/** Rule 9.3: release of a direction (its `held` flag is already cleared). */
export function directionRelease(state: GameState, dir: -1 | 1): void {
  const input = state.input
  if (input.dir !== dir) return
  const otherHeld = dir === -1 ? input.held.moveRight : input.held.moveLeft
  input.dir = otherHeld ? (dir === -1 ? 1 : -1) : 0
  input.dasTimer = 0
  input.arrTimer = 0
}

/** Timer step (1): auto-repeat (rule 9.4). */
export function autoRepeatStep(state: GameState, out: GameEvent[], t: number): void {
  const input = state.input
  if (input.dir === 0) return
  const { das, arr } = state.config.handling
  if (input.dasTimer < das) {
    input.dasTimer += 1
    if (input.dasTimer === das) {
      if (arr === 0) shiftToWall(state, input.dir, out, t)
      else shiftOne(state, input.dir, out, t)
      input.arrTimer = 0
    }
  } else if (arr === 0) {
    shiftToWall(state, input.dir, out, t)
  } else {
    input.arrTimer += 1
    if (input.arrTimer >= arr) {
      shiftOne(state, input.dir, out, t)
      input.arrTimer = 0
    }
  }
}

export function softDropInterval(sdf: number): number {
  return Math.max(1, Math.floor(GRAVITY_MS / sdf))
}

/** Rule 8.3: soft drop press. */
export function softDropPress(state: GameState): void {
  const p = state.active
  if (p === null) return
  p.softDropUsed = true
  const sdf = state.config.handling.sdf
  if (sdf === 'instant') {
    const d = dropDistance(state.board, p)
    if (d > 0) moveDown(p, d)
  } else if (!isGrounded(state.board, p)) {
    moveDown(p, 1)
    p.fallTimer = 0
  }
}

/** Timer step (3): soft drop or gravity (rules 8.2, 8.3). Soft drop never locks by itself. */
export function dropStep(state: GameState): void {
  const p = state.active
  if (p === null) return
  let interval = GRAVITY_MS
  if (state.input.held.softDrop) {
    const sdf = state.config.handling.sdf
    if (sdf === 'instant') {
      const d = dropDistance(state.board, p)
      if (d > 0) moveDown(p, d)
      return
    }
    interval = softDropInterval(sdf)
  }
  if (isGrounded(state.board, p)) {
    p.fallTimer = 0
    return
  }
  p.fallTimer += 1
  if (p.fallTimer >= interval) {
    moveDown(p, 1)
    p.fallTimer = 0
  }
}
