// Farm ledger icons: skill lines, year stamp, log pages, rarity frames and level pips (specs/farm/ledger.md rule 12).
import { art, blank, fill, outline, rows } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
/** Side of a rarity frame: a 16 px product with 4 px of frame on each side. */
const LOG_FRAME = 24
const STUD = 4

const inked = (lines: readonly string[]): Drawing => [outline(art(T, T, lines))]

interface FrameStyle {
  /** One key for each 1 px ring from the edge inwards; the rest is paper. */
  readonly rings: string
  readonly stud?: string
}

/** Told apart by the number of lines first: one, a broad one, two, then two with corner studs. */
const LOG_FRAMES: Readonly<Record<string, FrameStyle>> = {
  common: { rings: 'kt' },
  rare: { rings: 'kqq' },
  epic: { rings: 'kmpm' },
  legendary: { rings: 'kupu', stud: 'u' },
  mythic: { rings: 'kRpR', stud: 'n' },
}

function logFrame({ rings, stud }: FrameStyle): Drawing {
  const c = blank(LOG_FRAME, LOG_FRAME)
  ;[...rings].forEach((key, i) => {
    fill(c, i, i, LOG_FRAME - 2 * i, LOG_FRAME - 2 * i, key)
  })
  fill(c, rings.length, rings.length, LOG_FRAME - 2 * rings.length, LOG_FRAME - 2 * rings.length, 'p')
  if (stud !== undefined) {
    for (const x of [0, LOG_FRAME - STUD]) {
      for (const y of [0, LOG_FRAME - STUD]) {
        fill(c, x, y, STUD, STUD, 'k')
        fill(c, x + 1, y + 1, STUD - 2, STUD - 2, stud)
      }
    }
  }
  return [rows(c)]
}

