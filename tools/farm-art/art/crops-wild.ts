// The four wild crops in 4 stages, their seed packets and produce (specs/farm/clearing.md rules 14.6 and 16).
// They grow unevenly, with stray grass at the foot, so they do not look like shop crops. Ripe adds a sun sparkle pair.
import { art, assemble, blank, fill, outline, rows, stamp } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'
import { ITEM_ART } from './items.ts'

const T = 16
const E = ''
const HUMP = ['......yssS', '.....ysssSS']
const SPARKLE = ['.u', 'u']

function d(lines: string[]): Drawing {
  return [art(T, T, lines)]
}

/** Rows 0..9 empty, a 2-row seed glyph at rows 10..11, the soil hump at rows 12..13. */
function seed(glyph: readonly [string, string]): Drawing {
  return d([E, E, E, E, E, E, E, E, E, E, ...glyph, ...HUMP, E, E])
}

/** The ripe part of each crop. The produce icon is the same part with an ink outline, except the burr. */
const PARTS = {
  /** One thin spire; a ribbon of blooms winds up round it. */
  larkspindle: [
    '...a',
    '...m',
    '..am',
    '..mfa',
    '..gam',
    '.fam',
    '.amga',
    '..gfam',
    'ffam',
    'aamg',
    '.m.gfa',
    '..ffam',
    '.aamm',
    '..mgG',
  ],
  /** Stiff quills in a fan, each with a burning tip. */
  emberquill: [
    '......u',
    '......o...u',
    '..u...o...o',
    '..oo..R..oR',
    '...R..g..R',
    'u..lg.l..g..u',
    'oo..l.l.lg.oo',
    '.oR.lglglG.R',
    '..lg.lglg.lG',
    '...lglglGlG',
    '....lglGgG',
    '.....lgGG',
  ],
  /** One ball of spikes. */
  tawnyburr: [
    '..y.y',
    'y.yyyDy',
    '.yypybD',
    'yyyybbb',
    '.yybbbD',
    'bDbbbDD',
    '.D.DDD',
  ],
  /** A broad cap with drooping edges on a short stem. */
  hushcap: [
    '...ffff',
    '..fnfffi',
    '.fnffffii',
    'fffffiiiit',
    'fiiiiiiitT',
    '.TTTTTTTT',
    '....pi',
    '....pi',
    '...ppit',
  ],
} as const

type Wild = keyof typeof PARTS
const WILD: readonly Wild[] = ['larkspindle', 'emberquill', 'tawnyburr', 'hushcap']

/** 6 x 6 emblems printed on the seed packet, each a small version of the produce. */
const EMBLEMS: Readonly<Record<Wild, readonly string[]>> = {
  larkspindle: ['...q..', '..qm..', '...mq.', '.qqm..', '..mmq.', '...G..'],
  emberquill: ['o.o..o', 'R.o.oR', '.gR.R.', '.gGgG.', '..GGG.', '..GG..'],
  tawnyburr: ['..b.b.', 'b.bb..', '.byybD', 'bbybD.', '..bDD.', '.D..D.'],
  hushcap: ['.TTTT.', 'TfffiT', 'fffiit', 'TTTTTT', '..it..', '..it..'],
}

/** The band of wild seeds: a knotted cord round the packet, its ends and loop outside the outline. */
const CORD = [
  '......GGG',
  '.....GyyG',
  '......GyG',
  'GGGGGGGgGGGGGGGG',
  '......GgG',
  '.....G..GG',
]

function packet(crop: Wild): Drawing {
  const c = blank(T, T)
  // Any shop packet is the blank: its emblem is papered over.
  stamp(c, 0, 0, ITEM_ART['item.dewbulbSeed'][0])
  fill(c, 5, 6, 6, 6, 'p')
  stamp(c, 0, 0, CORD)
  stamp(c, 5, 7, EMBLEMS[crop])
  return [rows(c)]
}

