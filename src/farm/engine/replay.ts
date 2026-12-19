// Replay of a recorded intent log (specs/farm/game.md rule 18.2). Owner: Group C, task FE12.
// Depends on: farm (createFarm, advance).
import { advance, createFarm } from './farm.ts'
import type { Intent, ReplayResult } from './types.ts'

/** Rule 18.2: `createFarm(seed)` then `advance(state, log, untilMs)`; returns `{ state, events }`. Throws as those do. */
export function replay(seed: number, log: readonly Intent[], untilMs: number): ReplayResult {
  const state = createFarm(seed)
  const events = advance(state, log, untilMs)
  return { state, events }
}
