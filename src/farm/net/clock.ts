// Client estimate of the server's game time (specs/farm/sync.md rule 13.2). Pure: callers pass the real time.
import { TICK_MS } from '../engine/index.ts'
import { MAX_EXTRAPOLATE_MS } from './constants.ts'

export interface ServerClock {
  serverTime: number
  receivedAt: number
  timeScale: number
  /** Highest value returned so far; serverNow never goes below it. */
  lastReturned: number
}

export function floorTick(n: number): number {
  return Math.floor(n / TICK_MS) * TICK_MS
}

export function createClock(): ServerClock {
  return { serverTime: 0, receivedAt: 0, timeScale: 1, lastReturned: 0 }
}

/** Stores the latest (server time, real time) pair; `timeScale` is the synced room time scale. */
export function observe(clock: ServerClock, serverTime: number, nowMs: number, timeScale = 1): void {
  clock.serverTime = serverTime
  clock.receivedAt = nowMs
  clock.timeScale = timeScale
}

/** Tick-floored server time now: extrapolated from the last pair, capped, never decreasing. */
export function serverNow(clock: ServerClock, nowMs: number): number {
  const elapsed = Math.max(0, nowMs - clock.receivedAt) * clock.timeScale
  const estimate = floorTick(clock.serverTime + Math.min(elapsed, MAX_EXTRAPOLATE_MS * clock.timeScale))
  if (estimate > clock.lastReturned) clock.lastReturned = estimate
  return clock.lastReturned
}
