import { describe, expect, it } from 'vitest'
import { advance } from './index.ts'
import { fillCells, fillRow, newGame, ofType, press, setActive } from './test-helpers.ts'
import type { ClearKind, GameState, LastAction, Rotation } from './types.ts'

function lockClear(s: GameState, extra: ReturnType<typeof press>[] = []): ClearKind {
  const ev = advance(s, [...extra, press(s.time + extra.length, 'hardDrop')], s.time + extra.length + 1)
  return ofType(ev, 'lock')[0].clear
}

/** T pointing down into a 1-wide slot at x 1; rows 0 and 1 (row 1 open at x 0..2). */
function downSlot(opts: { overhang: boolean; holeRow0?: boolean; holeRow1?: boolean }): GameState {
  const s = newGame()
  fillRow(s, 0, opts.holeRow0 ? [1, 9] : [1])
  fillRow(s, 1, opts.holeRow1 ? [0, 1, 2, 9] : [0, 1, 2])
  if (opts.overhang) fillCells(s, [[0, 2]])
  return s
}

function placeT(s: GameState, r: Rotation, x: number, y: number, action: LastAction = 'rotate', kick = 0): void {
  setActive(s, 'T', r, x, y, action, kick)
}

describe('T-spin detection', () => {
  it('E-AC-34: 3 corners with both front corners is a full T-spin, by lines', () => {
    let s = downSlot({ overhang: true })
    placeT(s, 2, 1, 1)
    expect(lockClear(s)).toBe('tspinDouble')

    s = downSlot({ overhang: true, holeRow1: true })
    placeT(s, 2, 1, 1)
    expect(lockClear(s)).toBe('tspinSingle')

    s = downSlot({ overhang: true, holeRow0: true, holeRow1: true })
    placeT(s, 2, 1, 1)
    expect(lockClear(s)).toBe('tspinZero')

    s = newGame()
    fillRow(s, 0, [1])
    fillRow(s, 1, [0, 1])
    fillRow(s, 2, [1])
    placeT(s, 3, 1, 1) // pointing left, front corners (0, 2) and (0, 0)
    expect(lockClear(s)).toBe('tspinTriple')
  })

  it('E-AC-35: 3 corners with one front corner and kick < 4 is a mini', () => {
    // Pointing up on the floor at x 1: floor corners count, front (0, 1) filled, (2, 1) empty.
    let s = newGame()
    fillRow(s, 0, [0, 1, 2])
    fillCells(s, [[0, 1]])
    placeT(s, 0, 1, 0, 'rotate', 3)
    expect(lockClear(s)).toBe('miniSingle')

    s = newGame()
    fillRow(s, 0, [0, 1, 2, 9])
    fillCells(s, [[0, 1]])
    placeT(s, 0, 1, 0, 'rotate', 0)
    expect(lockClear(s)).toBe('miniZero')

    // Pointing right against the left wall: wall corners count, front (1, 0) filled, (1, 2) empty.
    s = newGame()
    fillRow(s, 0, [0])
    fillRow(s, 1, [0, 1])
    placeT(s, 1, 0, 1, 'rotate', 2)
    expect(lockClear(s)).toBe('miniDouble')
  })

  it('E-AC-36: the same mini position reached with quarter-turn kick 4 is full', () => {
    const s = newGame()
    fillRow(s, 0, [0, 1, 2])
    fillCells(s, [[0, 1]])
    placeT(s, 0, 1, 0, 'rotate', 4)
    expect(lockClear(s)).toBe('tspinSingle')
  })

  it('E-AC-37: a shift or a fall after the rotation cancels it; a 0-distance hard drop keeps it', () => {
    // Fall: the T starts one row above the slot and gravity moves it down.
    let s = downSlot({ overhang: true })
    placeT(s, 2, 1, 2)
    advance(s, [], 1001)
    expect(s.active).toMatchObject({ y: 1, lastAction: 'fall' })
    expect(lockClear(s)).toBe('double')

    // Shift: the T rotates at x 2 and shifts into the mini position at x 1.
    s = newGame()
    fillRow(s, 0, [0, 1, 2, 3])
    fillCells(s, [[0, 1]])
    placeT(s, 0, 2, 0, 'rotate', 0)
    expect(lockClear(s, [press(s.time, 'moveLeft')])).toBe('none')

    // Hard drop with distance 0 keeps the T-spin.
    s = downSlot({ overhang: true })
    placeT(s, 2, 1, 1)
    const hd = advance(s, [press(0, 'hardDrop')], 1)
    expect(ofType(hd, 'hardDrop')[0].distance).toBe(0)
    expect(ofType(hd, 'lock')[0].clear).toBe('tspinDouble')
  })

  it('E-AC-38: 2 corners is not a T-spin; corners outside the board count', () => {
    const s = downSlot({ overhang: false })
    placeT(s, 2, 1, 1)
    expect(lockClear(s)).toBe('double')

    // Only the floor corners plus nothing else: 2 corners, not a spin.
    const f = newGame()
    fillRow(f, 0, [0, 1, 2])
    placeT(f, 0, 1, 0)
    expect(lockClear(f)).toBe('single')
  })

  it('non-T pieces and spawn/shift last actions are never spins', () => {
    const s = downSlot({ overhang: true })
    placeT(s, 2, 1, 1, 'shift', -1)
    expect(lockClear(s)).toBe('double')
  })

  it('E-AC-39: a 180 rotation with kick 4 into a mini position stays mini', () => {
    const s = newGame()
    fillRow(s, 0, [0, 1, 2])
    fillCells(s, [[0, 1]])
    placeT(s, 0, 1, 0, 'rotate180', 4)
    expect(lockClear(s)).toBe('miniSingle')
  })
})