export const LEDGER_ICON_ART: Readonly<Record<string, Drawing>> = {
  // A furrow with one sprout.
  'icon.skill.field': inked([
    '',
    '...ll.....vv',
    '..lvvl...vvvl',
    '..lvvgl.lvvll',
    '...lggg.gvll',
    '.....gggggl',
    '.......gg',
    '.......gg',
    '..bbb..gg..bbb',
    '.bsssb.gg.bsssb',
    '.ssSssbssbssSss',
    '.sSSSsssssSSSSs',
    '.SSwSSSsSSSwwSS',
    '.SwwwSSSSSwwwwS',
    '..SSSSSSSSSSSS',
    '',
  ]),
  // A feed trough, heaped.
  'icon.skill.stock': inked([
    '',
    '',
    '.....u....y',
    '...yyuyy.uyyu',
    '..yuyyyyuyyyyy',
    '..yyybyyyybyyu',
    '.bbbbbbbbbbbbbb',
    '.dddddddddddddD',
    '..bbbbbbbbbbbD',
    '..bbdbbbbdbbbD',
    '..dddddddddddD',
    '...bbbbbbbbbD',
    '...ddddddddDD',
    '...bD.....bD',
    '..bD.......bD',
    '',
  ]),
  // A drop over a wave.
  'icon.skill.water': inked([
    '.......a',
    '.......aa',
    '......faq',
    '.....ffaqq',
    '.....faaqq',
    '....ffaaqqq',
    '....faaaqqQ',
    '....aaaaqqQ',
    '.....aqqqQ',
    '......QQQ',
    '..ff....ff',
    '.faaf..faaf..f',
    '.aaqqffaqqqffa',
    '.qqQqqqqQQqqqq',
    '..QQQQQQQQQQQ',
    '',
  ]),
  // A square block with a peg.
  'icon.skill.workshop': inked([
    '',
    '.....yyyyy',
    '....yuuuyyb',
    '....byyybbb',
    '....bybbbdd',
    '....bybbbdd',
    '.yyybybbbddyyy',
    '.yyDDbbbddDDyb',
    '.yyyDDDDDDyybd',
    '.bbbbbbbbbbbdd',
    '.bdbbbbbbbbbdd',
    '.bbbbddbbbbbdd',
    '.bbbbbbbbbdbdd',
    '.bbdbbbbbbbbdD',
    '.dddddddddddDD',
    '',
  ]),
  // The impression of a hand stamp, ink only and worn where the pad was dry: the clear parts are the page below.
  'icon.stamp': [art(T, T, [
    '.....kkk.k',
    '...kkk....kkk',
    '...k........kk',
    '.kk..........kk',
    '.k..kkkkkkkk..k',
    'kk.kkkkkkkkkk.kk',
    'k.kkkkkkkkkkkk.k',
    'k...k......k...k',
    'k...k.kk.k.k...k',
    '....k.kk...k...k',
    'kk..k.kk...k...k',
    '.k..kkkkkkkk..k',
    '.kk..........kk',
    '..kk........kk',
    '....kk....kkk',
    '......kkkkk',
  ])],
  'icon.stamp.empty': [art(T, T, [
    '........bb',
    '....bb',
    '............b',
    '..b',
    '..............b',
    '..............b',
    'b',
    'b',
    '...............b',
    '...............b',
    '.b',
    '.b',
    '.............b',
    '...b',
    '..........bb',
    '......bb',
  ])],
  'log.unseen': [art(T, T, [
    'bbbbb......bbbbb',
    'b..............b',
    'b..............b',
    'b..............b',
    'b..............b',
    '',
    '',
    '.......bb',
    '.......bb',
    '',
    '',
    'b..............b',
    'b..............b',
    'b..............b',
    'b..............b',
    'bbbbb......bbbbb',
  ])],
  // A sheaf.
  'icon.cat.crops': inked([
    '.......u',
    '......yub',
    '..yu..yyb..uy',
    '..yyb.yyb.yyb',
    '...yb.yyb.yb',
    '..u..yyyyb..u',
    '..yyb.yyb.yyb',
    '...yyb.b.yyb',
    '..u..ybbyb..u',
    '..yyb.gb.yyb',
    '...yyb.g.yyb',
    '.....ybgyb',
    '.......g',
    '.......g',
    '.......gg',
    '',
  ]),
  // An egg on straw.
  'icon.cat.animals': inked([
    '',
    '......pppp',
    '.....ppnnpp',
    '....ppnnpppi',
    '....pnnppppi',
    '...ppnpppbpi',
    '...ppppppppii',
    '...pbppppppii',
    '...ppppppppii',
    '...pppppbpiii',
    '....pppppiii',
    '.yy.ipppiii.yy',
    'byyyyiiiiyyyyb',
    '.byybyybyybyb',
    '..bbbbbbbbbb',
    '',
  ]),
  // A pear.
  'icon.cat.orchard': inked([
    '',
    '........D.ggg',
    '.......DDgllg',
    '.......D.gg',
    '......vvv',
    '.....vvvll',
    '.....nvvll',
    '....vnvvlll',
    '...vvnvvvlll',
    '...vnvvvvllg',
    '...vvvvvlllg',
    '...vvvvlllgg',
    '....vllllgg',
    '.....llggg',
    '',
    '',
  ]),
  'icon.cat.fish': inked([
    '',
    '',
    '......qqq',
    '.....qqqqq',
    '..ffaaaaaaq...q',
    '.faaaaaaaaaq.qq',
    '.akaaaqaaaqaqqq',
    '.aaaaqaaaqaaqqQ',
    '.faaaaqaaaqaqqQ',
    '.ffffaaaaaaq.qQ',
    '..ffffffffq...Q',
    '....fqqQ',
    '.....qQ',
    '',
    '',
    '',
  ]),
  // A jar with a cloth lid.
  'icon.cat.pantry': inked([
    '',
    '....yyyyyyy',
    '...yuyyyuyyb',
    '..yyyuyyyyybb',
    '....DDDDDDD',
    '...fooooooR',
    '...fooooooR',
    '..ffoooooooRR',
    '..fopppppppoR',
    '..fopTTTpppoR',
    '..fopppTTppoR',
    '..ffoooooooRR',
    '..ffoooooooRR',
    '...oooooooRR',
    '',
    '',
  ]),
  ...Object.fromEntries(Object.entries(LOG_FRAMES).map(([rarity, style]) => [`log.frame.${rarity}`, logFrame(style)])),
  'icon.pip.full': [['.kk.', 'kkkk', 'kkkk', '.kk.']],
  'icon.pip.open': [['.bb.', 'b..b', 'b..b', '.bb.']],
}
