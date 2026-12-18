import { describe, it, expect } from 'vitest'
import { encodeBoard, forgetEncoded, BOARD_CODES } from './diff.ts'
import type { Board, BoardCell } from '../engine/types.ts'

function emptyBoard(): Board {
  return { width: 10, height: 40, cells: new Array<BoardCell>(400).fill(null) }
}

function deepFreeze<T extends object>(o: T): T {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v)
  return Object.freeze(o)
}

describe('encodeBoard', () => {
  it('has 400 codes', () => {
    expect(BOARD_CODES).toBe(400)
  })
  it('returns true on the first call, even for an empty board, then false', () => {
    const out = new Uint8Array(400)
    const b = emptyBoard()
    expect(encodeBoard(b, out, false)).toBe(true)
    expect(encodeBoard(b, out, false)).toBe(false)
  })
  it('writes slot + 1 and 0 for empty', () => {
    const b = emptyBoard()
    const kinds: BoardCell[] = ['Z', 'L', 'O', 'S', 'I', 'J', 'T', 'G']
    kinds.forEach((k, i) => (b.cells[i] = k))
    const out = new Uint8Array(400)
    encodeBoard(b, out, false)
    // slots 0..6 for Z..T, 8 for G; codes are slot + 1
    expect(Array.from(out.slice(0, 9))).toEqual([1, 2, 3, 4, 5, 6, 7, 9, 0])
  })
  it('reports any single changed cell', () => {
    const b = emptyBoard()
    const out = new Uint8Array(400)
    encodeBoard(b, out, false)
    for (const i of [0, 9, 199, 399]) {
      b.cells[i] = 'T'
      expect(encodeBoard(b, out, false)).toBe(true)
      expect(out[i]).toBe(7)
      expect(encodeBoard(b, out, false)).toBe(false)
      b.cells[i] = 'Z'
      expect(encodeBoard(b, out, false)).toBe(true)
      b.cells[i] = null
      expect(encodeBoard(b, out, false)).toBe(true)
    }
  })
  it('topped out recolours filled cells to slot 10 (code 11) and flags the change', () => {
    const b = emptyBoard()
    b.cells[5] = 'I'
    const out = new Uint8Array(400)
    encodeBoard(b, out, false)
    expect(encodeBoard(b, out, true)).toBe(true)
    expect(out[5]).toBe(11)
    expect(out[6]).toBe(0)
  })
  it('does not modify its input', () => {
    const b = emptyBoard()
    b.cells[3] = 'G'
    deepFreeze(b)
    const out = new Uint8Array(400)
    expect(() => encodeBoard(b, out, false)).not.toThrow()
    expect(out[3]).toBe(9)
  })
  it('forgetEncoded makes the next call report a change', () => {
    const b = emptyBoard()
    const out = new Uint8Array(400)
    encodeBoard(b, out, false)
    forgetEncoded(out)
    expect(encodeBoard(b, out, false)).toBe(true)
  })
})
