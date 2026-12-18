// The "tet" wordmark (ui.md rule 16.4): each letter is built from four-square pieces in the mino colours.
// Our own drawing; the text "tet" stays in the heading for assistive technology.

type Cell = readonly [x: number, y: number]

interface Piece {
  token: string
  cells: readonly Cell[]
}

// A "t" is a T piece on an I piece; an "e" is two L-shaped pieces over a J. Grid is 12 x 6 squares.
const T_LETTER: readonly Piece[] = [
  { token: '--mino-t', cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  { token: '--mino-i', cells: [[1, 2], [1, 3], [1, 4], [1, 5]] },
]
const E_LETTER: readonly Piece[] = [
  { token: '--mino-l', cells: [[0, 1], [1, 1], [2, 1], [0, 2]] },
  { token: '--mino-s', cells: [[2, 2], [2, 3], [1, 3], [0, 3]] },
  { token: '--mino-j', cells: [[0, 4], [0, 5], [1, 5], [2, 5]] },
]
const LETTERS: readonly (readonly [offset: number, pieces: readonly Piece[]])[] = [
  [0, T_LETTER],
  [4, E_LETTER],
  [8, T_LETTER],
]
const UNIT = 10 // one square plus the seam, in viewBox units
const SQUARE = 9

export function Wordmark() {
  return (
    <svg className="wordmark-art" viewBox={`0 0 ${11 * UNIT + SQUARE} ${5 * UNIT + SQUARE}`} aria-hidden="true" focusable="false">
      {LETTERS.flatMap(([offset, pieces], li) =>
        pieces.flatMap((piece, pi) =>
          piece.cells.map(([x, y], ci) => (
            <rect key={`${li}-${pi}-${ci}`} x={(offset + x) * UNIT} y={y * UNIT} width={SQUARE} height={SQUARE} style={{ fill: `var(${piece.token})` }} />
          )),
        ),
      )}
    </svg>
  )
}
