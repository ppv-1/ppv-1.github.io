import { describe, expect, it } from 'vitest'
import { advance, createGame, getGhost, getPieceCells } from './index.ts'
import { rngInt, rngOutput, rngStep } from './rng.ts'
import { fillCells, fillRow, garbage, newGame, ofType, press, release, setActive, snapshot } from './test-helpers.ts'
import type { PieceKind } from './types.ts'

describe('create and spawn', () => {
  it('E-AC-3: seed 0 starts with S at (4, 19) and queue O I J T Z', () => {
    const s = newGame()
    expect(s.active).toMatchObject({ kind: 'S', x: 4, y: 19, rotation: 0 })
    expect(s.queue.slice(0, 5)).toEqual(['O', 'I', 'J', 'T', 'Z'])
    expect(s.time).toBe(0)
  })

  it('rejects out-of-range configs with RangeError', () => {
    const h = { das: 133, arr: 10, sdf: 20 }
    expect(() => createGame({ seed: -1, lineGoal: null, garbage: false, handling: h })).toThrow(RangeError)
    expect(() => createGame({ seed: 2 ** 32, lineGoal: null, garbage: false, handling: h })).toThrow(RangeError)
    expect(() => createGame({ seed: 1.5, lineGoal: null, garbage: false, handling: h })).toThrow(RangeError)
    expect(() => createGame({ seed: 0, lineGoal: 0, garbage: false, handling: h })).toThrow(RangeError)
    expect(() => createGame({ seed: 0, lineGoal: 1001, garbage: false, handling: h })).toThrow(RangeError)
    expect(() => createGame({ seed: 0, lineGoal: 40, garbage: false, handling: { ...h, das: 501 } })).toThrow(RangeError)
    expect(() => createGame({ seed: 0, lineGoal: 40, garbage: false, handling: { ...h, arr: 201 } })).toThrow(RangeError)
    expect(() => createGame({ seed: 0, lineGoal: 40, garbage: false, handling: { ...h, sdf: 0 } })).toThrow(RangeError)
    expect(() => createGame({ seed: 0, lineGoal: 40, garbage: false, handling: { ...h, sdf: 41 } })).toThrow(RangeError)
    expect(() => createGame({ seed: 2 ** 32 - 1, lineGoal: 1000, garbage: true, handling: { das: 0, arr: 0, sdf: 'instant' } })).not.toThrow()
  })

  it('E-AC-4: spawn falls back to row 20, and blocks out when both rows collide', () => {
    const s = newGame()
    fillCells(s, [[4, 19]])
    const ev = advance(s, [press(0, 'hold')], 1) // spawns queue[0] = O
    expect(ofType(ev, 'spawn')[0]).toMatchObject({ kind: 'O', fromHold: false })
    expect(s.active).toMatchObject({ kind: 'O', x: 4, y: 20 })

    const b = newGame()
    fillCells(b, [[4, 19], [4, 20]])
    advance(b, [press(0, 'hold')], 1)
    expect(b.toppedOut).toBe(true)
    expect(b.topOutReason).toBe('blockOut')
    expect(b.active).toBeNull()
  })

  it('E-AC-60: blockOut lists the overlapping spawn cells', () => {
    const want: Record<PieceKind, [number, number][]> = {
      I: [[4, 19]],
      J: [[4, 19]],
      L: [[4, 19]],
      O: [[4, 19], [4, 20]],
      S: [[4, 19], [4, 20]],
      T: [[4, 19], [4, 20]],
      Z: [[4, 19], [4, 20]],
    }
    for (const kind of Object.keys(want) as PieceKind[]) {
      const s = newGame()
      s.queue[0] = kind
      fillCells(s, [[4, 19], [4, 20]])
      const ev = advance(s, [press(0, 'hold')], 1)
      const top = ofType(ev, 'topOut')
      expect(top).toHaveLength(1)
      expect(top[0].reason).toBe('blockOut')
      expect(top[0].topOutCells.map((c) => [c.x, c.y]), kind).toEqual(want[kind])
    }
  })

  it('E-AC-8: the preview always shows the next 5 pieces to spawn', () => {
    const s = newGame()
    const previews: PieceKind[][] = []
    const spawned: PieceKind[] = []
    for (let i = 0; i < 30; i++) {
      expect(s.queue.length).toBeGreaterThanOrEqual(5)
      previews.push(s.queue.slice(0, 5))
      const ev = advance(s, [press(s.time, 'hardDrop'), release(s.time, 'hardDrop')], s.time + 1)
      spawned.push(...ofType(ev, 'spawn').map((e) => e.kind))
      s.board.cells.fill(null) // keep the stack low; only the queue is under test
    }
    for (let i = 0; i + 5 <= spawned.length; i++) expect(spawned.slice(i, i + 5)).toEqual(previews[i])
  })
})

