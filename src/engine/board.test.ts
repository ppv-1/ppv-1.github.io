import { describe, expect, it } from 'vitest'
import {
  clearFullRows,
  collides,
  createBoard,
  dropDistance,
  garbageRow,
  hashBoard,
  insertGarbageRows,
  overflowCells,
} from './board.ts'
import type { Board, BoardCell, CellKind } from './types.ts'

function setRow(board: Board, y: number, row: readonly BoardCell[]): void {
  for (let x = 0; x < 10; x++) board.cells[y * 10 + x] = row[x]
}

function getRow(board: Board, y: number): BoardCell[] {
  return board.cells.slice(y * 10, y * 10 + 10)
}

describe('board', () => {
  it('collision counts walls, floor, ceiling and filled cells', () => {
    const b = createBoard()
    expect(collides(b, 'T', 0, 4, 0)).toBe(false)
    expect(collides(b, 'T', 0, 0, 5)).toBe(true) // cell at x -1
    expect(collides(b, 'T', 0, 9, 5)).toBe(true) // cell at x 10
    expect(collides(b, 'T', 2, 4, 0)).toBe(true) // cell at y -1
    expect(collides(b, 'T', 0, 4, 39)).toBe(true) // cell at y 40
    b.cells[5 * 10 + 4] = 'G'
    expect(collides(b, 'T', 0, 4, 5)).toBe(true)
  })

  it('drop distance lands on the floor or the stack', () => {
    const b = createBoard()
    expect(dropDistance(b, { kind: 'T', rotation: 0, x: 4, y: 19 })).toBe(19)
    b.cells[3 * 10 + 4] = 'G'
    expect(dropDistance(b, { kind: 'T', rotation: 0, x: 4, y: 19 })).toBe(15)
  })

  it('E-AC-31: removing rows 0 and 2 moves row 1 to 0 and row 3 to 1', () => {
    const b = createBoard()
    const full: BoardCell[] = new Array<BoardCell>(10).fill('G')
    setRow(b, 0, full)
    setRow(b, 2, full)
    b.cells[1 * 10 + 3] = 'T'
    b.cells[3 * 10 + 7] = 'L'
    const rows: number[] = []
    const kinds: CellKind[][] = []
    expect(clearFullRows(b, rows, kinds)).toBe(2)
    expect(rows).toEqual([0, 2])
    expect(b.cells[0 * 10 + 3]).toBe('T')
    expect(b.cells[1 * 10 + 7]).toBe('L')
    expect(b.cells.filter((c) => c !== null)).toHaveLength(2)
  })

  it('E-AC-59: removed rows are reported with their 10 kinds', () => {
    const b = createBoard()
    const row: CellKind[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T', 'G', 'G', 'I']
    setRow(b, 0, row)
    setRow(b, 2, row)
    const rows: number[] = []
    const kinds: CellKind[][] = []
    clearFullRows(b, rows, kinds)
    expect(rows).toEqual([0, 2])
    expect(kinds).toEqual([row, row])
    expect(kinds[0]).toHaveLength(10)
  })

  it('E-AC-46: a garbage row has exactly one hole at the given column', () => {
    for (let hole = 0; hole < 10; hole++) {
      const row = garbageRow(hole)
      expect(row).toHaveLength(10)
      expect(row.filter((c) => c === null)).toHaveLength(1)
      expect(row[hole]).toBeNull()
      expect(row.filter((c) => c === 'G')).toHaveLength(9)
    }
  })

  it('inserting garbage moves rows up and fills the bottom with the batch hole', () => {
    const b = createBoard()
    b.cells[0 * 10 + 2] = 'S'
    insertGarbageRows(b, 3, 6)
    expect(b.cells[3 * 10 + 2]).toBe('S')
    for (let y = 0; y < 3; y++) expect(getRow(b, y)).toEqual(garbageRow(6))
  })

  it('overflow cells are the filled cells in the top n rows, sorted by y then x', () => {
    const b = createBoard()
    b.cells[39 * 10 + 1] = 'G'
    b.cells[38 * 10 + 5] = 'T'
    b.cells[38 * 10 + 2] = 'T'
    b.cells[36 * 10 + 0] = 'T'
    expect(overflowCells(b, 2)).toEqual([
      { x: 2, y: 38 },
      { x: 5, y: 38 },
      { x: 1, y: 39 },
    ])
    expect(overflowCells(b, 1)).toEqual([{ x: 1, y: 39 }])
  })

  it('E-AC-56: hash reference vectors', () => {
    const b = createBoard()
    expect(hashBoard(b)).toBe('ec3e6705')
    setRow(b, 0, new Array<BoardCell>(10).fill('G'))
    expect(hashBoard(b)).toBe('380bdde5')
  })
})
