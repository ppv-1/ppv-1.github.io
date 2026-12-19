import { describe, expect, it } from 'vitest'
import { RATE_LIMIT_MESSAGES, RATE_WINDOW_MS } from '../../src/farm/protocol/index.ts'
import { allow, createRateLimiter } from './rate-limit.ts'

describe('rate limiter (N-AC-11)', () => {
  it('passes 30 messages in a window and refuses the 31st', () => {
    const l = createRateLimiter()
    for (let i = 0; i < RATE_LIMIT_MESSAGES; i++) expect(allow(l, 100 + i)).toBe(true)
    expect(allow(l, 500)).toBe(false)
    expect(allow(l, 999)).toBe(false)
  })

  it('opens a new window RATE_WINDOW_MS after the first message of the old one', () => {
    const l = createRateLimiter()
    for (let i = 0; i < RATE_LIMIT_MESSAGES + 5; i++) allow(l, 100)
    expect(allow(l, 100 + RATE_WINDOW_MS - 1)).toBe(false)
    expect(allow(l, 100 + RATE_WINDOW_MS)).toBe(true)
    for (let i = 1; i < RATE_LIMIT_MESSAGES; i++) expect(allow(l, 100 + RATE_WINDOW_MS + i)).toBe(true)
    expect(allow(l, 100 + RATE_WINDOW_MS + 50)).toBe(false)
  })

  it('keeps one limiter per connection independent', () => {
    const a = createRateLimiter()
    const b = createRateLimiter()
    for (let i = 0; i < RATE_LIMIT_MESSAGES + 1; i++) allow(a, 0)
    expect(allow(a, 1)).toBe(false)
    expect(allow(b, 1)).toBe(true)
  })
})