/** Every drawing of the wild crops, keyed by manifest template id: 16 crop stages, 4 seed packets, 4 produce. */
export const WILD_ART: Readonly<Record<string, Drawing>> = {
  // Larkspindle: one tall, thin spire with blooms that wind round it.
  'crop.larkspindle.0': seed(['.......a', '......am']),
  'crop.larkspindle.1': d([E, E, E, E, E, E, E,
    '........v',
    '.......l',
    '.......lg',
    '....v..gG.l',
    '.....l.glg',
    '.....ysGgS',
    '....ysssSS',
    E, E]),
  'crop.larkspindle.2': d([E, E, E,
    '........v',
    '.......vl',
    '........lg',
    '.......mlG',
    '......alg',
    '.......gGm',
    '.......lga',
    '...v..mlG',
    '....l.agG.l',
    '....lglgGlg',
    '.....SSSSS',
    E, E]),
  'crop.larkspindle.3': [assemble(T, T, [5, 0, PARTS.larkspindle], [12, 0, SPARKLE],
    [3, 11, ['l', '.l........v', '.lgG...lgG', '...SSSSSS']])],
  // Emberquill: a fan of stiff, upright quills with pumpkin tips.
  'crop.emberquill.0': seed(['......o', '......Ro']),
  'crop.emberquill.1': d([E, E, E, E, E, E, E, E,
    '.....o...o',
    '.....l...l',
    '......l.l',
    '......lgG',
    ...HUMP, E, E]),
  'crop.emberquill.2': d([E, E, E, E,
    '.......o',
    '....o..R..o',
    '....R..l..R',
    '..o..l.lg.g..o',
    '..Rl.l.lg.g.gR',
    '...lg.llgg.gG',
    '....lglgGgG',
    '.....lgGGG',
    '......GGG',
    '.....SSSSSS',
    E, E]),
  'crop.emberquill.3': [assemble(T, T, [1, 0, PARTS.emberquill], [14, 0, SPARKLE],
    [4, 12, ['...GGG', '.SSSSSS']])],
  // Tawnyburr: a low, round bush with three spiky balls.
  'crop.tawnyburr.0': seed(['......y.y', '.......b']),
  'crop.tawnyburr.1': d([E, E, E, E, E, E, E, E, E,
    '......lv',
    '....llgGl',
    '....lGgsG',
    ...HUMP, E, E]),
  'crop.tawnyburr.2': d([E, E, E, E, E, E,
    '.......v.v',
    '...v.v..lv',
    '....lvlvlGv',
    '...vlgGglvl',
    '..lgglglgGgG',
    '..lgGgGggGGG',
    '...GgGGGGGG',
    '....SSSSSS',
    E, E]),
  'crop.tawnyburr.3': [assemble(T, T,
    [1, 6, ['....llllll', '..llgggggggg', '.llgggggggggG', '.lggggggggggG', '.gggggggggggG', '.ggggggggggGG', '.GggggggggGGG', '..GGGGGGGGG', '...SSSSSSS']],
    [0, 7, PARTS.tawnyburr], [9, 7, PARTS.tawnyburr], [5, 1, PARTS.tawnyburr], [13, 1, SPARKLE])],
  // Hushcap: two broad, pale caps on short stems.
  'crop.hushcap.0': seed(['.......ff', '......fi']),
  'crop.hushcap.1': d([E, E, E, E, E, E, E, E, E, E,
    '......ff',
    '.....fiit..f',
    '......pi..it',
    '....ysssSSSS',
    E, E]),
  'crop.hushcap.2': d([E, E, E, E, E, E, E,
    '....fff',
    '...ffiit',
    '...fiiit.ff',
    '....Tpi.fiit',
    '.....pi..pi',
    '....ppi..pi',
    '...SSSSSSSSS',
    E, E]),
  'crop.hushcap.3': [assemble(T, T, [6, 7, ['...fff', '.ffnfii', 'ffffiiit', 'fiiiiitT', '.TTTTT', '...pi', '..SSSS']],
    [0, 2, PARTS.hushcap], [12, 2, SPARKLE], [2, 11, ['SSSSS']])],
  ...Object.fromEntries(WILD.map((crop) => [`item.${crop}Seed`, packet(crop)])),
  'item.larkspindle': [outline(assemble(T, T, [5, 1, PARTS.larkspindle]))],
  'item.emberquill': [outline(assemble(T, T, [1, 2, PARTS.emberquill]))],
  // The field ball is 7 px high, too small for a slot: a larger one.
  'item.tawnyburr': [outline(assemble(T, T, [2, 2, [
    '..y..y..y',
    '...y.y.y..y',
    'y..yypyb.b',
    '.yyppybybb',
    '..ypyybbbb.b',
    'yyyybybbbDD',
    '..ybybbbDD',
    '.y.bbbbDD.D',
    'b..bDbDD.D',
    '..b..D..D',
    '....D..D',
  ]]))],
  'item.hushcap': [outline(assemble(T, T, [3, 3, PARTS.hushcap]))],
}
