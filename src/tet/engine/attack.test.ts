import { describe, expect, it } from 'vitest'
import { cancelAndSend, scoreLock } from './attack.ts'
import { advance } from './index.ts'
import { fillCells, fillRow, garbage, setActive, newGame, ofType, press, release, snapshot } from './test-helpers.ts'
import type { ClearKind, GameEvent, GameState, PieceKind } from './types.ts'

// Typed by hand from specs/tet/engine.md rules 2 and 17.1.
const LINES: Record<ClearKind, number> = {
  none: 0, single: 1, double: 2, triple: 3, quad: 4,
  tspinZero: 0, tspinSingle: 1, tspinDouble: 2, tspinTriple: 3,
  miniZero: 0, miniSingle: 1, miniDouble: 2,
}
const BASE: Record<ClearKind, number> = {
  none: 0, single: 0, double: 1, triple: 2, quad: 4,
  tspinZero: 0, tspinSingle: 2, tspinDouble: 4, tspinTriple: 6,
  miniZero: 0, miniSingle: 0, miniDouble: 1,
}
const COMBO_TABLE = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5]

function score(s: GameState, clear: ClearKind): { attack: number; b2b: boolean } {
  return scoreLock(s, clear, LINES[clear])
}

describe('combo and back-to-back', () => {
  it('E-AC-40: locks clearing 1,1,1,0,1 give combo 0,1,2,-1,0', () => {
    const s = newGame()
    const combos = (['single', 'single', 'single', 'none', 'single'] as const).map((k) => {
      score(s, k)
      return s.combo
    })
    expect(combos).toEqual([0, 1, 2, -1, 0])
    expect(s.stats.maxCombo).toBe(2)
  })

  it('E-AC-41: a single breaks back-to-back; a tspinZero does not', () => {
    let s = newGame()
    expect(score(s, 'quad').b2b).toBe(false)
    score(s, 'single')
    expect(score(s, 'quad').b2b).toBe(false)

    s = newGame()
    expect(score(s, 'quad').b2b).toBe(false)
    expect(score(s, 'tspinZero').b2b).toBe(false)
    s.combo = -1 // isolate the B2B bonus from the combo bonus
    const third = score(s, 'quad')
    expect(third.b2b).toBe(true)
    expect(third.attack).toBe(4 + 1)
  })
})

describe('attack', () => {
  it('E-AC-42: base attack for all 12 clear kinds at combo 0 without B2B', () => {
    for (const k of Object.keys(BASE) as ClearKind[]) {
      const s = newGame()
      expect(score(s, k).attack, k).toBe(BASE[k])
    }
  })

  it('E-AC-43: combo bonus follows the table for combo 0..15; B2B adds exactly 1', () => {
    for (let combo = 0; combo <= 15; combo++) {
      const s = newGame()
      s.combo = combo - 1
      expect(score(s, 'single').attack, `combo ${combo}`).toBe(COMBO_TABLE[Math.min(combo, 11)])
      const b = newGame()
      b.combo = combo - 1
      b.b2b = 1
      expect(score(b, 'quad').attack, `b2b combo ${combo}`).toBe(4 + 1 + COMBO_TABLE[Math.min(combo, 11)])
    }
  })

  it('stats count attack, lines and clear kinds', () => {
    const s = newGame()
    score(s, 'double')
    score(s, 'none')
    expect(s.stats.linesCleared).toBe(2)
    expect(s.stats.clears.double).toBe(1)
    expect(s.stats.clears.none).toBe(1)
  })
})

describe('cancel', () => {
  it('E-AC-44: cancel maths', () => {
    let s = newGame()
    s.pendingGarbage = [
      { rows: 3, hole: 2, arrivedAt: 0 },
      { rows: 2, hole: 7, arrivedAt: 5 },
    ]
    let out: GameEvent[] = []
    cancelAndSend(s, 4, out, 10)
    expect(s.pendingGarbage).toEqual([{ rows: 1, hole: 7, arrivedAt: 5 }])
    expect(out).toEqual([{ type: 'garbageCancelled', t: 10, lines: 4 }])
    expect(s.stats).toMatchObject({ attackTotal: 4, garbageCancelled: 4, attackSent: 0 })

    s = newGame()
    s.pendingGarbage = [{ rows: 2, hole: 4, arrivedAt: 0 }]
    out = []
    cancelAndSend(s, 5, out, 10)
    expect(s.pendingGarbage).toEqual([])
    expect(out).toEqual([
      { type: 'garbageCancelled', t: 10, lines: 2 },
      { type: 'attack', t: 10, lines: 3 },
    ])
    expect(s.stats).toMatchObject({ attackTotal: 5, garbageCancelled: 2, attackSent: 3 })

    s = newGame()
    s.pendingGarbage = [{ rows: 2, hole: 4, arrivedAt: 0 }]
    out = []
    cancelAndSend(s, 0, out, 10)
    expect(s.pendingGarbage).toEqual([{ rows: 2, hole: 4, arrivedAt: 0 }])
    expect(out).toEqual([])
  })

  it('a line clear cancels through a real lock and emits attack', () => {
    const s = newGame({}, { garbage: true })
    fillRow(s, 0, [9])
    fillRow(s, 1, [9])
    setActive(s, 'I', 1, 8, 10) // vertical I in column 9
    const ev = advance(s, [garbage(0, 1), press(1, 'hardDrop')], 2)
    const clear = ofType(ev, 'lineClear')[0]
    expect(clear).toMatchObject({ lines: 2, clear: 'double', attack: 1, combo: 0, b2b: false })
    expect(ofType(ev, 'garbageCancelled')).toEqual([{ type: 'garbageCancelled', t: 1, lines: 1 }])
    expect(ofType(ev, 'attack')).toEqual([])
    expect(ofType(ev, 'garbageEntered')).toEqual([])
    expect(s.pendingGarbage).toEqual([])
  })
})