describe('movement, gravity, hard drop, hold', () => {
  it('E-AC-15: moveLeft shifts 1 at the press time; against a wall nothing happens', () => {
    const s = newGame()
    const ev = advance(s, [press(5, 'moveLeft')], 6)
    expect(s.active?.x).toBe(3)
    expect(ofType(ev, 'shift')).toEqual([{ type: 'shift', t: 5, dx: -1 }])

    const w = newGame()
    setActive(w, 'T', 0, 1, 19)
    const ev2 = advance(w, [press(0, 'moveLeft')], 1)
    expect(w.active?.x).toBe(1)
    expect(ofType(ev2, 'shift')).toEqual([])
  })

  it('E-AC-22: a spawned T falls one row per 1000 ms', () => {
    const s = newGame()
    setActive(s, 'T', 0, 4, 19)
    advance(s, [], 999)
    expect(s.active?.y).toBe(19)
    advance(s, [], 1000)
    expect(s.active?.y).toBe(18)
    advance(s, [], 2000)
    expect(s.active?.y).toBe(17)
  })

  it('E-AC-24: hard drop locks at the ghost position at the press time', () => {
    const s = newGame()
    const ghost = getGhost(s)
    expect(ghost).not.toBeNull()
    const ev = advance(s, [press(7, 'hardDrop')], 8)
    const hd = ofType(ev, 'hardDrop')[0]
    expect(hd).toMatchObject({ t: 7, distance: 19 })
    const lock = ofType(ev, 'lock')[0]
    expect(lock.t).toBe(7)
    expect(lock.cells).toEqual(getPieceCells(ghost as NonNullable<typeof ghost>))
    expect(s.stats.piecesPlaced).toBe(1)
    expect(ofType(ev, 'spawn')[0]).toMatchObject({ t: 7, kind: 'O' })
  })

  it('E-AC-25: getGhost equals the hard-drop landing for 100 seeded positions', () => {
    let rng = 42
    const rand = (n: number): number => {
      rng = rngStep(rng)
      return rngInt(rngOutput(rng), n)
    }
    const kinds: PieceKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T']
    let checked = 0
    while (checked < 100) {
      const s = newGame()
      for (let i = 0; i < 120; i++) s.board.cells[rand(200)] = 'G'
      const p = setActive(s, kinds[rand(7)], rand(4) as 0 | 1 | 2 | 3, rand(10), 20 + rand(15))
      if (getPieceCells(p).some((c) => c.x < 0 || c.x > 9 || c.y < 0 || c.y > 39)) continue
      const ghost = getGhost(s)
      const ev = advance(s, [press(0, 'hardDrop')], 1)
      expect(ofType(ev, 'lock')[0].cells).toEqual(getPieceCells(ghost as NonNullable<typeof ghost>))
      checked++
    }
  })

  it('E-AC-26: hold takes queue[0], is once per piece, and returns pieces in state 0 at spawn', () => {
    const s = newGame()
    advance(s, [press(0, 'rotateCW'), press(0, 'moveLeft')], 1)
    expect(s.active).toMatchObject({ kind: 'S', rotation: 1 })
    let ev = advance(s, [press(1, 'hold')], 2)
    expect(ofType(ev, 'hold')).toEqual([{ type: 'hold', t: 1, held: 'S' }])
    expect(s.active).toMatchObject({ kind: 'O', x: 4, y: 19, rotation: 0 })
    expect(s.hold).toBe('S')
    expect(s.holdUsed).toBe(true)
    ev = advance(s, [release(2, 'hold'), press(2, 'hold')], 3)
    expect(ev).toEqual([])
    expect(s.active?.kind).toBe('O')
    advance(s, [release(3, 'hold'), press(3, 'hardDrop')], 4)
    expect(s.holdUsed).toBe(false)
    expect(s.active?.kind).toBe('I')
    ev = advance(s, [press(4, 'hold')], 5)
    expect(ofType(ev, 'spawn')[0]).toMatchObject({ kind: 'S', fromHold: true })
    expect(s.active).toMatchObject({ kind: 'S', x: 4, y: 19, rotation: 0 })
    expect(s.hold).toBe('I')
  })
})

