// Animal crates and products, both composts, rail fence, field gate and paving slab, with their icons
// (specs/farm/stock.md rule 14, variant A "Field Guide"; crates from B "Market Stamp" with A's animals).
import { art, assemble, blank, flipX, put, rows } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const E = ''

/** One worn slab. */
const PAVER = art(T, T, [
  '.TTTTTTTTTTTTTT',
  'TiiiiiiiiitiiitT',
  'TiiiiitiiitiiitT',
  'TiiiiiiiitiiittT',
  'TiiiiiiiitiiiitT',
  'TiiiiiiitiiititT',
  'TiiiiiiittiiiitT',
  'TiiiiiititiiittT',
  'TiiitiiiiiitiitT',
  'TiiiiitiiiiititT',
  'TitiiiiiiiiiiitT',
  'TiiiitiiiiiiiitT',
  'TiiiiiiiiiiiiitT',
  'TiiiiiiiiiitiitT',
  'TttttttttttttttT',
  '.TTTTTTTTTTTTTT',
])

/** Loose dark flecks between short, level straw bits: ink alone vanishes on wet soil. */
const COMPOST_RICH = art(T, T, [
  E,
  '..kyy.kk',
  '..........kyy',
  E,
  '.kk.ky.......kk',
  '..kk',
  '.kyyk.....kk',
  '......kk..yy',
  '.....kk',
  '.yy...kk....kk',
  '..kk.kkk....kk',
  '....kyy',
  '..........k.kyy',
  '.yy...kk',
  '......kyy',
  E,
])

/** The tied sack, in compost colours; the feed mix is the same sack one step lighter. */
const SACK = art(T, T, [
  E,
  '....kk..kk',
  '...kbbkkbbk',
  '....kbDDbk',
  '....kkkkkk',
  '...kbbbbbDk',
  '..kbbbbbbbDk',
  '.kbbbbbbbbbDk',
  '.kbbbbbbbbbDk',
  '.kbbbbbbbbDDk',
  '.kbbbbbbbbDDk',
  '.kbbbbbbbDDDk',
  '..kbbbbbDDDk',
  '...kkkkkkkk',
  E,
  E,
])

const ITEM_PAVER = art(T, T, [
  E,
  '.kkkkkkkkkkkkkk',
  '.kiiiitiiitiiik',
  '.kiiiiiiitiiitk',
  '.kiiiiiiitiiiik',
  '.kiiiiiitiiitik',
  '.kiiiiiittiiiik',
  '.kiiiiititiiitk',
  '.kiitiiiiiitiik',
  '.kiiiitiiiiitik',
  '.ktiiiiiiiiiiik',
  '.kiiitiiiiiiiik',
  '.kiiiiiiiiiiiik',
  '.kiiiiiiiiitiik',
  '.kkkkkkkkkkkkkk',
  E,
])

const QUIBBIN_EGG = art(T, T, [
  E,
  E,
  '.....kkkkkk',
  '....knnnnnnk',
  '....knnnnmmk',
  '...knnmmnpppk',
  '...knnnnppppk',
  '...knnnpppmmk',
  '...kmmppppppk',
  '...knppppppyk',
  '...kppppmmyyk',
  '...kpppppyyyk',
  '....kmmpyyyk',
  '....kppyyyyk',
  '.....kkkkkk',
  E,
])

const FENNOCK_FLOSS = art(T, T, [
  E,
  E,
  E,
  '...kkk....kkk',
  '..kpookkkkppok',
  '.kpooppuuppoopk',
  '.kooppouupooppk',
  '.koppoouuooppok',
  '.kppoopuuoppook',
  '.kpooppuuppoopk',
  '.kooppouupooppk',
  '..kppokkkkoppk',
  '...kkk....kkk',
  E,
  E,
  E,
])

const LUMBREL_CREAM = art(T, T, [
  E,
  '....kkkkkkkk',
  '...knnnnnnnnk',
  '..kknpppppnnkk',
  '..kikkkkkkkkikk',
  '...kiiiiiittkkik',
  '..kiiiiiiitttkik',
  '.kiiiiiiiittttkk',
  '.kiiiiiiiitttTk',
  '.kiiiiiiiitttTk',
  '.kiiiiiiittttTk',
  '..kiiiitttttTk',
  '...kttttttTTk',
  '....kkkkkkkk',
  E,
  E,
])

/** Four short strokes round the crop and one above it, all slanted the same way: a shape, not only a colour. */
const COMPOST_QUICK = art(T, T, [
  E,
  '...yk......yk',
  '..yyk.....yyk',
  '..yk..yk..yk',
  '.yyk.yyk.yyk',
  '.kk..yk..kk',
  '....yyk',
  '....kk',
  E,
  E,
  '...yk......yk',
  '..yyk.....yyk',
  '..yk......yk',
  '.yyk.....yyk',
  '.kk......kk',
  E,
])

