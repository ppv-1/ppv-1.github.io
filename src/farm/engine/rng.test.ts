import { describe, expect, it } from 'vitest'
import { nextInt, nextU32 } from './rng.ts'

describe('rng (rule 14)', () => {
  it('G-AC-42 mulberry32 matches the rule-14.3 vectors for seed 0 and seed 1', () => {
    const a = { rng: 0 }
    expect([nextU32(a), nextU32(a), nextU32(a)]).toEqual([1144304738, 1416247, 958946056])
    const b = { rng: 1 }
    expect([nextU32(b), nextU32(b), nextU32(b)]).toEqual([2693262067, 11749833, 2265367787])
  })

  it('G-AC-42 nextInt(100) matches the rule-14.3 vectors for seed 0 and seed 1', () => {
    const a = { rng: 0 }
    expect(Array.from({ length: 8 }, () => nextInt(a, 100))).toEqual([26, 0, 22, 14, 46, 54, 61, 64])
    const b = { rng: 1 }
    expect(Array.from({ length: 8 }, () => nextInt(b, 100))).toEqual([62, 0, 52, 98, 96, 28, 61, 72])
  })

  it('G-AC-42 each draw advances the state by RNG_INCREMENT mod 2^32 and keeps it a u32', () => {
    const h = { rng: 0xffffffff }
    nextU32(h)
    expect(h.rng).toBe((0xffffffff + 0x6d2b79f5) >>> 0)
    expect(Number.isInteger(h.rng) && h.rng >= 0 && h.rng <= 0xffffffff).toBe(true)
    const g = { rng: 5 }
    nextInt(g, 7)
    expect(g.rng).toBe((5 + 0x6d2b79f5) >>> 0)
  })

  it('G-AC-42 nextInt stays in 0..n-1 and is deterministic', () => {
    const a = { rng: 12345 }
    const b = { rng: 12345 }
    for (let i = 0; i < 200; i++) {
      const v = nextInt(a, 3)
      expect(v).toBe(nextInt(b, 3))
      expect(v >= 0 && v < 3).toBe(true)
    }
    expect(nextInt({ rng: 9 }, 1)).toBe(0)
  })
})
