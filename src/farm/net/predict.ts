// Local player prediction and correction (specs/farm/sync.md rules 13.3 and 13.4). Pure.
import { advance, applyTime, claimedTile, createFarm, TICK_MS, UNITS_PER_TILE } from '../engine/index.ts'
import type { FarmState, Player } from '../engine/index.ts'
import { stepBack } from '../engine/movement.ts'
import { STEP_BACK_MS } from '../protocol/constants.ts'
import { CORRECTION_MS, PENDING_TTL_MS, SNAP_UNITS } from './constants.ts'

/** A sent `move` the server has not acknowledged yet. `ct` is the client's server-time estimate when sent. */
export interface PendingMove {
  seq: number
  dx: -1 | 0 | 1
  dy: -1 | 0 | 1
  run: boolean
  ct: number
  /** The tile sent with it (sync.md rule 9.7). */
  tile?: number
}

/** What of the synced farm decides where a step can go and how fast (clearing.md rule 12.6, stock.md rule 12.5, pantry.md rule 10.7, ledger.md rule 10.5). Read only. */
export type PredictFarm = Pick<FarmState, 'seed' | 'settings' | 'objects' | 'chests' | 'plots' | 'channels' | 'clearHome' | 'pens' | 'trees' | 'decor' | 'machines' | 'skills'>

export interface Offset {
  x: number
  y: number
}

/**
 * Runs the engine's movement on a scratch farm from `fromTime` to `toTime`, with the pending moves applied at their
 * client stamps. `others` (last synced state) keep walking there too, so a tile they claim blocks in the prediction as
 * it will on the server. Returns a new Player; `base` and `others` are not touched.
 */
export function predictLocal(
  base: Player,
  pending: readonly PendingMove[],
  fromTime: number,
  toTime: number,
  others: readonly Player[] = [],
  /** The synced farm: its move speed and skills, and the objects, chests and fixtures that block a step. Without it, an empty new farm. */
  farm?: PredictFarm,
): Player {
  const copy: Player = { ...base, inventory: base.inventory.slice() }
  if (base.asleep) return copy

  const scratch = createFarm(0, farm?.settings)
  if (farm !== undefined) {
    // By reference: moves never write any of these.
    const { seed, objects, chests, plots, channels, clearHome, pens, trees, decor, machines, skills } = farm
    Object.assign(scratch, { seed, objects, chests, plots, channels, clearHome, pens, trees, decor, machines, skills })
  }
  scratch.time = fromTime
  // Moves never touch an inventory, so a shallow copy of the others is enough.
  scratch.players = Object.fromEntries([copy, ...others.map((p) => ({ ...p }))].map((p) => [p.id, p]))
  const ordered = [...pending].sort((a, b) => a.seq - b.seq)
  let previous = fromTime
  const moves = ordered.map((p) => {
    const t = Math.max(p.ct, previous, fromTime)
    previous = t
    return { type: 'move' as const, t, playerId: base.id, dx: p.dx, dy: p.dy, run: p.run }
  })
  const lastApply = moves.length > 0 ? applyTime(previous) + TICK_MS : 0
  const until = Math.max(toTime, lastApply)
  let ran = 0
  const runTo = (time: number): void => {
    const from = ran
    while (ran < moves.length && applyTime((moves[ran] as (typeof moves)[number]).t) < time) ran++
    advance(scratch, moves.slice(from, ran), time)
  }
  // Takes back a step as the server will when the move reaches it (rule 13.1a), so patches on the way do not show it.
  moves.forEach((move, i) => {
    const tile = ordered[i]?.tile
    if (tile === undefined) return
    runTo(applyTime(move.t))
    stepBack(scratch, move, tile, STEP_BACK_MS)
  })
  if (until > fromTime) runTo(until)
  return scratch.players[base.id] ?? copy
}

/** Drops moves the server has acknowledged (`seq <= lastSeq`) or that are older than PENDING_TTL_MS. */
export function prunePending(
  pending: readonly PendingMove[],
  lastSeq: number,
  serverNowMs: number,
  timeScale = 1,
): PendingMove[] {
  return pending.filter((p) => p.seq > lastSeq && serverNowMs - p.ct <= PENDING_TTL_MS * timeScale)
}

/** Correction offset at a patch: displayed minus predicted, or 0 on both axes beyond SNAP_UNITS. */
export function correctionOffset(displayed: Offset, predicted: Offset): Offset {
  const ox = displayed.x - predicted.x
  const oy = displayed.y - predicted.y
  if (Math.max(Math.abs(ox), Math.abs(oy)) > SNAP_UNITS) return { x: 0, y: 0 }
  return { x: ox, y: oy }
}

/** One axis of the offset after `elapsedMs` real ms since the patch; never -0. */
export function decayOffset(o: number, elapsedMs: number): number {
  const left = Math.max(0, CORRECTION_MS - elapsedMs)
  const v = Math.sign(o) * Math.floor((Math.abs(o) * left) / CORRECTION_MS)
  return v === 0 ? 0 : v
}

/** Displayed position: predicted plus the decayed offset. */
export function displayedPosition(predicted: Offset, offset: Offset, elapsedMs: number): Offset {
  return { x: predicted.x + decayOffset(offset.x, elapsedMs), y: predicted.y + decayOffset(offset.y, elapsedMs) }
}

/**
 * Rule 13.4: the displayed position, never past the centre the player is predicted to stand on or step to. Past it,
 * the engine would read the player as stepping to the tile beyond, and the target tile would jump ahead.
 */
export function withinStep(predicted: Player, shown: Offset): Offset {
  const goal = claimedTile(predicted)
  const x = goal.x * UNITS_PER_TILE + UNITS_PER_TILE / 2
  const y = goal.y * UNITS_PER_TILE + UNITS_PER_TILE / 2
  switch (predicted.facing) {
    case 'right':
      return { x: Math.min(shown.x, x), y: shown.y }
    case 'left':
      return { x: Math.max(shown.x, x), y: shown.y }
    case 'down':
      return { x: shown.x, y: Math.min(shown.y, y) }
    case 'up':
      return { x: shown.x, y: Math.max(shown.y, y) }
  }
}
