// Farm creation, the fixed-tick loop and the intent dispatcher (specs/farm/game.md rules 1, 15, 18.1).
// Owner: Group C, task FE6.
// Depends on: constants, common, intents, players, movement, actions, economy, day-end.
//
// Event times: during the intent phase of the tick at T, `state.time == T`, so every apply<X> stamps
// `t = state.time`. During the simulation phase events get `T + TICK_MS`; `day-end.endDay` stamps
// `state.time + TICK_MS` and is called before `state.time` is advanced. `state.time = T + TICK_MS` is the last
// step of a tick.
import { applyHarvest, applyUseItem, checkHarvest, checkUseItem } from './actions.ts'
import { sortedKeys } from './common.ts'
import { FIRST_YEAR, MAX_TIME, MS_PER_DAY, STARTING_GOLD, TICK_MS } from './constants.ts'
import { applySleep, applyWake, checkSleep, checkWake, endDay } from './day-end.ts'
import { applyBuy, applyShip, checkBuy, checkShip } from './economy.ts'
import { applyTime, isIntent } from './intents.ts'
import { applyMove, checkMove, movePlayers } from './movement.ts'
import {
  applyJoin,
  applyLeave,
  applyMoveItem,
  applySelectSlot,
  checkJoin,
  checkLeave,
  checkMoveItem,
  checkSelectSlot,
} from './players.ts'
import type { FarmState, GameEvent, Intent, RejectReason } from './types.ts'

const U32_MAX = 0xffffffff
const NO_INTENTS: readonly Intent[] = []

/**
 * Rule 18.1: a new farm. `seed` must be an integer 0..2^32-1, else RangeError. time 0, clockMs 0, FIRST_YEAR,
 * spring, day 1, STARTING_GOLD, `rng = seed >>> 0`, empty plots, bin, players, absent. Pure.
 */
export function createFarm(seed: number): FarmState {
  if (!Number.isInteger(seed) || seed < 0 || seed > U32_MAX) {
    throw new RangeError(`createFarm: seed must be an integer 0..2^32-1, got ${String(seed)}`)
  }
  return {
    seed,
    time: 0,
    clockMs: 0,
    year: FIRST_YEAR,
    season: 'spring',
    day: 1,
    gold: STARTING_GOLD,
    rng: seed >>> 0,
    plots: {},
    bin: [],
    players: {},
    absent: {},
  }
}

/** True if some present, awake player holds a non-zero move vector (the only per-tick work besides the clock). */
function anyoneMoving(state: FarmState): boolean {
  for (const id in state.players) {
    const p = state.players[id]
    if (p !== undefined && !p.asleep && (p.moveX !== 0 || p.moveY !== 0)) return true
  }
  return false
}

/** Rule 1.1.b(3): at least one player is present and every present player is asleep. Allocates nothing. */
function everyoneAsleep(state: FarmState): boolean {
  let present = false
  for (const id in state.players) {
    const p = state.players[id]
    if (p === undefined) continue
    if (!p.asleep) return false
    present = true
  }
  return present
}

/**
 * Rule 1. First `validateAdvance` (throws RangeError, state unchanged). Then while `state.time < untilMs`, one
 * `runTick` with the intents whose `applyTime(t) == state.time`, in log order. MUTATES `state`; returns the events
 * of this call in emission order. May skip idle ticks only if the result is identical (rule 1.5). No tick runs at
 * or past MAX_TIME (rule 17.6c): intents due there pass validation and are never applied.
 */
export function advance(state: FarmState, intents: readonly Intent[], untilMs: number): GameEvent[] {
  validateAdvance(state, intents, untilMs)
  const events: GameEvent[] = []
  // MAX_TIME is a multiple of TICK_MS, so the loop stops exactly on it.
  const end = Math.min(untilMs, MAX_TIME)
  let next = 0
  while (state.time < end) {
    const start = next
    while (next < intents.length && applyTime((intents[next] as Intent).t) === state.time) next++
    if (start < next) {
      runTick(state, intents.slice(start, next), events)
      continue
    }
    // Rule 1.5: a tick with no due intent, no moving player and no pending day end only adds TICK_MS to the
    // clock, so a run of them collapses into one addition. The tick that ends the day still runs in full.
    if (!anyoneMoving(state) && !everyoneAsleep(state)) {
      const toUntil = Math.ceil((end - state.time) / TICK_MS)
      const toIntent = next < intents.length ? (applyTime((intents[next] as Intent).t) - state.time) / TICK_MS : toUntil
      const beforeDayEnd = Math.ceil((MS_PER_DAY - state.clockMs) / TICK_MS) - 1
      const skip = Math.min(toUntil, toIntent, beforeDayEnd)
      if (skip > 0) {
        state.clockMs += skip * TICK_MS
        state.time += skip * TICK_MS
        continue
      }
    }
    runTick(state, NO_INTENTS, events)
  }
  return events
}

/**
 * Rule 1.2, throws RangeError and mutates nothing when: `untilMs` is not finite or `< state.time`; any intent
 * fails `isIntent`; intent `t` values decrease; any `applyTime(t) < state.time`; any `applyTime(t) >= untilMs`.
 */