describe('garbage entry', () => {
  it('E-AC-45: enters only on a 0-line lock, oldest first, at most 8 rows, rest kept at the front', () => {
    const s = newGame({}, { garbage: true, seed: 1 })
    const ev = advance(s, [garbage(0, 5), garbage(0, 6)], 1)
    const [first, second] = ofType(ev, 'garbageQueued')
    expect(s.board.cells.every((c) => c === null)).toBe(true)
    const lock = advance(s, [press(1, 'hardDrop')], 2)
    expect(ofType(lock, 'garbageEntered')).toEqual([{ type: 'garbageEntered', t: 1, rows: 8 }])
    expect(s.pendingGarbage).toEqual([{ rows: 3, hole: second.hole, arrivedAt: 0 }])
    // The second batch went in last, so its 3 rows are at the bottom.
    for (let y = 0; y < 8; y++) {
      const row = s.board.cells.slice(y * 10, y * 10 + 10)
      const hole = y < 3 ? second.hole : first.hole
      expect(row.filter((c) => c === null), `row ${y}`).toHaveLength(1)
      expect(row[hole], `row ${y}`).toBeNull()
    }
    expect(s.stats).toMatchObject({ garbageReceived: 11, garbageEntered: 8 })
  })

  it('E-AC-33 and rule 17.4: a later batch that overflows keeps the earlier batch counted and reported before topOut', () => {
    const s = newGame({}, { garbage: true, seed: 1 })
    // Batch 1 lifts these cells from row 36 to row 39, so batch 2 (3 rows) overflows.
    fillCells(s, [[2, 36], [6, 36]])
    const ev = advance(s, [garbage(0, 3), garbage(0, 3), press(1, 'hardDrop')], 2)
    const lock = ev.filter((e) => e.type === 'garbageEntered' || e.type === 'topOut')
    expect(lock).toEqual([
      { type: 'garbageEntered', t: 1, rows: 3 },
      expect.objectContaining({ type: 'topOut', reason: 'garbageOut' }),
    ])
    expect(ofType(ev, 'topOut')[0].topOutCells).toEqual([
      { x: 2, y: 39 },
      { x: 6, y: 39 },
    ])
    expect(s.stats.garbageEntered).toBe(3)
    expect(s.pendingGarbage).toHaveLength(1)
  })

  it('E-AC-46: holes come from the garbage stream at arrival; seed 1 gives 1, 3, 7, 5, 7', () => {
    const s = newGame({}, { garbage: true, seed: 1 })
    const ev = advance(s, [1, 2, 3, 4, 5].map((i) => garbage(i, 1)), 6)
    expect(ofType(ev, 'garbageQueued').map((e) => e.hole)).toEqual([1, 3, 7, 5, 7])
    expect(s.pendingGarbage.map((b) => b.arrivedAt)).toEqual([1, 2, 3, 4, 5])
  })

  it('E-AC-47: garbage false ignores garbage; garbage true never changes the piece sequence', () => {
    const a = newGame()
    const b = newGame()
    advance(a, [], 100)
    advance(b, [garbage(10, 4), garbage(50, 20)], 100)
    expect(snapshot(b)).toBe(snapshot(a))

    const run = (withGarbage: boolean): PieceKind[] => {
      const s = newGame({}, { garbage: true, seed: 12345 })
      const kinds: PieceKind[] = []
      for (let i = 0; i < 20; i++) {
        const t = s.time
        const evs = withGarbage ? [garbage(t, 3), press(t, 'hardDrop'), release(t, 'hardDrop')] : [press(t, 'hardDrop'), release(t, 'hardDrop')]
        kinds.push(...ofType(advance(s, evs, t + 1), 'spawn').map((e) => e.kind))
        s.board.cells.fill(null)
      }
      return kinds
    }
    expect(run(true)).toEqual(run(false))
  })
})
