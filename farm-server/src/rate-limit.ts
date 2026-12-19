// Fixed-window message limiter, one per connection (specs/farm/sync.md rule 9.4). Pure: the caller passes the clock.
import { RATE_LIMIT_MESSAGES, RATE_WINDOW_MS } from '../../src/farm/protocol/index.ts'

export interface RateLimiter {
  /** Real ms when the current window opened, or null before the first message. */
  windowStart: number | null
  /** Messages counted in the current window. */
  count: number
}

export function createRateLimiter(): RateLimiter {
  return { windowStart: null, count: 0 }
}

/** Counts one message. False when it is over the window's allowance (it is still counted, never disconnects). */
export function allow(limiter: RateLimiter, nowMs: number): boolean {
  if (limiter.windowStart === null || nowMs - limiter.windowStart >= RATE_WINDOW_MS) {
    limiter.windowStart = nowMs
    limiter.count = 0
  }
  limiter.count += 1
  return limiter.count <= RATE_LIMIT_MESSAGES
}
