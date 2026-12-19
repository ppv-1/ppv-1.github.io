import { describe, expect, it } from 'vitest'
import type { Player } from '../engine/index.ts'
import {
  correctionOffset,
  decayOffset,
  displayedPosition,
  predictLocal,
  prunePending,
} from './predict.ts'

function player(over: Partial<Player> = {}): Player {
  return {
    id: 'p1',
    name: 'Ada',
    inventory: Array.from({ length: 24 }, () => null),
    selectedSlot: 0,
    energy: 100,
    x: 4500,
    y: 5500,
    facing: 'down',
    moveX: 0,
    moveY: 0,
    asleep: false,
    spawnIndex: 0,
    ...over,
  }
}

describe('predictLocal (N-AC-24)', () => {
  it('applies a pending move at its stamp: ticks 1000 and 1010 idle, then 8 ticks of 40', () => {
    const base = player()
    const out = predictLocal(base, [{ seq: 7, dx: 1, dy: 0, ct: 1020 }], 1000, 1100)
    expect(out.x).toBe(4820)
    expect(out.facing).toBe('right')
    expect(base.x).toBe(4500)
    expect(base.moveX).toBe(0)
  })

  it('an acked held move keeps going: 10 ticks to x 4900', () => {
    expect(predictLocal(player({ moveX: 1, facing: 'right' }), [], 1000, 1100).x).toBe(4900)
  })

  it('raises until for a future move: 1 tick to x 4540', () => {
    expect(predictLocal(player(), [{ seq: 1, dx: 1, dy: 0, ct: 1100 }], 1000, 1100).x).toBe(4540)
  })

  it('a move stamped before fromTime runs at fromTime', () => {
    expect(predictLocal(player(), [{ seq: 1, dx: 1, dy: 0, ct: 900 }], 1000, 1100).x).toBe(4900)
  })

  it('later pending moves replace earlier ones; stamps never go backwards', () => {
    const out = predictLocal(
      player(),
      [
        { seq: 2, dx: 0, dy: 0, ct: 1040 },
        { seq: 1, dx: 1, dy: 0, ct: 1000 },
      ],
      1000,
      1100,
    )
    expect(out.x).toBe(4500 + 4 * 40)
    expect(out.moveX).toBe(0)
  })

  it('returns an unchanged copy for a sleeping base', () => {
    const base = player({ asleep: true, moveX: 1 })
    const out = predictLocal(base, [{ seq: 1, dx: 1, dy: 0, ct: 1000 }], 1000, 1100)
    expect(out).toEqual(base)
    expect(out).not.toBe(base)
  })

  it('returns the base position when there is nothing to run', () => {
    expect(predictLocal(player(), [], 1000, 1000).x).toBe(4500)
  })
})

describe('prunePending (N-AC-24)', () => {
  const p = [
    { seq: 5, dx: 1 as const, dy: 0 as const, ct: 1000 },
    { seq: 6, dx: 0 as const, dy: 0 as const, ct: 2500 },
    { seq: 7, dx: -1 as const, dy: 0 as const, ct: 3000 },
  ]
  it('removes acked moves', () => {
    expect(prunePending(p, 6, 3000).map((m) => m.seq)).toEqual([7])
  })
  it('removes moves older than 2000 ms', () => {
    expect(prunePending(p, 0, 3001).map((m) => m.seq)).toEqual([6, 7])
    expect(prunePending(p, 0, 3001, 10).map((m) => m.seq)).toEqual([5, 6, 7])
  })
})

describe('correction (N-AC-24)', () => {
  it('worked example: offset 120, 60 at +75 ms, 0 at +150 ms', () => {
    const offset = correctionOffset({ x: 4820, y: 5500 }, { x: 4700, y: 5500 })
    expect(offset).toEqual({ x: 120, y: 0 })
    expect(displayedPosition({ x: 4980, y: 5500 }, offset, 75)).toEqual({ x: 5040, y: 5500 })
    expect(displayedPosition({ x: 4980, y: 5500 }, offset, 150)).toEqual({ x: 4980, y: 5500 })
    expect(displayedPosition({ x: 4980, y: 5500 }, offset, 400).x).toBe(4980)
  })

  it('snaps when either axis is beyond 1000 units', () => {
    expect(correctionOffset({ x: 4820, y: 0 }, { x: 3300, y: 0 })).toEqual({ x: 0, y: 0 })
    expect(correctionOffset({ x: 0, y: 1001 }, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
    expect(correctionOffset({ x: 1000, y: 0 }, { x: 0, y: 0 })).toEqual({ x: 1000, y: 0 })
  })

  it('decays toward zero from both signs and never returns -0', () => {
    expect(decayOffset(-120, 75)).toBe(-60)
    expect(decayOffset(-1, 100)).toBe(0)
    expect(Object.is(decayOffset(-1, 100), 0)).toBe(true)
    expect(decayOffset(100, 0)).toBe(100)
    expect(decayOffset(100, 200)).toBe(0)
  })
})
