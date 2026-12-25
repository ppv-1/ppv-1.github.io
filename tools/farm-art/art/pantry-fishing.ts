// Fishing art of the Pond and pantry update (specs/farm/pantry.md rule 12). The ink outline is part of the rows.
import { art } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const E = ''

/** A straight willow shoot with a short line. */
const ROD = art(T, T, [
  '.............k',
  '............kbk',
  '...........kbkt',
  '..........kybkt',
  '........kkybk.t',
  '.......kkybk..t',
  '......kyybk...t',
  '.....kybbk....T',
  '....kkbbk....TT',
  '...kybbk',
  '..kdDdk',
  '.kdDdk',
  'kdDdk',
  'kddk',
  '.kk',
  E,
])

/** Round bobber; the water line is row 9. */
const FLOAT_REST = art(T, T, [
  E,
  E,
  E,
  '.......kk',
  '.......kp',
  '......kkkk',
  '.....krrrRk',
  '....krrrrRRk',
  '....kppppiik',
  '....fkkkkkkf',
  '...ff......ff',
  E,
  E,
  E,
  E,
  E,
])

const FLOAT_DIP = art(T, T, [
  E,
  E,
  E,
  E,
  E,
  E,
  '.......kk',
  '......kkkk',
  '.....krrrRk',
  '..fff.....fff',
  '.f..ffffffff.f',
  '...f.......f',
  E,
  E,
  E,
  E,
])

/** Small lantern for reduced motion; lit, it has rays at its sides. */
const LAMP_OFF = art(T, T, [
  E,
  E,
  '.......kk',
  '......k..k',
  '.....kkkkkk',
  '.....kttttk',
  '.....kNNNNk',
  '.....kNNNNk',
  '.....kNNNNk',
  '.....kttttk',
  '.....kkkkkk',
  E,
  E,
  E,
  E,
  E,
])

const LAMP_LIT = art(T, T, [
  E,
  E,
  '.......kk',
  '......k..k',
  '.....kkkkkk',
  '..u..kttttk..u',
  '.....kuyyuk',
  '..u..kyppyk..u',
  '.....kuyyuk',
  '..u..kttttk..u',
  '.....kkkkkk',
  E,
  E,
  E,
  E,
  E,
])

// Fish leap to the upper right, tail at the lower left. Every eye is right of column 8: the smoked wrapper covers columns 0 to 8.

/** Plain slim body, one very large pale eye. */
const SILTWINK = art(T, T, [
  E,
  '.........kkk',
  '........kdddk',
  '.......kddnnnk',
  '......kddnnnnnk',
  '.....kdddnnkknyk',
  '....kddddnnkknyk',
  '...kddddbbnnnyyk',
  '...kdddbbbbyyyk',
  '.kkdddbbbbyyyk',
  'kbkbdbbbbyyyk',
  'kbbbbbbyyyyk',
  '.kbbbyyyyyk',
  'kbbkkkkkkk',
  '.kk',
  E,
])

/** Fat rounded body. */
const REEDMUMP = art(T, T, [
  E,
  '.......kkk',
  '.....kkGGGkk',
  '....kvGvGGgvk',
  '...kGGGGGgnkgk',
  '..kGGGGGgggvgk',
  '..kGGGvgggggglk',
  '.kGGGGggggvvvlk',
  '.kGGvgggvvvvvvk',
  '.kGGgggggvvvvvk',
  '.kGgggggglvvvk',
  '.kggggglllllk',
  '.kggvglllllk',
  'kggkgllllkk',
  'kgggkkkkk',
  '.kkk',
])

/** Tall oval with spots. */
const DAPPLEGILL = art(T, T, [
  E,
  E,
  '......kkkkkkk',
  '....kkoooRoRyk',
  '...kRoRoooRnkk',
  '..kRoooRoyyRpk',
  '..kooooyRyyppk',
  '.koRooyyyyyppk',
  '.koooyyyRyyppk',
  '.koRoRyRyypppk',
  '.kooRyRyypppk',
  'koooyyyyppppk',
  '.kooRyyppppk',
  'koooyRpppkk',
  'kokkkkkkk',
  '.k',
])

/** Thin, with long side fins. */
const RAINSKIT = art(T, T, [
  E,
  '...........kkk',
  '..........knkak',
  '.........kqqaak',
  '.....kkkkqqaafk',
  '...kkfffqqaafk',
  '.kkffffaqaafk',
  'kfffffqqafak',
  'kffkkqqaaffk',
  '.kkkqqaffffk',
  '.k.kqaffffk',
  'kqkqafffffk',
  'kqqafkkffk',
  'kqafkkffk',
  '.kfqqkkk',
  '..kkk',
])

/** A tail as wide as its body. */
const SUNFLICK = art(T, T, [
  E,
  '...........kkk',
  '........kkknkok',
  '.......kooooouuk',
  '..kk..koooouuuyk',
  '.kuukkoooouuuyyk',
  'kuuouuooououyyk',
  'kuouuouuuoyyyk',
  'kouuouuouyyyk',
  'kuuouuouyyyk',
  'kuouuouuokk',
  'kouuouuuk',
  '.kuouuok',
  '..kuuuk',
  '...kkk',
  E,
])

