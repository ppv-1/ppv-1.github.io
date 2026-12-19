// Almanac icons (specs/farm/almanac.md rule 13): upgrades, weather, rarity markers, pings, falling drops, pennant, aura.
import { art, assemble, blank, fill, flipX, outline, put, rows, stamp } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16

/** Harvest basket: each level is wider, deeper and fuller. */
function basket(level: 1 | 2 | 3): string[] {
  const w = [8, 10, 12][level - 1]
  const h = [4, 5, 6][level - 1]
  const x0 = (T - 2 - w) / 2 + 1
  const top = 14 - h
  const c = blank(T, T)
  // Handle: an arch from rim to rim, with the produce in front of it.
  const rise = level + 4
  for (let y = top - rise + 1; y < top; y++) {
    put(c, x0 + 1, y, 'd')
    put(c, x0 + w - 2, y, 'd')
  }
  fill(c, x0 + 2, top - rise, w - 4, 1, 'd')
  const heap = [[[6, 1]], [[4, 1], [8, 1]], [[3, 1], [9, 1], [6, 3]]][level - 1]
  for (const [x, up] of heap) stamp(c, x, top - up - 1, ['.rr', 'rRRR', 'RRRR'])
  fill(c, x0 - 1, top, w + 2, 1, 'y')
  for (let y = top + 1; y < 14; y++) {
    const inset = y === 13 ? 1 : 0
    for (let x = x0 + inset; x < x0 + w - inset; x++) put(c, x, y, (x + y) % 2 === 0 ? 'b' : (x >> 1) % 2 === 0 ? 'y' : 'd')
  }
  return outline(rows(c))
}

/** Sluice gate: the board rises one step per level and more water runs out under it. */
function sluice(level: 1 | 2 | 3): string[] {
  const c = blank(T, T)
  const gap = [2, 5, 8][level - 1]
  const boardBottom = 13 - gap
  fill(c, 2, 1, 2, 13, 'b')
  fill(c, 12, 1, 2, 13, 'd')
  fill(c, 1, 3, 14, 1, 'b')
  // Lifting rod, then the board, then the water below it.
  fill(c, 7, 1, 2, 4, 'i')
  fill(c, 4, boardBottom - 5, 8, 5, 'y')
  for (const x of [6, 9]) fill(c, x, boardBottom - 5, 1, 5, 'd')
  fill(c, 4, boardBottom - 1, 8, 1, 'D')
  fill(c, 4, boardBottom, 8, gap, 'q')
  for (const x of [5, 8, 10]) fill(c, x, boardBottom, 1, gap - 1, 'a')
  fill(c, 3, 13, 10, 1, 'f')
  fill(c, 1, 14, 14, 1, 'a')
  return outline(rows(c))
}

const CLOUD = [
  '....ffff',
  '..fffffff.ff',
  '.fffffffffffi',
  'ffffffffffffii',
  'fffffffffiiiii',
  '.iiiiiiiiiiii',
]
const DARK_CLOUD = CLOUD.map((row) => row.replace(/f/g, 't').replace(/i/g, 'T'))

/** Eight arms, because six are not symmetric on pixels. */
const CRYSTAL = [
  '......QQ......',
  '.Q..Q.QQ.Q..Q.',
  '..Q..QaaQ..Q..',
  '...Q..aa..Q...',
  '.Q..Q.QQ.Q..Q.',
  '..Q..QqqQ..Q..',
  'QQaaQqffqQaaQQ',
  'QQaaQqffqQaaQQ',
  '..Q..QqqQ..Q..',
  '.Q..Q.QQ.Q..Q.',
  '...Q..aa..Q...',
  '..Q..QaaQ..Q..',
  '.Q..Q.QQ.Q..Q.',
  '......QQ......',
]

const SUN_DISC = ['..yyuu', '.yyuuuu', 'yyuuuuuu', 'yuuuuuuo', 'uuuuuuuo', 'uuuuuuoo', '.uuuuoo', '..uooo']

/** Eight short rays, loose from the disc, so a clear day never looks like the joined star of a bright one. */
const RAYS = [
  '.......oo',
  '.......oo',
  '..o..........o',
  '...o........o',
  '', '', '',
  'oo............oo',
  'oo............oo',
  '', '', '',
  '...o........o',
  '..o..........o',
  '.......oo',
  '.......oo',
]