/** Light plank frame round a paper label of 10 x 7 px at (3, 5). */
const CRATE = art(T, T, [
  E,
  '.kkkkkkkkkkkkkk',
  'kyyyyyyyyyyyyybk',
  'kybbbbbbbbbbbbdk',
  'kbkkkkkkkkkkkkdk',
  'kbkppppppppppkdk',
  'kbkppppppppppkdk',
  'kbkppppppppppkdk',
  'kbkppppppppppkdk',
  'kbkppppppppppkdk',
  'kbkppppppppppkdk',
  'kbkppppppppppkdk',
  'kbkkkkkkkkkkkkdk',
  'kbbbbbbbbbbbbddk',
  '.kkkkkkkkkkkkkk',
  E,
])

/** Ball and curled plume. */
const LABEL_QUIBBIN = [
  '.mmm......',
  'mm.mkkk...',
  'm..kyyyk..',
  '..kyybyyk.',
  '..uyyyybk.',
  '..kybyyyk.',
  '...kokok..',
]

/** Long low bar and ringed mane. */
const LABEL_FENNOCK = [
  '...ooo....',
  '.kopopo...',
  'kikopopokk',
  'iikopopoik',
  'tkkpopoptk',
  '...popokkk',
  '...k.k.k.k',
]

/** Wide block, horn slab at the brow, moss on the back. */
const LABEL_LUMBREL = [
  '...glglgl.',
  '..glglglgk',
  'yyyyyggbbk',
  'kkkkkbbbdk',
  'kbkbbbbbdk',
  '.bbbbbbddk',
  '..dd...dd.',
]

/** `tuft` pokes over the lid at column `x`: it gives each crate an outline of its own (SK-AC-46). */
const crate = (label: readonly string[], x: number, tuft: string): string[] => assemble(T, T, [0, 0, CRATE], [3, 5, label], [x, 0, [tuft]])

/** Post of the pen's fence: 4 px wide, 14 px high, two straw pegs. */
const POST = ['DDDD', 'DbbD', 'DbdD', 'DbdD', 'DbdD', 'DydD', 'DbdD', 'DbdD', 'DbdD', 'DbdD', 'DydD', 'DbdD', 'DbdD', 'DDDD']
/** The same post for the gate, 1 px narrower: 16 px less the 10 px that must stay free leaves 3 px a side. */
const GATE_POST = POST.map((row) => row.slice(0, 2) + 'D')

/** A split rail along the row: dark edges, bark-light above bark-mid. */
const rail = (w: number): string[] => ['D', 'b', 'd', 'D'].map((k) => k.repeat(w))

const ITEM_RAIL_FENCE = art(T, T, [
  E,
  '......kkkk',
  '......kbdk',
  '......kbdk',
  'kkkkkkkbdkkkkkkk',
  'kbbbbbkydkbbbbbk',
  'kdddddkbdkdddddk',
  'kkkkkkkbdkkkkkkk',
  '......kbdk',
  'kkkkkkkbdkkkkkkk',
  'kbbbbbkydkbbbbbk',
  'kdddddkbdkdddddk',
  'kkkkkkkbdkkkkkkk',
  '......kbdk',
  '......kkkk',
  E,
])

const ITEM_FIELD_GATE = art(T, T, [
  E,
  'kkk..........kkk',
  'kbk..........kbk',
  'kbkkkkkkkkkkkkbk',
  'kykbbbbbbbbyykyk',
  'kbkdddddddyybkbk',
  'kbkkkkkkkyybkkbk',
  'kbk....kyybk.kbk',
  'kbk...kyybk..kbk',
  'kbk..kyybk...kbk',
  'kbkkkyybkkkkkkbk',
  'kykbyybbbbbbbkyk',
  'kbkyybdddddddkbk',
  'kbkkkkkkkkkkkkbk',
  'kbk..........kbk',
  'kkk..........kkk',
])

const FENCE_POST = assemble(T, T, [6, 2, POST])
const FENCE_E = assemble(T, T, [10, 5, rail(6)], [10, 10, rail(6)])
/** Running away from the viewer the rails lie behind the posts, as at the sides of the pen: the arm fills the gap between two posts. */
const FENCE_N = assemble(T, T, [6, 0, ['DbdD', 'DbdD']])
const FENCE_S = assemble(T, T, [6, 14, ['DbdD', 'DbdD']])

