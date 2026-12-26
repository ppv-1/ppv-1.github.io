// Clear kinds, combo, back-to-back, attack, cancel and garbage (specs/tet/engine.md rules 14, 15, 17).
import { insertGarbageRows, overflowCells } from './board.ts'
import { B2B_BONUS, COMBO_BONUS, GARBAGE_MAX_PER_LOCK } from './constants.ts'
import { topOut } from './moves.ts'
import { rngInt, rngOutput, rngStep } from './rng.ts'
import type { SpinClass } from './tspin.ts'
import type { ClearKind, GameEvent, GameState } from './types.ts'

const HOLE_COLUMNS = 10

export const BASE_ATTACK: Readonly<Record<ClearKind, number>> = {
  none: 0,
  single: 0,
  double: 1,
  triple: 2,
  quad: 4,
  tspinZero: 0,
  tspinSingle: 2,
  tspinDouble: 4,
  tspinTriple: 6,
  miniZero: 0,
  miniSingle: 0,
  miniDouble: 1,
}

const PLAIN: readonly ClearKind[] = ['none', 'single', 'double', 'triple', 'quad']
const FULL: readonly ClearKind[] = ['tspinZero', 'tspinSingle', 'tspinDouble', 'tspinTriple']
const MINI: readonly ClearKind[] = ['miniZero', 'miniSingle', 'miniDouble']

export function clearKindOf(spin: SpinClass, lines: number): ClearKind {
  if (spin === 'full') return FULL[Math.min(lines, FULL.length - 1)]
  // A mini cannot clear 3 rows (both front corners would be filled); clamp defensively.
  if (spin === 'mini') return lines < MINI.length ? MINI[lines] : 'tspinTriple'
  return PLAIN[Math.min(lines, PLAIN.length - 1)]
}

export function isDifficult(clear: ClearKind, lines: number): boolean {
  if (lines < 1) return false
  return clear === 'quad' || FULL.includes(clear) || MINI.includes(clear)
}

export function comboBonus(combo: number): number {
  return combo < 0 ? 0 : COMBO_BONUS[Math.min(combo, COMBO_BONUS.length - 1)]
}

export interface LockScore {
  attack: number
  b2b: boolean
}

/** Rules 15 and 17.2: updates combo, b2b, line and clear stats; returns the attack. */
export function scoreLock(state: GameState, clear: ClearKind, lines: number): LockScore {
  const stats = state.stats
  state.combo = lines > 0 ? state.combo + 1 : -1
  stats.maxCombo = Math.max(stats.maxCombo, state.combo)
  let b2b = false
  if (isDifficult(clear, lines)) {
    b2b = state.b2b >= 1
    state.b2b += 1
  } else if (lines > 0) {
    state.b2b = 0
  }
  const attack = BASE_ATTACK[clear] + (b2b ? B2B_BONUS : 0) + (lines > 0 ? comboBonus(state.combo) : 0)
  stats.linesCleared += lines
  stats.clears[clear] += 1
  return { attack, b2b }
}

/** Rule 17.3, on a line-clearing lock. */
export function cancelAndSend(state: GameState, attack: number, out: GameEvent[], t: number): void {
  const pending = state.pendingGarbage
  let total = 0
  for (let i = 0; i < pending.length; i++) total += pending[i].rows
  const cancel = Math.min(attack, total)
  let left = cancel
  while (left > 0) {
    const batch = pending[0]
    if (batch.rows <= left) {
      left -= batch.rows
      pending.shift()
    } else {
      batch.rows -= left
      left = 0
    }
  }
  const sent = attack - cancel
  state.stats.attackTotal += attack
  state.stats.garbageCancelled += cancel
  state.stats.attackSent += sent
  if (cancel > 0) out.push({ type: 'garbageCancelled', t, lines: cancel })
  if (sent > 0) out.push({ type: 'attack', t, lines: sent })
}

/** Rule 17.4, on a lock that clears no lines. Returns false if the game topped out. */
export function enterGarbage(state: GameState, out: GameEvent[], t: number): boolean {
  const pending = state.pendingGarbage
  let room = GARBAGE_MAX_PER_LOCK
  let entered = 0
  while (room > 0 && pending.length > 0) {
    const batch = pending[0]
    const n = Math.min(batch.rows, room)
    const over = overflowCells(state.board, n)
    if (over.length > 0) {
      if (entered > 0) out.push({ type: 'garbageEntered', t, rows: entered })
      state.stats.garbageEntered += entered
      topOut(state, 'garbageOut', over, out, t)
      return false
    }
    insertGarbageRows(state.board, n, batch.hole)
    batch.rows -= n
    if (batch.rows === 0) pending.shift()
    room -= n
    entered += n
  }
  if (entered > 0) out.push({ type: 'garbageEntered', t, rows: entered })
  state.stats.garbageEntered += entered
  return true
}

/** Rule 17.6: an accepted garbage event. */
export function queueGarbage(state: GameState, rows: number, t: number, out: GameEvent[]): void {
  if (!state.config.garbage) return
  state.garbageRng = rngStep(state.garbageRng)
  const hole = rngInt(rngOutput(state.garbageRng), HOLE_COLUMNS)
  state.pendingGarbage.push({ rows, hole, arrivedAt: t })
  state.stats.garbageReceived += rows
  out.push({ type: 'garbageQueued', t, rows, hole })
}
