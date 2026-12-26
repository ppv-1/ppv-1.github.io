// 7-bag (specs/tet/engine.md rules 3.4 and 3.5).
import { BAG_SIZE, QUEUE_REFILL_BELOW } from './constants.ts'
import { rngInt, rngOutput, rngStep } from './rng.ts'
import type { PieceKind } from './types.ts'

export const CANONICAL_BAG: readonly PieceKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T']

// Scratch bag reused for every shuffle; only touched synchronously inside appendBag.
const scratch: PieceKind[] = CANONICAL_BAG.slice()

/** Shuffles one bag from the canonical order, appends it to `queue`, returns the new rng state. */
export function appendBag(queue: PieceKind[], rng: number): number {
  for (let i = 0; i < BAG_SIZE; i++) scratch[i] = CANONICAL_BAG[i]
  let s = rng
  for (let i = BAG_SIZE - 1; i >= 1; i--) {
    s = rngStep(s)
    const j = rngInt(rngOutput(s), i + 1)
    const tmp = scratch[i]
    scratch[i] = scratch[j]
    scratch[j] = tmp
  }
  for (let i = 0; i < BAG_SIZE; i++) queue.push(scratch[i])
  return s
}

/** Appends bags while the queue is shorter than QUEUE_REFILL_BELOW; returns the new rng state. */
export function refillQueue(queue: PieceKind[], rng: number): number {
  let s = rng
  while (queue.length < QUEUE_REFILL_BELOW) s = appendBag(queue, s)
  return s
}