/** Low, with four whiskers past the outline. */
const MURKWHISK = art(T, T, [
  E,
  '.........k',
  '..........k...k',
  '...........k..k',
  '.........kkkkk',
  '........kNNNNmk',
  '......kkNNNnkmk',
  '.....kNNNNmmmmk',
  '.k.kkNNNmmmmttk',
  'kNkNNNNmNmmttkk',
  'kNNNNmNmNtttkkk',
  'kNNNNmNtttkk..k',
  'kNttttttkk.k',
  '.kkkkkkk...k',
  E,
  E,
])

/** Long pointed nose. */
const FROSTNIB = art(T, T, [
  '..............k',
  '.............kfk',
  '..........kkkfk',
  '........kkqffk',
  '.....kkkqqnkk',
  '....kqqfqfafnk',
  '..k.kqqqaafnk',
  '.kqkkqqaaannk',
  '.kqqqqaaannk',
  '..kqqaaannnk',
  '..kqqaannnk',
  '.kqqaannkk',
  'kaqaannk',
  'kaannkk',
  '.kaak',
  '..kk',
])

/** One upright fin like a candle flame. */
const WICKFIN = art(T, T, [
  '........k',
  '.......kok',
  '......kook',
  '.....kouok',
  '.....kouuok',
  '....koouyuok',
  '....kouyyuokkk',
  '.k...kuyyukpppk',
  'kpk...kddpppnkpk',
  'kppkkkkppppppppk',
  'kppppppppppppiik',
  'kppppppppppiiik',
  'kppipppppiiikk',
  'kpkkiiiiiiik',
  '.k..kkkikkk',
  '.......k',
])

/** Thick banded body bent in an S. */
const STORMLUG = art(T, T, [
  '......kkkkkkk',
  '....kkNNNNNNNk',
  '..kkuuuNNNNNnkk',
  '.kNNNuuNNNNNNNk',
  '.kNNNuuqqqqqqqk',
  '.kNNqqkkkkkkkk',
  '.kuuNqquukk',
  '.kuNNNNuuqqkk',
  '..kNNNNuNNNqqk',
  '...kkNNuNNNNqk',
  '.....kkkkNNNNqk',
  '..kkkkkkkNNuuuk',
  '.kNNuuNNNNNquk',
  'kNNNuuNNNNqqk',
  '.kkkuuqqqqkk',
  '....kkkkkk',
])

/** Round head on a thin, curved body. */
const MOONLADLE = art(T, T, [
  E,
  '.........kkkk',
  '........kyynnk',
  '.......kyynnnnk',
  '......kyyynnknnk',
  '......kyyynnnnnk',
  '......kyyyynnnyk',
  '.......kyyyyyyk',
  '.k......kyyyyk',
  'kyk....koyykk',
  'kyok..kooyk',
  '.kyk.kkoyyk',
  '.kyokooyyk',
  '.kyyyyyyk',
  '..kkyykk',
  '....kk',
])

/** The ten fish by item id. The smoked products are built from these rows. */
export const FISH_ART = {
  siltwink: SILTWINK,
  reedmump: REEDMUMP,
  dapplegill: DAPPLEGILL,
  rainskit: RAINSKIT,
  sunflick: SUNFLICK,
  murkwhisk: MURKWHISK,
  frostnib: FROSTNIB,
  wickfin: WICKFIN,
  stormlug: STORMLUG,
  moonladle: MOONLADLE,
} as const satisfies Readonly<Record<string, readonly string[]>>

export const PANTRY_FISHING_ART: Readonly<Record<string, Drawing>> = {
  'item.withyRod': [ROD],
  ...Object.fromEntries(Object.entries(FISH_ART).map(([id, rows]) => [`item.${id}`, [rows]])),
  'fish.float': [FLOAT_REST, FLOAT_DIP],
  'fish.lamp': [LAMP_OFF, LAMP_LIT],
}

/** Art px from the upper left corner of the 16 x 24 player frame, y down; points may lie outside the frame. */
export interface RodPoints {
  readonly hand: readonly [number, number]
  readonly tip: readonly [number, number]
}

/** The held rod while the line is out, over `use` frame 2 (rule 12.6). Facing up, it is drawn under the farmer. */
export const ROD_POINTS = {
  down: { hand: [14, 15], tip: [21, 29] },
  up: { hand: [14, 14], tip: [20, -8] },
  left: { hand: [5, 14], tip: [-10, -3] },
  right: { hand: [10, 14], tip: [25, -3] },
} as const satisfies Readonly<Record<string, RodPoints>>

/** The cast with `use` frames 0 and 1; facing up and down, and with reduced motion, it uses ROD_POINTS at once. */
export const ROD_CAST_POINTS = {
  left: [
    { hand: [8, 10], tip: [13, -8] },
    { hand: [3, 13], tip: [-14, 2] },
  ],
  right: [
    { hand: [7, 10], tip: [2, -8] },
    { hand: [12, 13], tip: [29, 2] },
  ],
} as const satisfies Readonly<Record<string, readonly [RodPoints, RodPoints]>>
