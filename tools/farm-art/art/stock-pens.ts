// The 3x3 pen, its trough and the marks over animals (specs/farm/stock.md rule 14, 14.6, 14.8).
import { art, assemble, blank, fill, put, rows, stamp, type Canvas } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const PEN = 48
const E = ''

/** Trodden straw, laid at (5, 15): thickest in the middle, never under the rails. */
const STRAW = [
  '....................by',
  '.........by',
  '....................yy',
  E,
  E,
  E,
  '.........................by.........by',
  '................yy',
  '..by....yy.............yy',
  '.........by.............yy..by..by',
  '....................yy......by..by',
  '..by...........yy.yy.yybyby...by',
  '.....by........yyy....yyy',
  '.......by.............yyyyy.by.byby',
  '.............yy.yy.....yy',
  'by..........yy...by............by....by',
  '...........................yy........by',
  '................yy.................by',
  '.........yy..................yy......by',
  '........................yy.by',
  '.....by',
  '...by...........by......yy',
  '.....by...by...........bby',
  '................................by',
  '...........................by',
  '..................by',
  '.............by',
]

/** Three pegged posts and two split rails across the pen, 14 px high, standing on row `foot`. */
function run(c: Canvas, foot: number): void {
  const top = foot - 13
  for (const y of [top + 3, top + 8]) ['D', 'b', 'd', 'D'].forEach((key, i) => fill(c, 1, y + i, PEN - 2, 1, key))
  for (const x of [0, 22, 44]) {
    fill(c, x, top, 4, 14, 'D')
    fill(c, x + 1, top + 1, 2, 12, 'b')
    fill(c, x + 2, top + 2, 1, 11, 'd')
    put(c, x + 1, top + 5, 'y')
    put(c, x + 1, top + 10, 'y')
  }
}

/** A side rail seen from above, running from the back posts to the front ones, with one joint. */
function side(c: Canvas, x: number): void {
  fill(c, x, 6, 4, 38, 'D')
  fill(c, x + 1, 6, 1, 38, 'b')
  fill(c, x + 2, 6, 1, 38, 'd')
  fill(c, x, 25, 4, 1, 'D')
}

function penBack(): string[] {
  const c = blank(PEN, PEN)
  stamp(c, 5, 15, STRAW)
  side(c, 1)
  side(c, 43)
  run(c, 14)
  return rows(c)
}

function penFront(): string[] {
  const c = blank(PEN, PEN)
  run(c, PEN - 1)
  return rows(c)
}

const TROUGH_EMPTY = art(T, T, [
  E,
  E,
  E,
  E,
  E,
  'kkkkkkkkkkkkkkkk',
  'kbbbbbbbbbbbbbdk',
  'kbkkkkkkkkkkkkdk',
  'kbkDDDDDDDDDDkdk',
  'kbkkkkkkkkkkkkdk',
  'kbbbbbbbbbbbbddk',
  'kddddddddddddddk',
  '.kkkkkkkkkkkkkk',
  '..kdk......kdk',
  '..kdk......kdk',
  '..kkk......kkk',
])

const FEED = ['..kk.kkk.kk', '.kyykyuykyuk', 'kyuylyyyuylyk', 'yyyuyylyyyuyk']

/** An empty bowl. */
const HUNGRY = art(T, T, [
  E,
  E,
  E,
  E,
  E,
  'kkkkkkkkkkkkkk',
  'kpkkkkkkkkkkpk',
  'kppkkkkkkkkpik',
  '.kpppppppppik',
  '.kppppppppiik',
  '..kppppppiik',
  '...kkiiiikk',
  '....kkkkkk',
  E,
  E,
  E,
])

/** A brush, bristles down. The paper edge keeps it apart from the pen's back rail, which has the same browns. */
const TEND = art(T, T, [
  E,
  E,
  '..ppppppppppp',
  '.pkkkkkkkkkkkp',
  'pkybbbbbbbbbdkp',
  'pkbbbbbbbbbddkp',
  '.pkkkkkkkkkkkp',
  '.pkpkpkpkpkpkp',
  '.pkpkpkpkpkpkp',
  '.pkpkpkpkpkpkp',
  '.pkpkpkpkpkpkp',
  '..ppppppppppp',
  E,
  E,
  E,
  E,
])

export const STOCK_PEN_ART: Readonly<Record<string, Drawing>> = {
  'pen.back': [penBack()],
  'pen.front': [penFront()],
  'trough.empty': [TROUGH_EMPTY],
  'trough.full': [assemble(T, T, [0, 0, TROUGH_EMPTY], [2, 4, FEED])],
  'mark.hungry': [HUNGRY],
  'mark.tend': [TEND],
}
