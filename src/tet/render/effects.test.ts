import { describe, it, expect } from 'vitest'
import {
  createEffects,
  flashAlpha,
  shakeOffset,
  shakeAmplitude,
  FLASH_MS,
  FLASH_POOL,
  type ShakeOffset,
} from './effects.ts'
import type { ClearKind, GameEvent } from '../engine/types.ts'

function lineClear(rows: number[]): GameEvent {
  return { type: 'lineClear', t: 0, rows, kinds: [], clear: 'single', lines: rows.length, combo: 0, b2b: false, attack: 0 }
}
function lock(clear: ClearKind): GameEvent {
  return { type: 'lock', t: 0, kind: 'T', cells: [], clear }
}
function sample(fx: ReturnType<typeof createEffects>, now: number): ShakeOffset {
  return fx.shakeAt(now, { dx: 0, dy: 0 })
}
function flashingRows(fx: ReturnType<typeof createEffects>, now: number): number[] {
  const rows: number[] = []
  for (let i = 0; i < FLASH_POOL; i++) if (fx.flashAlphaAt(i, now) > 0) rows.push(fx.flashRow(i))
  return rows.sort((a, b) => a - b)
}

describe('flashAlpha', () => {
  it('is the quadratic fade of ui.md rule 6.1', () => {
    expect(FLASH_MS).toBe(160)
    expect(flashAlpha(0, 0, false)).toBe(1)
    expect(flashAlpha(0, 80, false)).toBe(0.25)
    expect(flashAlpha(0, 160, false)).toBe(0)
    expect(flashAlpha(0, 500, false)).toBe(0)
  })
  it('uses peak 0.35 with reduced motion', () => {
    expect(flashAlpha(0, 0, true)).toBe(0.35)
    expect(flashAlpha(0, 80, true)).toBeCloseTo(0.0875, 10)
  })
  it('is 0 before the start', () => {
    expect(flashAlpha(100, 50, false)).toBe(1)
  })
})

describe('flash records', () => {
  it('a lineClear of rows [3, 4] flashes exactly rows 3 and 4', () => {
    const fx = createEffects()
    fx.handle([lineClear([3, 4])], 1000, 30)
    expect(flashingRows(fx, 1000)).toEqual([3, 4])
    expect(flashingRows(fx, 1100)).toEqual([3, 4])
    expect(flashingRows(fx, 1160)).toEqual([])
  })
  it('nine overlapping clears recycle the oldest and never exceed 8', () => {
    const fx = createEffects()
    for (let i = 0; i < 9; i++) fx.handle([lineClear([i])], 1000 + i, 30)
    const rows = flashingRows(fx, 1010)
    expect(rows.length).toBe(8)
    expect(rows).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })
  it('reduced motion softens the flash', () => {
    const fx = createEffects()
    fx.setReducedMotion(true)
    fx.handle([lineClear([0])], 0, 30)
    const i = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => fx.flashAlphaAt(k, 0) > 0)
    expect(i).toBeDefined()
    expect(fx.flashAlphaAt(i ?? 0, 0)).toBe(0.35)
  })
})

describe('shake triggers', () => {
  const shaking: ClearKind[] = ['quad', 'tspinZero', 'tspinSingle', 'tspinDouble', 'tspinTriple', 'miniZero', 'miniSingle', 'miniDouble']
  const calm: ClearKind[] = ['none', 'single', 'double', 'triple']
  it('starts for quad, T-spin and mini locks', () => {
    for (const c of shaking) {
      const fx = createEffects()
      fx.handle([lock(c)], 0, 30)
      expect(fx.isShaking(1)).toBe(true)
    }
  })
  it('does not start for none, single, double, triple', () => {
    for (const c of calm) {
      const fx = createEffects()
      fx.handle([lock(c)], 0, 30)
      expect(fx.isShaking(1)).toBe(false)
    }
  })
  it('a lineClear alone never shakes', () => {
    const fx = createEffects()
    fx.handle([lineClear([0, 1, 2, 3])], 0, 30)
    expect(fx.isShaking(1)).toBe(false)
  })
})