/** Two posts and a leaf of two rails under one diagonal brace. */
const GATE_H_CLOSED = assemble(T, T, [3, 5, rail(10)], [3, 10, rail(10)], [3, 5, brace().slice(0, 9)], [0, 2, GATE_POST], [13, 2, GATE_POST])

function brace(): string[] {
  const c = blank(10, 10)
  for (let y = 0; y < 10; y++) for (const [dx, k] of [[-1, 'D'], [0, 'y'], [1, 'b'], [2, 'D']] as const) put(c, 9 - y + dx, y, k)
  return rows(c)
}

/** The leaf seen on its edge: a pale board with its two rails as bosses. */
const LEAF_EDGE = ['DDD', 'byD', 'byD', 'byD', 'byD', 'DDD', 'yyD', 'DDD', 'byD', 'byD', 'byD', 'DDD', 'yyD', 'DDD', 'byD', 'DDD']

/** The leaf is folded against the left post, seen on its edge. */
const GATE_H_OPEN = assemble(T, T, [0, 2, GATE_POST], [13, 2, GATE_POST], [0, 0, LEAF_EDGE])

/** In a run away from the viewer the posts show their tops and the leaf lies between the two rails. */
const GATE_V_CLOSED = assemble(T, T, [4, 3, Array<string>(10).fill('Db....dD')], [3, 3, brace()], [2, 0, ['DDDDDDDDDDDD', 'DybbbbbbbbyD', 'DDDDDDDDDDDD']], [2, 13, ['DDDDDDDDDDDD', 'DybbbbbbbbyD', 'DDDDDDDDDDDD']])
const GATE_V_OPEN = assemble(T, T, [2, 0, ['DDDDDDDDDDDDDD', 'DyyyyyyyyyyyyD', 'DDDDDDDDDDDDDD']], [2, 13, ['DDDDDDDDDDDD', 'DybbbbbbbbyD', 'DDDDDDDDDDDD']])

/** The pen's own fence, cut down to one bay. */
const ITEM_PEN = art(T, T, [
  E,
  E,
  'kkkk........kkkk',
  'kbdk........kbdk',
  'kbdkkkkkkkkkkbdk',
  'kbdkbbbbbbbbkbdk',
  'kbdkddddddddkbdk',
  'kbdkkkkkkkkkkbdk',
  'kbdk........kbdk',
  'kbdkkkkkkkkkkbdk',
  'kbdkbbbbbbbbkbdk',
  'kbdkddddddddkbdk',
  'kbdkkkkkkkkkkbdk',
  'kbdk........kbdk',
  'kkkk........kkkk',
  E,
])

const GRAIN = ['.u..o', 'uyu.oo', '.u.l.o', '..lll']
const SPRIG = ['..l.l', '.lvlvl', '..lll', '...G']
const QUICK_STROKE = ['..lk', '.llk', '.llk', '.llk', '.llk', '.ll', '.kk']

export const STOCK_ITEM_ART: Readonly<Record<string, Drawing>> = {
  'railFence.post': [FENCE_POST],
  'railFence.n': [FENCE_N],
  'railFence.e': [FENCE_E],
  'railFence.s': [FENCE_S],
  'railFence.w': [flipX(FENCE_E)],
  'fieldGate.h.closed': [GATE_H_CLOSED],
  'fieldGate.h.open': [GATE_H_OPEN],
  'fieldGate.v.closed': [GATE_V_CLOSED],
  'fieldGate.v.open': [GATE_V_OPEN],
  paver: [PAVER],
  'soil.compost.rich': [COMPOST_RICH],
  'soil.compost.quick': [COMPOST_QUICK],
  'item.quibbinCrate': [crate(LABEL_QUIBBIN, 3, 'mmm')],
  'item.fennockCrate': [crate(LABEL_FENNOCK, 5, 'opopo')],
  'item.lumbrelCrate': [crate(LABEL_LUMBREL, 8, 'lglgl')],
  'item.pen': [ITEM_PEN],
  'item.feedMix': [assemble(T, T, [0, 0, SACK.map((row) => row.replaceAll('b', 'y').replaceAll('D', 'b'))], [4, 7, GRAIN])],
  'item.richCompost': [assemble(T, T, [0, 0, SACK], [4, 7, SPRIG])],
  'item.quickCompost': [assemble(T, T, [0, 0, SACK], [5, 6, QUICK_STROKE])],
  'item.railFence': [ITEM_RAIL_FENCE],
  'item.fieldGate': [ITEM_FIELD_GATE],
  'item.paver': [ITEM_PAVER],
  'item.quibbinEgg': [QUIBBIN_EGG],
  'item.fennockFloss': [FENNOCK_FLOSS],
  'item.lumbrelCream': [LUMBREL_CREAM],
}
