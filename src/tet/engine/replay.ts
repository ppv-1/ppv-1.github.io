// Replay (specs/tet/engine.md rule 20).
import { REPLAY_VERSION } from './constants.ts'
import { advance, createGame } from './game.ts'
import type { ReplayLog, ReplayResult } from './types.ts'

export function replay(log: ReplayLog): ReplayResult {
  if (log.version !== REPLAY_VERSION) throw new RangeError(`unsupported replay version ${String(log.version)}`)
  const state = createGame(log.config)
  const events = advance(state, log.events, log.endTime)
  return { state, events }
}
