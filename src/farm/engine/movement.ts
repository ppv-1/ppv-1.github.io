// Move intents, facing, blocking and the per-tick grid step (specs/farm/game.md rule 6).
// Owner: Group C, task FE7. Depends on: constants, common (claimedTile, getPlayer, checkAwakeActor, sortedKeys, ...),
// map (tileAt, isWalkable), settings (moveSpeedUnits). check<X>/apply<X> contract: see the header of economy.ts.
import { checkAwakeActor, claimedTile, FACING_OFFSET, getPlayer, isStepping, sortedKeys } from './common.ts'
import { TICK_MS, UNITS_PER_TILE } from './constants.ts'
import { chestAt } from './chest.ts'
import { blocks, fixtureAt } from './fixtures.ts'
import { isWalkable, tileAt, tileIndex } from './map.ts'
import { objectAt } from './objects.ts'
import { moveSpeedUnits } from './settings.ts'
import type { Axis, Facing, FarmState, GameEvent, MoveIntent, Player, RejectReason } from './types.ts'

/** Rule 15.2 `move` row: `unknownPlayer`, `asleep`. */
export function checkMove(state: FarmState, intent: MoveIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId)
}

/** Rules 6.5 to 6.7: stop, turn, start a step, or redirect a walk. Emits nothing (rule 15.4). */
export function applyMove(state: FarmState, intent: MoveIntent, events: GameEvent[]): void {
  void events
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  const stepping = isStepping(player)
  if (!stepping) settleTurn(player)
  if (intent.dx === 0 && intent.dy === 0) {
    // Let go while a step still runs toward another tile: the turn that was asked for is kept for its end.
    if (stepping && !keepsTurn(player)) keepTurn(player)
    else if (!stepping) stop(player)
    return
  }
  player.line = null // pantry.md rule 1.5: a turn too, but not a stop
  player.run = intent.run
  const dir = facingFor(player.facing, intent.dx, intent.dy)
  const standing = !stepping && player.moveX === 0 && player.moveY === 0
  if (standing && player.facing !== dir) {
    player.facing = dir
    return
  }
  player.moveX = FACING_OFFSET[dir].x as Axis
  player.moveY = FACING_OFFSET[dir].y as Axis
  if (!stepping) player.facing = dir
  // Start now, so a stop that applies in the same tick cannot lose the tap.
  if (standing) stepPlayer(state, player)
}

function stop(player: Player): void {
  player.moveX = 0
  player.moveY = 0
}

/**
 * Rule 6.5: a kept turn is stored as a vector with two components, which no walk ever has, so no extra state is
 * needed. Along the facing axis it holds the facing for a side turn and its opposite for a turn around; the other
 * component is the side to turn to (1 for a turn around).
 */
function keepsTurn(player: Player): boolean {
  return player.moveX !== 0 && player.moveY !== 0
}

/** Replaces a one-component vector by the kept turn it asks for, or by nothing if it runs along the facing. */
function keepTurn(player: Player): void {
  const d = FACING_OFFSET[player.facing]
  const { moveX, moveY } = player
  if ((moveX === 0 && moveY === 0) || (moveX === d.x && moveY === d.y)) return stop(player)
  const around = moveX === -d.x && moveY === -d.y
  if (d.x !== 0) {
    player.moveX = (around ? -d.x : d.x) as Axis
    player.moveY = around ? 1 : moveY
  } else {
    player.moveX = around ? 1 : moveX
    player.moveY = (around ? -d.y : d.y) as Axis
  }
}

/** At a centre: turns as a kept turn asks and clears it. Does nothing for any other vector. */
function settleTurn(player: Player): void {
  if (!keepsTurn(player)) return
  const d = FACING_OFFSET[player.facing]
  const along = d.x !== 0 ? player.moveX : player.moveY
  const around = along === -(d.x + d.y)
  if ((d.x !== 0) === around) player.facing = player.moveX < 0 ? 'left' : 'right'
  else player.facing = player.moveY < 0 ? 'up' : 'down'
  stop(player)
}

/**
 * Rule 6.4: the one direction of a non-zero vector. dx == 0 gives 'up' or 'down'; dy == 0 gives 'left' or 'right';
 * two components keep `current` if it matches either, else the horizontal one. (0,0) keeps `current`. Pure.
 */
export function facingFor(current: Facing, dx: Axis, dy: Axis): Facing {
  if (dx === 0 && dy === 0) return current
  const vertical: Facing = dy < 0 ? 'up' : 'down'
  const horizontal: Facing = dx < 0 ? 'left' : 'right'
  if (dx === 0) return vertical
  if (dy === 0) return horizontal
  return current === vertical || current === horizontal ? current : horizontal
}

