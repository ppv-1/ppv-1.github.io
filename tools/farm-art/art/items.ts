// Item icons: 2 tools at 3 levels, 12 seed packets (one packet, a different emblem each), 12 produce, the channel.
// Ink outline for the HUD.
import { art, assemble, outline, rows, blank, stamp } from '../canvas.ts'
import { PACK_CROPS, SHOP_CROPS } from '../manifest.ts'
import type { Drawing } from '../sprite.ts'
import { PACK_PARTS } from './crops.ts'
import { CHANNEL_BEND } from './terrain.ts'

const T = 16
const E = ''

const HOE = art(T, T, [
  E,
  '..........kkkk',
  '.........kiitTk',
  '.........ktttTk',
  '........kbkkkk',
  '.......kbdk',
  '......kbdk',
  '.....kbdk',
  '....kbdk',
  '...kbdk',
  '..kbdk',
  '.kbdk',
  '.kdk',
  '..k',
  E,
  E,
])

const CAN = art(T, T, [
  E,
  E,
  '........kkkk',
  'a......k....k',
  'k......k.....k',
  'kik..kkkkkkkkk',
  '.kik.kiiittttk',
  '..kikkitttttTk',
  '...kkttttttTTk',
  '....kttttttTTk',
  '.....kttttTTTk',
  '.....ktttTTTTk',
  '.....kkkkkkkkk',
  E,
  E,
  E,
])

/** Level 2: a wider blade and one binding. Level 3: a blade the full width, sun-edged, and two bindings. */
const HOE_2 = assemble(T, T, [0, 0, HOE], [8, 0, [
  '..kkkk',
  '.kiitTk',
  '.kitttTk',
  'kittttTk',
  'kiiiiiik',
  '.kkkkkk',
]], [5, 7, ['.oo', 'oo']])
const HOE_3 = assemble(T, T, [0, 0, HOE], [6, 0, [
  '...kkkk',
  '..kiitTk',
  '..kitttTk',
  '.kittttTTk',
  'kuuuuuuuok',
  '.kkkkkkkk',
]], [5, 7, ['.uu', 'uu']], [2, 10, ['.uu', 'uu']])

/** Level 2: a band round the body. Level 3: two bands and a wide sprinkler rose. */
const CAN_2 = assemble(T, T, [0, 0, CAN], [5, 9, ['oooooooo']], [0, 2, ['kkk', 'iik', 'kkk']])
const CAN_3 = assemble(T, T, [0, 0, CAN], [5, 8, ['uuuuuuuu', '', 'uuuuuuuu']], [0, 0, [
  '...kk',
  '..kik',
  '.kiik',
  'kiTik',
  'kiik',
  '.kk',
]])

/** The band every mystery-pack seed shares: a toothed top edge and a plum stripe with sun studs (almanac.md rule 13). */
const PACK_BAND = [
  '.kk.kk.kk.kk',
  'kmmkmmkmmkmk',
  'kmmmmmmmmmmk',
  'kmummummummk',
  'kmmmmmmmmmmk',
]

const PACKET = art(T, T, [
  E,
  '..kkkkkkkkkkkk',
  '..kyyyyyyyyyyk',
  '..kbbbbbbbbbbk',
  '..kppppppppppk',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kpppppppppik',
  '..kiiiiiiiiiik',
  '..kkkkkkkkkkkk',
  E,
])

/** 6 x 6 emblems printed on the seed packet, each a small version of the produce. */
const EMBLEMS: Readonly<Record<string, readonly string[]>> = {
  dewbulb: ['..lg..', '.qffq.', 'qfpaaq', 'qfaaaq', '.qaaq.', '..qq..'],
  sunpod: ['...l..', '..uo..', '.uuo..', '.uo...', '.uo...', '..o...'],
  flarecurl: ['...gG.', '..rR..', '.rRR..', '.rRR..', '..rR..', 'rR....'],
  brindlehusk: ['..y...', '.lob..', '.lyo..', '.lbo..', '.loy..', '..l...'],
  duskgourd: ['...d..', '.NNdN.', 'NrmmmN', 'NmmmmN', 'NmmmNN', '.NNNN.'],
  snowknot: ['..ii..', '.inni.', 'intnti', 'inttni', '.itti.', '..gg..'],
  mistcup: ['..q...', '..q...', 'q....Q', 'qaaaaQ', '.qaaQ.', '..GG..'],
  zestroot: ['g.g.g.', '.gGg..', '.oooo.', 'oouooR', '.ooRo.', '.o..R.'],
  hastebloom: ['.RRRR.', 'R....R', 'R.RR.R', 'R.R..R', 'R..RR.', '.R....'],
  charmwort: ['gg..gg', 'glGGlg', '.GuuG.', '.GuuG.', 'glGGlg', 'gg..gg'],
  echopod: ['.g..g.', 'gRGgRG', 'ggGggG', 'gRGgRG', 'ggGggG', '.G..G.'],
  /** The closed pack: which seed is inside is not known. */
  mystery: ['.mmmm.', 'mm..mm', '...mm.', '..mm..', '......', '..mm..'],
  gildplum: ['..gG..', '..d...', '.uuuo.', 'uyuuoo', 'uuuooo', '.uooo.'],
}

