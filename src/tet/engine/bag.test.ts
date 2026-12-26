import { describe, expect, it } from 'vitest'
import { appendBag } from './bag.ts'
import { bagSeed } from './rng.ts'
import type { PieceKind } from './types.ts'

function sequence(seed: number, count: number): PieceKind[] {
  const q: PieceKind[] = []
  let s = bagSeed(seed)
  while (q.length < count) s = appendBag(q, s)
  return q.slice(0, count)
}

describe('7-bag', () => {
  it('E-AC-6: every aligned block of 7 holds each kind once (seeds 0..99, 700 pieces)', () => {
    for (let seed = 0; seed < 100; seed++) {
      const seq = sequence(seed, 700)
      for (let b = 0; b < 700; b += 7) {
        expect(new Set(seq.slice(b, b + 7)).size).toBe(7)
      }
    }
  })

  it('E-AC-7: same seed gives the same first 1000 pieces', () => {
    expect(sequence(777, 1000)).toEqual(sequence(777, 1000))
    expect(sequence(777, 1000)).not.toEqual(sequence(778, 1000))
  })

  it('E-AC-7: reference sequences', () => {
    expect(sequence(0, 14).join('')).toBe('SOIJTZLLJZTOSI')
    expect(sequence(1, 14).join('')).toBe('LJTSOZIJZLSOTI')
    expect(sequence(12345, 14).join('')).toBe('IZJSOLTTOLSJIZ')
  })
})