export function validateAdvance(state: FarmState, intents: readonly Intent[], untilMs: number): void {
  if (typeof untilMs !== 'number' || !Number.isFinite(untilMs)) {
    throw new RangeError(`advance: untilMs must be finite, got ${String(untilMs)}`)
  }
  if (untilMs < state.time) throw new RangeError(`advance: untilMs ${untilMs} is before time ${state.time}`)
  let previous = -1
  for (let i = 0; i < intents.length; i++) {
    const intent: unknown = intents[i]
    if (!isIntent(intent)) throw new RangeError(`advance: intent ${i} is malformed`)
    if (intent.t < previous) throw new RangeError(`advance: intent ${i} has t ${intent.t} below ${previous}`)
    previous = intent.t
    const at = applyTime(intent.t)
    if (at < state.time) throw new RangeError(`advance: intent ${i} applies at ${at}, before time ${state.time}`)
    if (at >= untilMs) throw new RangeError(`advance: intent ${i} applies at ${at}, not before untilMs ${untilMs}`)
  }
}

/**
 * One tick at T = `state.time` (rule 1.1). a: `applyIntent` for each of `due` in order. b: (1)
 * `movement.movePlayers(state)`; (2) `clockMs += TICK_MS`; (3) if `clockMs >= MS_PER_DAY`, `endDay(state, true,
 * events)`; else if at least one player is present and all present players are asleep, `endDay(state, false,
 * events)`. c: `state.time += TICK_MS`. MUTATES `state`; appends to `events`. At `time >= MAX_TIME` it does
 * nothing (rule 17.6c).
 */
export function runTick(state: FarmState, due: readonly Intent[], events: GameEvent[]): void {
  if (state.time >= MAX_TIME) return
  for (const intent of due) applyIntent(state, intent, events)
  movePlayers(state)
  state.clockMs += TICK_MS
  if (state.clockMs >= MS_PER_DAY) endDay(state, true, events)
  else if (everyoneAsleep(state)) endDay(state, false, events)
  state.time += TICK_MS
}

/**
 * Rule 15.3: `validateIntent`; on a reason, appends exactly one `rejected { t: state.time, playerId, intent:
 * intent.type, reason }` and changes nothing else; otherwise calls the apply<X> of the intent's type.
 */
export function applyIntent(state: FarmState, intent: Intent, events: GameEvent[]): void {
  const reason = validateIntent(state, intent)
  if (reason !== null) {
    events.push({ type: 'rejected', t: state.time, playerId: intent.playerId, intent: intent.type, reason })
    return
  }
  switch (intent.type) {
    case 'join':
      return applyJoin(state, intent, events)
    case 'leave':
      return applyLeave(state, intent, events)
    case 'move':
      return applyMove(state, intent, events)
    case 'selectSlot':
      return applySelectSlot(state, intent, events)
    case 'moveItem':
      return applyMoveItem(state, intent, events)
    case 'useItem':
      return applyUseItem(state, intent, events)
    case 'harvest':
      return applyHarvest(state, intent, events)
    case 'buy':
      return applyBuy(state, intent, events)
    case 'ship':
      return applyShip(state, intent, events)
    case 'sleep':
      return applySleep(state, intent, events)
    case 'wake':
      return applyWake(state, intent, events)
  }
}

/**
 * Rule 15.3: the reason `advance` would give at the current state, or null. Dispatches on `intent.type` to the one
 * check<X> per type: join/leave/selectSlot/moveItem (players.ts), move (movement.ts), useItem/harvest
 * (actions.ts), buy/ship (economy.ts), sleep/wake (day-end.ts). Reads only. Assumes `isIntent(intent)`.
 */
export function validateIntent(state: FarmState, intent: Intent): RejectReason | null {
  switch (intent.type) {
    case 'join':
      return checkJoin(state, intent)
    case 'leave':
      return checkLeave(state, intent)
    case 'move':
      return checkMove(state, intent)
    case 'selectSlot':
      return checkSelectSlot(state, intent)
    case 'moveItem':
      return checkMoveItem(state, intent)
    case 'useItem':
      return checkUseItem(state, intent)
    case 'harvest':
      return checkHarvest(state, intent)
    case 'buy':
      return checkBuy(state, intent)
    case 'ship':
      return checkShip(state, intent)
    case 'sleep':
      return checkSleep(state, intent)
    case 'wake':
      return checkWake(state, intent)
  }
}

/** Rule 19: `validateIntent` of `{ type: 'useItem', t: state.time, playerId, tx, ty }`. Reads only. */
export function canUseItem(state: FarmState, playerId: string, tx: number, ty: number): RejectReason | null {
  return validateIntent(state, { type: 'useItem', t: state.time, playerId, tx, ty })
}

/** Rule 19: present player ids, ascending by code unit (common.sortedKeys). Reads only. */
export function playerIds(state: FarmState): string[] {
  return sortedKeys(state.players)
}