/** Rule 6.3: true if an awake present player other than `exceptId` claims (tx, ty). Reads only, allocates little. */
export function isClaimed(state: FarmState, tx: number, ty: number, exceptId: string): boolean {
  for (const id in state.players) {
    const p = state.players[id]
    if (p === undefined || p.asleep || p.id === exceptId) continue
    const tile = claimedTile(p)
    if (tile.x === tx && tile.y === ty) return true
  }
  return false
}

/** Rule 6.3: a step to this tile cannot start: outside the map, not walkable, claimed by another player, or built on. */
function isBlocked(state: FarmState, tx: number, ty: number, id: string): boolean {
  const terrain = tileAt(tx, ty)
  if (terrain === null || !isWalkable(terrain) || isClaimed(state, tx, ty, id)) return true
  // clearing.md rule 3.8, stock.md rule 1.7: objects, chests, pens, trees, machines and rail fences block like walls.
  const tile = tileIndex(tx, ty)
  return chestAt(state, tile) !== null || blocks(fixtureAt(state, tile)) || objectAt(state, tile) !== null
}

/**
 * Rule 6.12 (sync.md rule 13.1a): a co-op `move` that stops or turns the player arrived after the step it was meant
 * to prevent had begun. Puts the player back on the centre of tile index `from`, if the step in progress left exactly
 * that tile at most `withinMs` ago and after `actedAt` (game time of the player's last action other than a move), and
 * the tile is still free. The caller then applies the move itself. Returns whether it did. MUTATES `player.x`, `player.y`.
 */
export function stepBack(
  state: FarmState,
  move: Pick<MoveIntent, 'playerId' | 'dx' | 'dy'>,
  from: number,
  withinMs: number,
  actedAt = -Infinity,
): boolean {
  const player = getPlayer(state, move.playerId)
  if (player === null || player.asleep || !isStepping(player)) return false
  // The same direction again (running switched on or off) goes on with the step.
  const stops = move.dx === 0 && move.dy === 0
  if (!stops && facingFor(player.facing, move.dx, move.dy) === player.facing) return false
  const goal = claimedTile(player)
  const d = FACING_OFFSET[player.facing]
  const x = goal.x - d.x
  const y = goal.y - d.y
  if (tileIndex(x, y) !== from || isBlocked(state, x, y, player.id)) return false
  const half = UNITS_PER_TILE / 2
  const centreX = x * UNITS_PER_TILE + half
  const centreY = y * UNITS_PER_TILE + half
  const gone = Math.abs(player.x - centreX) + Math.abs(player.y - centreY)
  const msAt = (speed: number): number => Math.ceil(gone / speed) * TICK_MS
  if (msAt(moveSpeedUnits(state.settings, player.run, state.skills)) > withinMs) return false
  // At the slowest pace, so an action during the step is never missed when running was switched on half way.
  if (state.time - msAt(moveSpeedUnits(state.settings)) < actedAt) return false
  player.x = centreX
  player.y = centreY
  return true
}

/** Rules 6.8 and 6.11 for one player and one tick. MUTATES `player.x`, `player.y`, `player.facing`. */
export function stepPlayer(state: FarmState, player: Player): void {
  if (player.asleep) return
  const goal = claimedTile(player)
  if (!isStepping(player)) {
    settleTurn(player)
    if (player.moveX === 0 && player.moveY === 0) return
    player.facing = facingFor(player.facing, player.moveX, player.moveY)
    const d = FACING_OFFSET[player.facing]
    goal.x += d.x
    goal.y += d.y
    // Worked out only when a step is about to start (clearing.md rule 2.6).
    if (isBlocked(state, goal.x, goal.y, player.id)) return
  }
  const d = FACING_OFFSET[player.facing]
  const half = UNITS_PER_TILE / 2
  // The last tick moves only what is left, so every speed ends exactly on the centre.
  const speed = moveSpeedUnits(state.settings, player.run, state.skills)
  if (d.x !== 0) player.x += d.x * Math.min(speed, Math.abs(goal.x * UNITS_PER_TILE + half - player.x))
  else player.y += d.y * Math.min(speed, Math.abs(goal.y * UNITS_PER_TILE + half - player.y))
}

/**
 * True if some present, awake player is stepping or holds a vector (the only per-tick work besides the clock).
 * `advance` skips idle ticks on it and `movePlayers` steps on it, so the two can never disagree. Allocates nothing.
 */
export function anyoneMoving(state: FarmState): boolean {
  for (const id in state.players) {
    const p = state.players[id]
    if (p !== undefined && !p.asleep && (p.moveX !== 0 || p.moveY !== 0 || isStepping(p))) return true
  }
  return false
}

/** Rule 1.1.b(1): `stepPlayer` for every present, awake player in ascending id order. MUTATES state. */
export function movePlayers(state: FarmState): void {
  // Idle ticks must allocate nothing (a day is 48000 ticks), so sort the ids only when someone moves.
  if (!anyoneMoving(state)) return
  for (const id of sortedKeys(state.players)) {
    const p = state.players[id]
    if (p !== undefined) stepPlayer(state, p)
  }
}
