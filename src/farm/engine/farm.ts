// Farm creation, the fixed-tick loop and the intent dispatcher (specs/farm/game.md rules 1, 15, 18.1).
// Owner: Group C, task FE6.
// Depends on: constants, common, intents, players, movement, actions, economy, day-end.
//
// Event times: during the intent phase of the tick at T, `state.time == T`, so every apply<X> stamps
// `t = state.time`. During the simulation phase events get `T + TICK_MS`; `day-end.endDay` stamps
// `state.time + TICK_MS` and is called before `state.time` is advanced. `state.time = T + TICK_MS` is the last
// step of a tick.
import { applyHarvest, applyUseItem, checkHarvest, checkUseItem } from './actions.ts'
import { isIntIn, sortedKeys, U32_MAX } from './common.ts'
import { applySortBag, applyStore, checkSortBag, checkStore } from './chest.ts'
import { applyPaintHouse, applyWearCoat, checkPaintHouse, checkWearCoat } from './colours.ts'
import {
  DEFAULT_SETTINGS,
  FIRST_YEAR,
  FISHING_ON,
  MAX_GOLD,
  MAX_TIME,
  ORDERS_PER_SEASON,
  PENS_ON,
  STARTING_GOLD,
  STORAGE_ON,
  TICK_MS,
  YEAR_GOALS_ON,
} from './constants.ts'
import { applySleep, applyWake, checkSleep, checkWake, endDay } from './day-end.ts'
import { applyBuy, applyShip, checkBuy, checkShip } from './economy.ts'
import { applyCast, applyReel, checkCast, checkReel } from './fishing.ts'
import { applyTime, isIntent } from './intents.ts'
import { emptyLedger } from './ledger.ts'
import { anyoneMoving, applyMove, checkMove, movePlayers } from './movement.ts'
import { applyDeliver, checkDeliver } from './orders.ts'
import { applyBuyPack, checkBuyPack } from './pack-shop.ts'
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
import { copySettings, isWorldSettings, msPerDay } from './settings.ts'
import { applyPing, checkPing } from './signals.ts'
import { applyTend, checkTend } from './stock.ts'
import type { FarmState, GameEvent, Intent, RejectReason, WorldSettings } from './types.ts'
import { applyUpgrade, checkUpgrade } from './upgrades.ts'

const NO_INTENTS: readonly Intent[] = []
/** Ticks of a walk before `advance` looks again whether anyone still moves (`movePlayers` needs neither clock). */
const WALK_TICKS = 100

/**
 * Rule 18.1 and almanac.md rule 14.10: a new farm. `seed` must be an integer 0..2^32-1, `settings` valid and
 * `startingGold` 0..MAX_GOLD, else RangeError. time 0, clockMs 0, FIRST_YEAR, spring, day 1, `rng = seed >>> 0`, empty
 * plots, bin, players, absent, channels, objects, chests, pens, trees, decor and machines, every upgrade at level 1, a size-1 board without progress, and `emptyLedger()`. Pure.
 */