function packet(crop: string): string[] {
  const c = blank(T, T)
  stamp(c, 0, 0, PACKET)
  if (!(SHOP_CROPS as readonly string[]).includes(crop)) stamp(c, 2, 0, PACK_BAND)
  stamp(c, 5, 6, EMBLEMS[crop] ?? [])
  return rows(c)
}

const PRODUCE: Readonly<Record<string, string[]>> = {
  dewbulb: art(T, T, [
    E,
    '......kk.kk',
    '.....klgkllk',
    '......kglgk',
    '.......klk',
    '....kkfaakk',
    '...kfppfaaak',
    '..kfppfaaaaqk',
    '..kfpfaaaaaqk',
    '..kfaaaaaaqqk',
    '..kaaaaaaqqqk',
    '...kaaaaqqqk',
    '....kkqqqkk',
    '......kkk',
    E,
    E,
  ]),
  sunpod: art(T, T, [
    E,
    E,
    '..........kkk',
    '.........kglk',
    '........kuuok',
    '.......kuyuok',
    '......kuuuok',
    '.....kuyuok',
    '....kuuuok',
    '...kuyuok',
    '..kyuuok',
    '..kyuok',
    '...kkk',
    E,
    E,
    E,
  ]),
  flarecurl: art(T, T, [
    E,
    E,
    '.......kk',
    '......kgGk',
    '.....krRk',
    '....krrRRk',
    '....krRRRk',
    '....krRRRk',
    '.....krRRk',
    '.....krRRk',
    '....krRRk',
    '..kkrRRk',
    '.krRRkk',
    '..kkk',
    E,
    E,
  ]),
  brindlehusk: art(T, T, [
    E,
    '.......kk',
    '......kyyk',
    '.....kyobyk',
    '.....koybok',
    '.....kbyoyk',
    '.....kyobok',
    '....kkbyoykk',
    '...klkyobokgk',
    '...klgkbykggk',
    '....klgkkggk',
    '.....klggk',
    '......kgk',
    '.......k',
    E,
    E,
  ]),
  duskgourd: art(T, T, [
    E,
    E,
    '.......kk',
    '......kdk',
    '....kkkdkkk',
    '...krrmmmmmk',
    '..krmmmmmmmNk',
    '.krmmmmmmmmNNk',
    '.krmmmmmmmmNNk',
    '.kmmmmmmmmNNNk',
    '.kmmmmmmmNNNNk',
    '..kmmmmmNNNNk',
    '...kkNNNNNkk',
    '.....kkkkk',
    E,
    E,
  ]),
  snowknot: art(T, T, [
    E,
    E,
    E,
    '.....kkkk',
    '....kinnik',
    '...kinntnik',
    '..kinntnnnik',
    '..kinnnttnik',
    '..kintnnntik',
    '..kinnttnnik',
    '...kinnntik',
    '..kGggiiiggGk',
    '...kkk...kkk',
    E,
    E,
    E,
  ]),
}

const PACK_PRODUCE: Readonly<Record<(typeof PACK_CROPS)[number], string[]>> = {
  mistcup: outline(assemble(T, T, [2, 2, PACK_PARTS.mistcup])),
  zestroot: outline(assemble(T, T, [5, 1, ['l.g.l', '.lgG', '.ggG']], [2, 4, PACK_PARTS.zestroot])),
  hastebloom: outline(assemble(T, T, [2, 2, PACK_PARTS.hastebloom], [7, 12, ['gG', 'gG']])),
  charmwort: outline(assemble(T, T, [2, 3, PACK_PARTS.charmwort])),
  echopod: outline(assemble(T, T, [2, 2, PACK_PARTS.echopod], [9, 2, PACK_PARTS.echopod])),
  gildplum: outline(assemble(T, T, [8, 2, ['.lgG', 'dgG']], [4, 4, PACK_PARTS.gildplum])),
}

export const ITEM_ART: Readonly<Record<string, Drawing>> = {
  'item.hoe': [HOE],
  'item.wateringCan': [CAN],
  'item.hoe.2': [HOE_2],
  'item.hoe.3': [HOE_3],
  'item.wateringCan.2': [CAN_2],
  'item.wateringCan.3': [CAN_3],
  'item.channel': [outline(CHANNEL_BEND)],
  ...Object.fromEntries([...SHOP_CROPS, ...PACK_CROPS].map((c) => [`item.${c}Seed`, [packet(c)]])),
  ...Object.fromEntries(SHOP_CROPS.map((c) => [`item.${c}`, [PRODUCE[c]]])),
  ...Object.fromEntries(PACK_CROPS.map((c) => [`item.${c}`, [PACK_PRODUCE[c]]])),
  'icon.pack': [packet('mystery')],
}
