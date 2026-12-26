import { describe, expect, it } from 'vitest'
import { advance, getPieceCells } from './index.ts'
import { newGame, ofType, press, setActive } from './test-helpers.ts'
import type { InputAction, PieceKind, Rotation } from './types.ts'

// Kick tables typed by hand from specs/tet/engine.md rules 5 and 6. Key: "from>to" with 0 R 2 L as 0 1 2 3.
type Table = Record<string, [number, number][]>

const JLSTZ: Table = {
  '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
}

const I: Table = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
}

const HALF: Table = {
  '0>2': [[0, 0], [0, 1], [1, 0], [-1, 0], [0, -1]],
  '2>0': [[0, 0], [0, -1], [1, 0], [-1, 0], [0, 1]],
  '1>3': [[0, 0], [1, 0], [0, 1], [0, -1], [-1, 0]],
  '3>1': [[0, 0], [-1, 0], [0, 1], [0, -1], [1, 0]],
}

const QUARTERS: [Rotation, Rotation][] = [
  [0, 1], [1, 0], [1, 2], [2, 1], [2, 3], [3, 2], [3, 0], [0, 3],
]
const HALVES: [Rotation, Rotation][] = [[0, 2], [2, 0], [1, 3], [3, 1]]

const START_X = 4
const START_Y = 20

function actionFor(from: Rotation, to: Rotation): InputAction {
  if (to === (from + 1) % 4) return 'rotateCW'
  if (to === (from + 3) % 4) return 'rotateCCW'
  return 'rotate180'
}

function cellKeys(kind: PieceKind, rotation: Rotation, x: number, y: number): string[] {
  return getPieceCells({ kind, rotation, x, y }).map((c) => `${c.x},${c.y}`)
}

/** Board filled everywhere except the start cells and the cells of test k (0-based). */
function runCase(kind: PieceKind, from: Rotation, to: Rotation, tests: [number, number][], k: number): void {
  const s = newGame()
  const open = new Set(cellKeys(kind, from, START_X, START_Y))
  for (const c of cellKeys(kind, to, START_X + tests[k][0], START_Y + tests[k][1])) open.add(c)
  for (let y = 0; y < 40; y++) for (let x = 0; x < 10; x++) s.board.cells[y * 10 + x] = open.has(`${x},${y}`) ? null : 'G'
  setActive(s, kind, from, START_X, START_Y)
  const want = tests.findIndex(([dx, dy]) => cellKeys(kind, to, START_X + dx, START_Y + dy).every((c) => open.has(c)))
  const ev = advance(s, [press(0, actionFor(from, to))], 1)
  const rot = ofType(ev, 'rotate')
  const label = `${kind} ${from}>${to} test ${k + 1}`
  expect(want, label).toBeGreaterThanOrEqual(0)
  expect(rot, label).toHaveLength(1)
  expect(rot[0].kick, label).toBe(want)
  expect(rot[0].half, label).toBe(actionFor(from, to) === 'rotate180')
  expect(s.active, label).toMatchObject({ rotation: to, x: START_X + tests[want][0], y: START_Y + tests[want][1] })
}

describe('SRS kicks', () => {
  it('E-AC-9: J L S T Z, all 8 transitions, every test', () => {
    for (const kind of ['J', 'L', 'S', 'T', 'Z'] as const) {
      for (const [from, to] of QUARTERS) {
        for (let k = 0; k < 5; k++) runCase(kind, from, to, JLSTZ[`${from}>${to}`], k)
      }
    }
  })

  it('E-AC-10: I, all 8 transitions, every test', () => {
    for (const [from, to] of QUARTERS) {
      for (let k = 0; k < 5; k++) runCase('I', from, to, I[`${from}>${to}`], k)
    }
  })

  it('E-AC-11: O rotations change rotation only', () => {
    for (const [from, to] of QUARTERS) {
      const s = newGame()
      setActive(s, 'O', from, 4, 10)
      const before = getPieceCells({ kind: 'O', rotation: from, x: 4, y: 10 })
      const ev = advance(s, [press(0, actionFor(from, to))], 1)
      expect(ofType(ev, 'rotate')).toEqual([{ type: 'rotate', t: 0, rotation: to, kick: 0, half: false }])
      expect(s.active).toMatchObject({ x: 4, y: 10, rotation: to })
      expect(getPieceCells(s.active as NonNullable<typeof s.active>)).toEqual(before)
    }
  })

  it('E-AC-12: 180 lists for J L S T Z and I, and O with its single test', () => {
    for (const kind of ['J', 'L', 'S', 'T', 'Z', 'I'] as const) {
      for (const [from, to] of HALVES) {
        for (let k = 0; k < 5; k++) runCase(kind, from, to, HALF[`${from}>${to}`], k)
      }
    }
    for (const [from, to] of HALVES) runCase('O', from, to, [[0, 0]], 0)
  })

  it('E-AC-13: a rotation where every test collides changes nothing', () => {
    const s = newGame()
    const open = new Set(cellKeys('T', 0, START_X, START_Y))
    for (let y = 0; y < 40; y++) for (let x = 0; x < 10; x++) s.board.cells[y * 10 + x] = open.has(`${x},${y}`) ? null : 'G'
    const p = setActive(s, 'T', 0, START_X, START_Y)
    p.lockTimer = 123
    p.lockResets = 5
    const before = JSON.stringify(s)
    const ev = advance(s, [press(0, 'rotateCW'), press(0, 'rotateCCW'), press(0, 'rotate180')], 1)
    expect(ofType(ev, 'rotate')).toEqual([])
    const after = JSON.parse(JSON.stringify(s))
    expect(after.active.lockResets).toBe(5)
    // The grounded lock timer advanced by the one tick only.
    expect(after.active.lockTimer).toBe(124)
    expect(after.active.rotation).toBe(0)
    expect(after.active.x).toBe(START_X)
    expect(after.board).toEqual(JSON.parse(before).board)
  })

  it('E-AC-14: I flat on the floor at (4, 0) rotating CW lands at (5, 2) with kick 4', () => {
    const s = newGame()
    setActive(s, 'I', 0, 4, 0)
    const ev = advance(s, [press(0, 'rotateCW')], 1)
    expect(ofType(ev, 'rotate')).toEqual([{ type: 'rotate', t: 0, rotation: 1, kick: 4, half: false }])
    expect(s.active).toMatchObject({ x: 5, y: 2, rotation: 1 })
  })
})