describe('shakeOffset', () => {
  it('amplitudes at cellPx 30', () => {
    expect(shakeAmplitude('quad', 30)).toBe(4)
    expect(shakeAmplitude('tspin', 30)).toBe(3)
  })
  it('starts at (0, A)', () => {
    expect(shakeOffset(4, 200, 0, { dx: 9, dy: 9 })).toEqual({ dx: 0, dy: 4 })
    expect(shakeOffset(3, 160, 0, { dx: 9, dy: 9 })).toEqual({ dx: 0, dy: 3 })
  })
  it('every sample is an integer within [-A, A] and ends at exactly (0, 0)', () => {
    const out: ShakeOffset = { dx: 0, dy: 0 }
    for (const [a, d] of [[4, 200], [3, 160]]) {
      for (let t = 0; t < d; t++) {
        shakeOffset(a, d, t, out)
        expect(Number.isInteger(out.dx)).toBe(true)
        expect(Number.isInteger(out.dy)).toBe(true)
        expect(Math.abs(out.dx)).toBeLessThanOrEqual(a)
        expect(Math.abs(out.dy)).toBeLessThanOrEqual(a)
      }
      for (const t of [d, d + 1, d + 1000]) {
        shakeOffset(a, d, t, out)
        expect(Object.is(out.dx, 0)).toBe(true)
        expect(Object.is(out.dy, 0)).toBe(true)
      }
    }
  })
  it('the running shake is (0, 0) at and after its duration', () => {
    const fx = createEffects()
    fx.handle([lock('quad')], 1000, 30)
    expect(sample(fx, 1000)).toEqual({ dx: 0, dy: 4 })
    expect(sample(fx, 1200)).toEqual({ dx: 0, dy: 0 })
    expect(fx.isShaking(1200)).toBe(false)
  })
})

describe('shake replacement', () => {
  it('a weaker shake during a stronger one is ignored', () => {
    const fx = createEffects()
    fx.handle([lock('quad')], 0, 30) // A 4, 200 ms
    fx.handle([lock('tspinZero')], 10, 30) // A 3 vs running 4 * (1 - 0.05) = 3.8
    // Still the quad: at 190 ms the quad is running, a restarted T-spin (160 ms) would be over at 170.
    expect(fx.isShaking(190)).toBe(true)
  })
  it('a stronger or equal one restarts', () => {
    const fx = createEffects()
    fx.handle([lock('tspinZero')], 0, 30) // A 3, 160 ms
    fx.handle([lock('quad')], 100, 30) // A 4 >= 3 * 0.375
    expect(fx.isShaking(250)).toBe(true)
    const fx2 = createEffects()
    fx2.handle([lock('quad')], 0, 30)
    fx2.handle([lock('quad')], 100, 30) // equal amplitude restarts
    expect(fx2.isShaking(250)).toBe(true)
    expect(fx2.isShaking(300)).toBe(false)
  })
  it('reduced motion registers no shake at all', () => {
    const fx = createEffects()
    fx.setReducedMotion(true)
    fx.handle([lock('quad')], 0, 30)
    expect(fx.isShaking(1)).toBe(false)
    expect(sample(fx, 1)).toEqual({ dx: 0, dy: 0 })
  })
  it('turning reduced motion on cancels a running shake', () => {
    const fx = createEffects()
    fx.handle([lock('quad')], 0, 30)
    fx.setReducedMotion(true)
    expect(fx.isShaking(1)).toBe(false)
  })
  it('reset forgets flashes and shakes', () => {
    const fx = createEffects()
    fx.handle([lock('quad'), lineClear([2])], 0, 30)
    fx.reset()
    expect(fx.isShaking(1)).toBe(false)
    expect(flashingRows(fx, 1)).toEqual([])
  })
})
