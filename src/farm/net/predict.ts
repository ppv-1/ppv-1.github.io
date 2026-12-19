// Local player prediction and correction (specs/farm/sync.md rules 13.3 and 13.4). Pure.
import { advance, applyTime, TICK_MS } from '../engine/index.ts'
import type { FarmState, Player } from '../engine/index.ts'
import { CORRECTION_MS, PENDING_TTL_MS, SNAP_UNITS } from './constants.ts'

/** A sent `move` the server has not acknowledged yet. `ct` is the client's server-time estimate when sent. */
export interface PendingMove {
  seq: number
  dx: -1 | 0 | 1
  dy: -1 | 0 | 1
  ct: number
}

export interface Offset {
  x: number
  y: number
}

/**
 * Runs the engine's movement on a one-player scratch farm from `fromTime` to `toTime`, with the pending
 * moves applied at their client stamps. Returns a new Player; `base` is not touched.
 */
export function predictLocal(base: Player, pending: readonly PendingMove[], fromTime: number, toTime: number): Player {
  const copy: Player = { ...base, inventory: base.inventory.slice() }
  if (base.asleep) return copy

  const scratch: FarmState = {
    seed: 0,
    time: fromTime,
    clockMs: 0,
    year: 1,
    season: 'spring',
    day: 1,
    gold: 0,
    rng: 0,
    plots: {},
    bin: [],
    players: { [base.id]: copy },
    absent: {},
  }
  const ordered = [...pending].sort((a, b) => a.seq - b.seq)
  let previous = fromTime
  const moves = ordered.map((p) => {
    const t = Math.max(p.ct, previous, fromTime)
    previous = t
    return { type: 'move' as const, t, playerId: base.id, dx: p.dx, dy: p.dy }
  })
  const lastApply = moves.length > 0 ? applyTime(previous) + TICK_MS : 0
  const until = Math.max(toTime, lastApply)
  if (until > fromTime) advance(scratch, moves, until)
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
