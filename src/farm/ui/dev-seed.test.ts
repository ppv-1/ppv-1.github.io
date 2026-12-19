import { describe, expect, it } from 'vitest'
import { devSeed } from './dev-seed.ts'

describe('devSeed', () => {
  it('reads an integer seed in the u32 range', () => {
    expect(devSeed('?seed=1')).toBe(1)
    expect(devSeed('?seed=0')).toBe(0)
    expect(devSeed('?x=2&seed=4294967295')).toBe(4294967295)
    expect(devSeed('seed=7')).toBe(7)
  })

  it('returns null when missing or invalid', () => {
    for (const search of ['', '?', '?seed=', '?seed=-1', '?seed=1.5', '?seed=abc', '?seed=4294967296', '?seed=1e3', '?seed= 1', '?seed=99999999999']) {
      expect(devSeed(search)).toBeNull()
    }
  })
})
