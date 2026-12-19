// Item icons: 2 tools, 6 seed packets (one packet, a different emblem each), 6 produce. Ink outline for the HUD.
import { art, rows, blank, stamp } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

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
}

function packet(crop: string): string[] {
  const c = blank(T, T)
  stamp(c, 0, 0, PACKET)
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

const CROPS = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot'] as const

export const ITEM_ART: Readonly<Record<string, Drawing>> = {
  'item.hoe': [HOE],
  'item.wateringCan': [CAN],
  ...Object.fromEntries(CROPS.map((c) => [`item.${c}Seed`, [packet(c)]])),
  ...Object.fromEntries(CROPS.map((c) => [`item.${c}`, [PRODUCE[c]]])),
}
