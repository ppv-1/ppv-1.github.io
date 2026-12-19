import { describe, expect, it } from 'vitest'
import { ORDER_SALT, WEATHER_SALT } from './constants.ts'
import { nextU32 } from './rng.ts'
import { stream } from './stream.ts'

describe('stream', () => {
  it('gives the vectors of rule 1.3', () => {
    expect(nextU32(stream(1, 1, WEATHER_SALT))).toBe(3617524416)
    expect(nextU32(stream(1, 0, ORDER_SALT))).toBe(2202059842)
  })
  it('is deterministic and independent per call', () => {
    const a = stream(7, 3, 9)
    expect(a).toEqual(stream(7, 3, 9))
    expect(stream(7, 4, 9)).not.toEqual(a)
  })
})