describe('top-out and validation', () => {
  it('E-AC-32 and E-AC-60: a lock entirely in rows >= 20 tops out lockOut with the 4 cells', () => {
    const s = newGame()
    fillCells(s, [[3, 19], [4, 19], [5, 19]])
    setActive(s, 'T', 0, 4, 30)
    const ev = advance(s, [press(0, 'hardDrop')], 1)
    expect(s.toppedOut).toBe(true)
    expect(s.topOutReason).toBe('lockOut')
    expect(ofType(ev, 'topOut')[0].topOutCells).toEqual([
      { x: 3, y: 20 },
      { x: 4, y: 20 },
      { x: 5, y: 20 },
      { x: 4, y: 21 },
    ])
  })

  it('E-AC-33 and E-AC-60: garbage pushing cells past row 39 tops out garbageOut; later events are ignored', () => {
    const s = newGame({}, { garbage: true })
    fillCells(s, [[0, 39], [7, 37], [2, 36]])
    const ev = advance(s, [garbage(0, 3), press(1, 'hardDrop')], 2)
    expect(s.toppedOut).toBe(true)
    expect(s.topOutReason).toBe('garbageOut')
    expect(ofType(ev, 'topOut')[0].topOutCells).toEqual([
      { x: 7, y: 37 },
      { x: 0, y: 39 },
    ])
    const before = snapshot(s)
    const later = advance(s, [press(5, 'moveLeft'), garbage(6, 2)], 5000)
    expect(later).toEqual([])
    expect(s.time).toBe(5000)
    expect({ ...JSON.parse(snapshot(s)), time: 2 }).toEqual(JSON.parse(before))
  })

  it('E-AC-55: invalid event logs throw RangeError and leave the state unchanged', () => {
    const s = newGame()
    advance(s, [], 10)
    const before = snapshot(s)
    const bad: [Parameters<typeof advance>[1], number][] = [
      [[press(12, 'moveLeft'), press(11, 'moveRight')], 20],
      [[press(9, 'moveLeft')], 20],
      [[press(20, 'moveLeft')], 20],
      [[press(10.5, 'moveLeft')], 20],
      [[], 9],
      [[garbage(10, 0)], 20],
      [[garbage(10, 21)], 20],
    ]
    for (const [events, until] of bad) {
      expect(() => advance(s, events, until)).toThrow(RangeError)
      expect(snapshot(s)).toBe(before)
    }
  })

  it('advances with no events and never changes the time past untilMs', () => {
    const s = newGame()
    expect(advance(s, [], 0)).toEqual([])
    advance(s, [], 250)
    expect(s.time).toBe(250)
  })

  it('row clear through a lock (E-AC-31, engine level)', () => {
    const s = newGame()
    fillRow(s, 0, [9])
    fillRow(s, 2, [9])
    fillCells(s, [[0, 1], [0, 3]], 'T')
    setActive(s, 'I', 1, 8, 10) // vertical I in column 9
    const ev = advance(s, [press(0, 'hardDrop')], 1)
    expect(ofType(ev, 'lineClear')[0].rows).toEqual([0, 2])
    expect(s.board.cells[0 * 10 + 0]).toBe('T')
    expect(s.board.cells[0 * 10 + 9]).toBe('I')
    expect(s.board.cells[1 * 10 + 0]).toBe('T')
    expect(s.board.cells[1 * 10 + 9]).toBe('I')
  })
})
