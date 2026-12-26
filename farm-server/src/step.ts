// Pure server step core (specs/farm/sync.md rule 13.1): maps real time to game time, drains the intent queue and
// advances the engine. No Colyseus, no clock of its own: the caller passes `nowReal`.
import { TICK_MS, advance, isIntent } from '../../src/farm/engine/index.ts'
import type { FarmState, GameEvent, Intent } from '../../src/farm/engine/index.ts'
import { stepBack } from '../../src/farm/engine/movement.ts'
import { MAX_CATCHUP_MS, STEP_BACK_AGAIN_MS, STEP_BACK_MS } from '../../src/farm/protocol/index.ts'

export interface StepClock {
  /** Real ms when the mapping started (or was last re-based). */
  baseReal: number
  /** Game time at baseReal. */
  baseGame: number
  /** Game ms per real ms, an integer. */
  timeScale: number
  /** Game time of each player's last action other than a move. */
  acted: Map<string, number>
  /** The last step each player took back. */
  backs: Map<string, StepBack>
}

/** A step taken back at game time `t`, before the intents of `t` ran, to the tile index `tile` (rule 13.1a). */
export interface StepBack {
  t: number
  playerId: string
  tile: number
}

/** One queued action. `seq` is 0 for intents the server made itself (join, leave, stop-on-drop). */
export interface QueueEntry {
  playerId: string
  seq: number
  /** Real ms at which the message arrived; absent for intents the server made itself. */
  at?: number
  /** With a `move`: the tile the sender saw itself on or stepping to (rule 9.7). */
  tile?: number
  /** Null for a message that was dropped but whose seq still has to be acknowledged. */
  intent: Intent | null
}

export interface StepResult {
  /** False when no game time passed; the queue is then untouched. */
  advanced: boolean
  events: GameEvent[]
  /** The intents handed to `advance`, with their server `t`, in order. */
  intents: Intent[]
  /** The steps taken back, in order. With `intents` they make the step replayable. */
  backs: StepBack[]
  /** Highest drained seq per player id. */
  acks: Map<string, number>
}

export function floorTick(n: number): number {
  return Math.floor(n / TICK_MS) * TICK_MS
}

export function createStepClock(nowReal: number, baseGame: number, timeScale: number): StepClock {
  return { baseReal: nowReal, baseGame, timeScale, acted: new Map(), backs: new Map() }
}

/**
 * Runs one step at real time `nowReal`. Mutates `state` (through the engine), `clock` (on a catch-up cap) and
 * `queue` (emptied when game time advances). Throws what `advance` throws.
 */
export function runStep(state: FarmState, clock: StepClock, queue: QueueEntry[], nowReal: number): StepResult {
  const none: StepResult = { advanced: false, events: [], intents: [], backs: [], acks: new Map() }
  let target = clock.baseGame + floorTick((nowReal - clock.baseReal) * clock.timeScale)
  const cap = MAX_CATCHUP_MS * clock.timeScale
  if (target - state.time > cap) {
    target = state.time + cap
    clock.baseReal = nowReal
    clock.baseGame = target
  }
  if (target <= state.time) return none

  // The step covers the game time up to now, so each intent runs at the moment it arrived. Stamping them all with the
  // start of the step would shift a key release by up to a step, and a late one costs a whole tile.
  const gameTimeOf = (at: number): number => clock.baseGame + floorTick((at - clock.baseReal) * clock.timeScale)
  let stamp = state.time
  const intents: Intent[] = []
  const backs: StepBack[] = []
  const events: GameEvent[] = []
  let ran = 0
  /** Advances to `until` with the intents due before it. */
  const runTo = (until: number): void => {
    const from = ran
    while (ran < intents.length && (intents[ran] as Intent).t < until) ran++
    events.push(...advance(state, intents.slice(from, ran), until))
  }
  const acks = new Map<string, number>()
  for (const entry of queue) {
    if (entry.seq > 0) acks.set(entry.playerId, Math.max(acks.get(entry.playerId) ?? 0, entry.seq))
    if (entry.intent === null) continue
    if (entry.at !== undefined) stamp = Math.max(stamp, Math.min(gameTimeOf(entry.at), target - TICK_MS))
    const stamped: Intent = { ...entry.intent, t: stamp }
    if (!isIntent(stamped)) continue
    const id = entry.playerId
    if (stamped.type !== 'move') clock.acted.set(id, stamp)
    else if (entry.tile !== undefined) {
      runTo(stamp)
      const last = clock.backs.get(id)
      const again = last !== undefined && last.tile === entry.tile && stamp - last.t < STEP_BACK_AGAIN_MS
      if (!again && stepBack(state, stamped, entry.tile, STEP_BACK_MS, clock.acted.get(id))) {
        const back = { t: stamp, playerId: id, tile: entry.tile }
        clock.backs.set(id, back)
        backs.push(back)
      }
    }
    intents.push(stamped)
  }
  queue.length = 0
  runTo(target)
  return { advanced: true, events, intents, backs, acks }
}
