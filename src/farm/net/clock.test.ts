import { describe, expect, it } from 'vitest'
import { createClock, observe, serverNow } from './clock.ts'

describe('serverNow (N-AC-23)', () => {
  it('extrapolates and floors to a tick', () => {
    const c = createClock()
    observe(c, 1000, 5000)
    expect(serverNow(c, 5000)).toBe(1000)
    expect(serverNow(c, 5073)).toBe(1070)
  })

  it('caps extrapolation at MAX_EXTRAPOLATE_MS', () => {
    const c = createClock()
    observe(c, 1000, 5000)
    expect(serverNow(c, 9000)).toBe(1250)
  })

  it('scales elapsed time and the cap by the time scale', () => {
    const c = createClock()
    observe(c, 1000, 0, 10)
    expect(serverNow(c, 20)).toBe(1200)
    expect(serverNow(c, 5000)).toBe(3500)
  })

  it('never decreases when a patch reports an earlier time', () => {
    const c = createClock()
    observe(c, 1000, 0)
    expect(serverNow(c, 200)).toBe(1200)
    observe(c, 1050, 210)
    expect(serverNow(c, 210)).toBe(1200)
    expect(serverNow(c, 400)).toBe(1240)
  })

  it('treats a now before the observation as zero elapsed', () => {
    const c = createClock()
    observe(c, 1000, 100)
    expect(serverNow(c, 50)).toBe(1000)
  })
})
