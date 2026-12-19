// Move intents, facing, collision and the per-tick movement step (specs/farm/game.md rule 6).
// Owner: Group C, task FE7. Depends on: constants, common (getPlayer, checkAwakeActor, sortedKeys), map (tileAt,
// isWalkable). check<X>/apply<X> contract: see the header of economy.ts.
import { checkAwakeActor, getPlayer, sortedKeys } from './common.ts'
import { DIAGONAL_SPEED, PLAYER_HALF_SIZE, PLAYER_SPEED, UNITS_PER_TILE } from './constants.ts'
import { isWalkable, tileAt } from './map.ts'
import type { Axis, Facing, FarmState, GameEvent, MoveIntent, Player, RejectReason } from './types.ts'

/** Rule 15.2 `move` row: `unknownPlayer`, `asleep`. */
export function checkMove(state: FarmState, intent: MoveIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId)
}

/**
 * Rule 6.2 and 6.5: `moveX = dx`, `moveY = dy`; `facing = facingFor(facing, dx, dy)`. Emits nothing (rule 15.4).
 */
export function applyMove(state: FarmState, intent: MoveIntent, events: GameEvent[]): void {
  void events
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  player.moveX = intent.dx
  player.moveY = intent.dy
  player.facing = facingFor(player.facing, intent.dx, intent.dy)
}

/**
 * Rule 6.5: (0,0) keeps `current`; dx == 0 gives 'up' (dy < 0) or 'down'; dy == 0 gives 'left' (dx < 0) or
 * 'right'; diagonal keeps `current` if it matches either component, else the horizontal one. Pure.
 */
export function facingFor(current: Facing, dx: Axis, dy: Axis): Facing {
  if (dx === 0 && dy === 0) return current
  const vertical: Facing = dy < 0 ? 'up' : 'down'
  const horizontal: Facing = dx < 0 ? 'left' : 'right'
  if (dx === 0) return vertical
  if (dy === 0) return horizontal
  return current === vertical || current === horizontal ? current : horizontal
}

/**
 * Rule 6.1: true if the box `[x - H, x + H) x [y - H, y + H)` overlaps any tile that is outside the map or not
 * walkable (tiles `floor((x - H) / U)..floor((x + H - 1) / U)` per axis). Pure.
 */
export function boxCollides(x: number, y: number): boolean {
  const x0 = Math.floor((x - PLAYER_HALF_SIZE) / UNITS_PER_TILE)
  const x1 = Math.floor((x + PLAYER_HALF_SIZE - 1) / UNITS_PER_TILE)
  const y0 = Math.floor((y - PLAYER_HALF_SIZE) / UNITS_PER_TILE)
  const y1 = Math.floor((y + PLAYER_HALF_SIZE - 1) / UNITS_PER_TILE)
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const terrain = tileAt(tx, ty)
      if (terrain === null || !isWalkable(terrain)) return true
    }
  }
  return false
}

/**
 * Rules 6.2 and 6.3 for one player and one tick: step = PLAYER_SPEED if exactly one of moveX, moveY is non-zero,
 * else DIAGONAL_SPEED; move x by the largest d in 0..step toward `moveX * step` with no collision, then y the
 * same way. Does nothing for a zero vector or an asleep player. MUTATES `player.x`, `player.y`.
 */
export function stepPlayer(player: Player): void {
  if (player.asleep || (player.moveX === 0 && player.moveY === 0)) return
  const step = player.moveX !== 0 && player.moveY !== 0 ? DIAGONAL_SPEED : PLAYER_SPEED
  if (player.moveX !== 0) player.x += player.moveX * freeDistance(step, (d) => boxCollides(player.x + player.moveX * d, player.y))
  if (player.moveY !== 0) player.y += player.moveY * freeDistance(step, (d) => boxCollides(player.x, player.y + player.moveY * d))
}

/**
 * Largest d in 0..step with `collidesAt(d)` false, given that d = 0 is free. Moving one way, the box only gains
 * tiles on its leading edge (the tiles it leaves were free at d = 0), so collision is monotone in d and a binary
 * search finds the same d as a linear one in about 6 probes instead of up to `step` against a wall.
 */
function freeDistance(step: number, collidesAt: (d: number) => boolean): number {
  if (!collidesAt(step)) return step
  let free = 0
  let blocked = step
  while (blocked - free > 1) {
    const mid = (free + blocked) >> 1
    if (collidesAt(mid)) blocked = mid
    else free = mid
  }
  return free
}

/**
 * True if some present, awake player holds a non-zero move vector (the only per-tick work besides the clock).
 * `advance` skips idle ticks on it and `movePlayers` steps on it, so the two can never disagree. Allocates nothing.
 */
export function anyoneMoving(state: FarmState): boolean {
  for (const id in state.players) {
    const p = state.players[id]
    if (p !== undefined && !p.asleep && (p.moveX !== 0 || p.moveY !== 0)) return true
  }
  return false
}

/** Rule 1.1.b(1): `stepPlayer` for every present, awake player in ascending id order. MUTATES state. */
export function movePlayers(state: FarmState): void {
  // Idle ticks must allocate nothing (a day is 48000 ticks), so sort the ids only when someone moves.
  if (!anyoneMoving(state)) return
  for (const id of sortedKeys(state.players)) {
    const p = state.players[id]
    if (p !== undefined) stepPlayer(p)
  }
}
