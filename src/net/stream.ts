// Stream helper: builds input batches from the local log and feeds the remote game.
// It owns no timer, no socket and never advances the local game. Spec: specs/protocol.md rule 9.
import { advance } from '../engine/index.ts'
import type { GameEvent, GameState, GarbageInputEvent, InputEvent } from '../engine/types.ts'
import type { InputsMsg, OpponentInputsMsg } from './protocol.ts'

export interface Stream {
  stampGarbage(lines: number): GarbageInputEvent
  record(events: readonly InputEvent[]): void
  nextBatch(): InputsMsg
  feedOpponent(msg: OpponentInputsMsg): GameEvent[]
}

/** One Stream per match; create a new one on each `start`. */
export function createStream(local: GameState, remote: GameState): Stream {
  const log: InputEvent[] = []
  let sent = 0
  let seq = 0

  return {
    stampGarbage(lines) {
      return { type: 'garbage', t: local.time, rows: lines }
    },
    record(events) {
      log.push(...events)
    },
    nextBatch() {
      const events = log.slice(sent)
      sent = log.length
      const batch: InputsMsg = { type: 'inputs', seq, upTo: local.time, events }
      seq += 1
      return batch
    },
    feedOpponent(msg) {
      return advance(remote, msg.events, msg.upTo)
    },
  }
}
