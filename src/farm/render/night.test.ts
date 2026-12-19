import { describe, expect, it } from 'vitest'
import { NIGHT_MAX_ALPHA, nightAlpha, nightLevel } from './night.ts'

describe('nightLevel', () => {
  it('is 0 at 1079, 0.5 near 1320 and 1 at 1559', () => {
    expect(nightLevel(1079, false)).toBe(0)
    expect(nightLevel(360, false)).toBe(0)
    expect(nightLevel(1320, false)).toBeCloseTo(0.5, 2)
    expect(nightLevel(1559, false)).toBe(1)
  })
  it('reduced is one step: 0 at 1199 and 2/3 at 1200', () => {
    expect(nightLevel(1199, true)).toBe(0)
    expect(nightLevel(1200, true)).toBeCloseTo(2 / 3, 10)
    expect(nightLevel(1559, true)).toBeCloseTo(2 / 3, 10)
  })
  it('alpha scales by NIGHT_MAX_ALPHA, 0.6 (ui.md rule 15.11)', () => {
    expect(NIGHT_MAX_ALPHA).toBe(0.6)
    expect(nightAlpha(1559, false)).toBeCloseTo(NIGHT_MAX_ALPHA, 10)
  })
})
