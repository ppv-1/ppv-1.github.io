// Personal best of the 40-line Sprint (sprint.md rule 7). Pure; storage is injected.
import { BEST_KEY, safeGet, safeSet, STORAGE_VERSION } from './storage.ts'
import type { KeyValueStore } from './storage.ts'

export interface BestRun {
  timeMs: number
  pieces: number
  finesseFaults: number
  /** Epoch ms when the run was saved. */
  setAt: number
}

export interface FinishedRun {
  timeMs: number
  pieces: number
  finesseFaults: number
}

export interface BestOutcome {
  /** True iff the run beats the stored best (or none exists). */
  newBest: boolean
  /** False when a new best could not be written; the panel then says "Best not saved". */
  saved: boolean
  /** The best run after this call (the new one if it was written or failed to write). */
  best: BestRun | null
}

function isInt(value: unknown, min: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min
}

/** Read the stored best; anything invalid reads as no best run. Never throws. */
export function loadBest(store: KeyValueStore): BestRun | null {
  const text = safeGet(store, BEST_KEY)
  if (text === null) return null
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const r = data as Record<string, unknown>
  if (r.v !== STORAGE_VERSION) return null
  if (!isInt(r.timeMs, 1) || !isInt(r.pieces, 1) || !isInt(r.finesseFaults, 0) || !isInt(r.setAt, 0)) return null
  return { timeMs: r.timeMs, pieces: r.pieces, finesseFaults: r.finesseFaults, setAt: r.setAt }
}

/** Strictly faster than the stored best, or no best at all. */
export function isNewBest(best: BestRun | null, timeMs: number): boolean {
  return best === null || timeMs < best.timeMs
}

/** Record a finished run: writes only when it is a new best. */
export function recordFinish(store: KeyValueStore, run: FinishedRun, nowEpochMs: number): BestOutcome {
  const best = loadBest(store)
  if (!isNewBest(best, run.timeMs)) return { newBest: false, saved: true, best }
  const next: BestRun = { ...run, setAt: nowEpochMs }
  const saved = safeSet(store, BEST_KEY, JSON.stringify({ v: STORAGE_VERSION, ...next }))
  return { newBest: true, saved, best: next }
}