export function createFarm(
  seed: number,
  settings: Readonly<WorldSettings> = DEFAULT_SETTINGS,
  startingGold: number = STARTING_GOLD,
): FarmState {
  if (!Number.isInteger(seed) || seed < 0 || seed > U32_MAX) {
    throw new RangeError(`createFarm: seed must be an integer 0..2^32-1, got ${String(seed)}`)
  }
  if (!isWorldSettings(settings)) throw new RangeError('createFarm: invalid world settings')
  if (!isIntIn(startingGold, 0, MAX_GOLD)) {
    throw new RangeError(`createFarm: startingGold must be an integer 0..${MAX_GOLD}, got ${String(startingGold)}`)
  }
  return {
    seed,
    time: 0,
    clockMs: 0,
    year: FIRST_YEAR,
    season: 'spring',
    day: 1,
    gold: startingGold,
    rng: seed >>> 0,
    plots: {},
    bin: [],
    players: {},
    absent: {},
    settings: copySettings(settings),
    upgrades: { hoe: 1, wateringCan: 1, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 },
    channels: [],
    orders: { size: 1, progress: Array.from({ length: ORDERS_PER_SEASON }, () => 0), animals: 0, extras: { catch: false, make: false } },
    ribbons: { spring: 0, summer: 0, autumn: 0, winter: 0 },
    packDraws: 0,
    packBought: false,
    objects: {},
    chests: {},
    clearHome: false,
    pens: {},
    trees: {},
    decor: {},
    machines: {},
    mostPlayers: 1,
    ...emptyLedger(),
  }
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
    // While someone moves, such a tick only moves players: nobody falls asleep without an intent.
    if (!everyoneAsleep(state)) {
      const toUntil = Math.ceil((end - state.time) / TICK_MS)
      const toIntent = next < intents.length ? (applyTime((intents[next] as Intent).t) - state.time) / TICK_MS : toUntil
      const beforeDayEnd = Math.ceil((msPerDay(state.settings) - state.clockMs) / TICK_MS) - 1
      const skip = Math.min(toUntil, toIntent, beforeDayEnd)
      if (skip > 0) {
        const moving = anyoneMoving(state)
        const ticks = moving ? Math.min(skip, WALK_TICKS) : skip
        if (moving) for (let i = 0; i < ticks; i++) movePlayers(state)
        state.clockMs += ticks * TICK_MS
        state.time += ticks * TICK_MS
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
 * `movement.movePlayers(state)`; (2) `clockMs += TICK_MS`; (3) if `clockMs >= msPerDay(settings)`, `endDay(state, true,
 * events)`; else if at least one player is present and all present players are asleep, `endDay(state, false,
 * events)`. c: `state.time += TICK_MS`. MUTATES `state`; appends to `events`. At `time >= MAX_TIME` it does
 * nothing (rule 17.6c).
 */
export function runTick(state: FarmState, due: readonly Intent[], events: GameEvent[]): void {
  if (state.time >= MAX_TIME) return
  for (const intent of due) applyIntent(state, intent, events)
  movePlayers(state)
  state.clockMs += TICK_MS
  if (state.clockMs >= msPerDay(state.settings)) endDay(state, true, events)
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
    case 'deliver':
      return applyDeliver(state, intent, events)
    case 'upgrade':
      return applyUpgrade(state, intent, events)
    case 'buyPack':
      return applyBuyPack(state, intent, events)
    case 'ping':
      return applyPing(state, intent, events)
    case 'store':
      return applyStore(state, intent, events)
    case 'sortBag':
      return applySortBag(state, intent, events)
    case 'tend':
      return applyTend(state, intent, events)
    case 'cast':
      return applyCast(state, intent, events)
    case 'reel':
      return applyReel(state, intent, events)
    case 'paintHouse':
      return applyPaintHouse(state, intent, events)
    case 'wearCoat':
      return applyWearCoat(state, intent)
  }
}

/**
 * Rule 15.3: the reason `advance` would give at the current state, or null. Dispatches on `intent.type` to the one
 * check<X> per type: join/leave/selectSlot/moveItem (players.ts), move (movement.ts), useItem/harvest
 * (actions.ts), buy/ship (economy.ts), sleep/wake (day-end.ts), deliver (orders.ts), upgrade (upgrades.ts), buyPack
 * (pack-shop.ts), ping (signals.ts), store/sortBag (chest.ts), tend (stock.ts), cast/reel (fishing.ts), paintHouse/wearCoat (colours.ts). Reads only. Assumes `isIntent(intent)`.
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
    case 'deliver':
      return checkDeliver(state, intent)
    case 'upgrade':
      return checkUpgrade(state, intent)
    case 'buyPack':
      return checkBuyPack(state, intent)
    case 'ping':
      return checkPing(state, intent)
    case 'store':
      return STORAGE_ON ? checkStore(state, intent) : 'notUsable'
    case 'sortBag':
      return STORAGE_ON ? checkSortBag(state, intent) : 'notUsable'
    case 'tend':
      return PENS_ON ? checkTend(state, intent) : 'notUsable'
    case 'cast':
      return FISHING_ON ? checkCast(state, intent) : 'notUsable'
    case 'reel':
      return FISHING_ON ? checkReel(state, intent) : 'notUsable'
    case 'paintHouse':
      return YEAR_GOALS_ON ? checkPaintHouse(state, intent) : 'notUsable'
    case 'wearCoat':
      return YEAR_GOALS_ON ? checkWearCoat(state, intent) : 'notUsable'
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