const WEATHER: Readonly<Record<string, string[]>> = {
  clear: assemble(T, T, [0, 0, RAYS], [0, 0, outline(assemble(T, T, [4, 4, SUN_DISC]))]),
  rain: assemble(T, T, [0, 0, outline(assemble(T, T, [1, 1, CLOUD]))], [3, 9, ['q...q...q', 'q...q...q', 'q...q...q', '..Q...Q', '..Q...Q', '..Q...Q']]),
  // No lightning, ever: a storm is a dark cloud over dense, slanted rain.
  storm: assemble(T, T, [0, 0, outline(assemble(T, T, [1, 1, DARK_CLOUD]))], [1, 9, [
    '...QQ..QQ..QQ',
    '..QQ..QQ..QQ',
    '.QQ..QQ..QQ',
    '...qq..qq..qq',
    '..qq..qq..qq',
    '.qq..qq..qq',
  ]]),
  // A bright day: a sun that fills the icon with a crown of pointed rays.
  bright: outline((() => {
    const half = [
      '.......u',
      '.......u',
      '..u...uu',
      '..uu..uu',
      '...uuuuu',
      '...uuuyy',
      '..uuuypp',
      'uuuuyppp',
    ]
    const top = half.map((row) => row + flipX([row])[0])
    return [...top, ...top.slice().reverse()]
  })()),
  frost: assemble(T, T, [1, 1, CRYSTAL]),
  snow: outline(assemble(T, T, [1, 1, CLOUD], [2, 10, ['nn........nn', 'nn........nn']], [7, 12, ['nn', 'nn']])),
}

/** Pips are 2 x 2. Shape and pip count both name the rarity; the marker sits in the lower left corner. */
const MARKERS: Readonly<Record<string, readonly string[]>> = {
  rare: ['.kkkk', 'kqqqqk', 'kqnnqk', 'kqnnqk', 'kqqqqk', '.kkkk'],
  epic: ['..kkkkk', '.kmmmmmk', 'kmnnmnnmk', 'kmnnmnnmk', '.kmmmmmk', '..kkkkk'],
  legendary: ['....kk', '...kuuk', '..kukkuk', '.kuukkuuk', '.kuuuuuuk', 'kukkuukkuk', 'kukkuukkuk', 'kuuuuuuuuk', '.kkkkkkkk'],
  mythic: ['....kk', '...kRRk', '..kRnnRk', '.kRRnnRRk', 'kRnnRRnnRk', 'kRnnRRnnRk', '.kRRnnRRk', '..kRnnRk', '...kRRk', '....kk'],
}

/** Soft ring without alpha: a broken circle of light pixels, one tile wide. */
const AURA_QUARTER = [
  '.....v.v',
  '...v..n.',
  '..n.v...',
  '.v......',
  '..v.....',
  'v.......',
  '.n......',
  'v.......',
]
const AURA_TOP = AURA_QUARTER.map((row) => row + flipX([row])[0])

export const ICON_ART: Readonly<Record<string, Drawing>> = {
  'icon.basket.1': [basket(1)],
  'icon.basket.2': [basket(2)],
  'icon.basket.3': [basket(3)],
  'icon.sluice.1': [sluice(1)],
  'icon.sluice.2': [sluice(2)],
  'icon.sluice.3': [sluice(3)],
  ...Object.fromEntries(Object.entries(WEATHER).map(([w, lines]) => [`icon.weather.${w}`, [lines]])),
  'icon.pennant': [outline(assemble(T, T, [3, 1, ['uu', ...new Array<string>(13).fill('bd')]], [5, 2, [
    'RRR',
    'RRRRRR',
    'rrrrrrrrr',
    'RRRRRRRRRR',
    'rrrrrrrrr',
    'RRRRRR',
    'RRR',
  ]]))],
  ...Object.fromEntries(Object.entries(MARKERS).map(([r, part]) => [`rarity.${r}`, [assemble(T, T, [0, T - part.length, part])]])),
  // Look: an eye over a point that touches the marked tile.
  'ping.look': [outline(art(T, T, [
    '',
    '....pppppppp',
    '..ppppppppppii',
    '.pppppqqqqppppi',
    '.ppppqqkkqqpppi',
    '.ppppqqkkqqpppi',
    '.pppppqqqqppppi',
    '..ppppppppppii',
    '....ppppppii',
    '.....uuuuuu',
    '......uuuu',
    '......uuuu',
    '.......uu',
    '.......uu',
    '',
    '',
  ]))],
  // Cheer: a speech bubble with a burst in it.
  'ping.cheer': [outline(art(T, T, [
    '',
    '..pppppppppppp',
    '.ppppppuupppppi',
    '.ppoppppppppopi',
    '.pppoppuuppoppi',
    '.ppppppuupppppi',
    '.puuppuuuuppuui',
    '.puuppuuuuppuui',
    '.ppppppuupppppi',
    '.pppoppuuppoppi',
    '.ppoppppppppopi',
    '..iiiiiiiiiiii',
    '....ppi',
    '....pi',
    '....i',
    '',
  ]))],
  'fx.rain': [art(T, T, [
    '...f', '...f', '..a.......f', '..a.......f', '..a......a', '.........a', '.........a', '',
    '', '......f', '......f.......f', '.....a........f', '.....a.......a', '.....a.......a', '.............a', '',
  ])],
  'fx.snow': [art(T, T, [
    '', '..n', '.nfn......n', '..n', '', '', '.........n', '........nnn', '.........n', '...n', '', '', '.....n......n', '...........nfn', '............n', '',
  ])],
  'highlight.aura': [[...AURA_TOP, ...AURA_TOP.slice().reverse()]],
}
