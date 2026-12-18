import { describe, expect, it } from 'vitest'
import { bagSeed, garbageSeed, rngInt, rngOutput, rngStep } from './rng.ts'

function outputs(start: number, count: number): number[] {
  const out: number[] = []
  let s = start
  for (let i = 0; i < count; i++) {
    s = rngStep(s)
    out.push(rngOutput(s))
  }
  return out
}

describe('mulberry32 (E-AC-5)', () => {
  it('matches the reference outputs', () => {
    expect(outputs(bagSeed(0), 3)).toEqual([1144304738, 1416247, 958946056])
    expect(outputs(bagSeed(1), 3)).toEqual([2693262067, 11749833, 2265367787])
    expect(outputs(bagSeed(12345), 3)).toEqual([4207900869, 1317490944, 2079646450])
  })

  it('seed 1 garbage stream gives holes 1, 3, 7, 5, 7', () => {
    const holes = outputs(garbageSeed(1), 5).map((o) => rngInt(o, 10))
    expect(holes).toEqual([1, 3, 7, 5, 7])
  })

  it('rngInt stays in range at the extremes', () => {
    expect(rngInt(0, 7)).toBe(0)
    expect(rngInt(4294967295, 7)).toBe(6)
  })
})
