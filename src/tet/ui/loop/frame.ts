// One simulation frame (ui.md rule 12.3). No DOM, no clock reads: `realNow` is passed in.
import { advance as engineAdvance } from '../../engine/index.ts'
import type { GameEvent, GameState, InputEvent } from '../../engine/index.ts'
import { MAX_CATCHUP_MS, VERSUS_CHUNK_MS } from '../config.ts'
import type { GameClock } from './clock.ts'
import type { InputQueue } from './queue.ts'

export type FrameMode = 'sprint' | 'versus'

/** The engine's `advance`, injectable so the helper can be tested with a fake. */
export type AdvanceFn = (state: GameState, events: readonly InputEvent[], untilMs: number) => GameEvent[]

export interface LoopSession {
  state: GameState
  clock: GameClock
  queue: InputQueue
  /** Every event ever passed to `advance`, in order (engine.md 20.6). */
  log: InputEvent[]
}

/**
 * Advance the game to the clock's target for `realNow`.
 * Sprint limits one frame to `MAX_CATCHUP_MS` and rebases the clock by the excess.
 * Versus never limits and advances in chunks of at most `VERSUS_CHUNK_MS`.
 * A topped-out or finished game is not advanced (the engine would only move time).
 * Returns the events emitted, in order.
 */
export function runFrame(
  session: LoopSession,
  realNow: number,
  mode: FrameMode,
  advance: AdvanceFn = engineAdvance,
): GameEvent[] {
  const { state, clock, queue, log } = session
  if (state.toppedOut || state.finished) return []
  let target = clock.target(realNow)
  if (mode === 'sprint') {
    const limit = state.time + MAX_CATCHUP_MS
    if (target > limit) {
      clock.rebase(realNow, limit)
      // Keys stamped on the old clock during the stall would otherwise wait out the whole stall.
      queue.limitTo(limit)
      target = limit
    }
  }
  const emitted: GameEvent[] = []
  while (state.time < target && !state.toppedOut && !state.finished) {
    const until = mode === 'versus' ? Math.min(target, state.time + VERSUS_CHUNK_MS) : target
    const events = queue.take(state.time, until)
    for (const event of events) log.push(event)
    const before = state.time
    for (const event of advance(state, events, until)) emitted.push(event)
    if (state.time <= before) break // no progress: never spin
  }
  return emitted
}
