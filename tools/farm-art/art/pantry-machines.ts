// The four machines of the pantry update and their done tag (specs/farm/pantry.md rules 12.4 and 12.5).
// Side view, bare timber, one tile high. A done machine is its empty picture with `machine.done` in the upper right corner.
import { art, assemble } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const E = ''

type Rows = readonly string[]
type Part = readonly [number, number, Rows]

const tile = (...parts: readonly Part[]): string[] => assemble(T, T, ...parts)

/** The screw in its frame. The tub is stamped last, so the plate sinks into it. */
const PRESS_FRAME = [
  '..kkkkkkkkkkkk',
  '..kybbbbbbbbDk',
  '..kddddddddDDk',
  '..kbkkkitkkkDk',
  '..kbk.kTik.kDk',
  '..kbk.kitk.kDk',
  '..kbk.kTik.kDk',
  '..kbk.kitk.kDk',
  '..kbk.kTik.kDk',
]
const PRESS_PLATE = ['kkkkkkk', 'kyybbdk', 'kkkkkkk']
const PRESS_TUB = [
  'kkkkkkkkkkkkkkk',
  'kbbybbdbbybbdDk',
  'kttttttttttttTk',
  'kbbybbdbbybbdDk',
  'kbbybbdbbybbdDk',
  '.kttttttttttTk',
  '..kkkkkkkkkkk',
]
/** `down` = rows the plate has come down. */
const press = (down: number, ...pulp: readonly Part[]): string[] =>
  tile([0, 0, PRESS_FRAME], [4, 4 + down, PRESS_PLATE], [0, 9, PRESS_TUB], ...pulp)

const RACK = art(T, T, [
  '....kkkkkkkkkkkk',
  '....kyybbbbbbbDk',
  '...kykwwwwwwwkDk',
  '...kybbbbbbbbbDk',
  '..kykwwwwwwwkDk',
  '..kybbbbbbbbbDk',
  '.kykwwwwwwwkDkk',
  '.kybbbbbbbbbDkdk',
  'kykwwwwwwwkDkkdk',
  'kybbbbbbbbbDk.kd',
  'kkkkkkkkkkkkk.kd',
  '.kdk.....kdk..kd',
  '.kdk.....kdk..kd',
  '.kdk.....kdk..kk',
  '.kkk.....kkk',
  E,
])
/** One row of slices in each of the four gaps between the slats, top gap first. */
const rack = (...rows: readonly string[]): string[] =>
  tile([0, 0, RACK], ...rows.map((row, i): Part => [6 - i, 2 + 2 * i, [row]]))

const CHURN_TUB = [
  '.kkkkkkkk',
  'kybbbbbbDk',
  '.kkkkkkkk',
  '.kybbdbDk',
  '.kttttTTk',
  '.kybbdbDk',
  '.kybbdbDk',
  '.kybbdbDk',
  '.kttttTTk',
  '.kybbdbDk',
  '.kybbdbDk',
  '.kkkkkkkk',
]
const PLUS = ['..kkk', '..kyk', 'kkkykkk', 'kyyTyyk', 'kkkdkkk', '..kdk', '..kkk']
const CROSS = ['kk...kk', 'kyk.kyk', '.kykyk', '..kTk', '.kdkdk', 'kdk.kdk', 'kk...kk']
const FOAM: Part = [1, 2, ['..nnn', '.kffnnkk']]
const churn = (paddle: Rows, ...foam: readonly Part[]): string[] =>
  tile([0, 3, CHURN_TUB], [8, 8, ['kk', 'tt', 'kk']], [9, 5, paddle], ...foam)

const EMBER_BOX = [
  '..........kkkk',
  '..........kitk',
  '..........kiTk',
  '..........ktTk',
  '.kkkkkkkkkkkkkk',
  'kiiiitiiiitiitTk',
  'kttTtttttTtttTTk',
  'kkkkkkkkkkkkkkkk',
  'kititkkkkkktitTk',
  'ktttkwwwwwwkttTk',
  'kiTikwwwwwwkiTTk',
  'ktttkwwwwwwktTTk',
  'kkkkkkkkkkkkkkkk',
]
const box = (fire: Rows, smoke: Rows): string[] => tile([0, 3, EMBER_BOX], [5, 12, fire], [10, 0, smoke])

/** Empty picture, then the two working frames. */
const MACHINES: Readonly<Record<string, readonly [string[], string[], string[]]>> = {
  pulpPress: [
    press(0),
    press(3, [2, 9, ['krrrrrrrrrk']]),
    press(4, [2, 9, ['krRrrRrrRrk']], [6, 13, ['rr']], [14, 12, ['r']]),
  ],
  sunRack: [rack(), rack('oo.oo.o', 'oo.oo.o', 'oo.oo.o', 'oo.oo.o'), rack('yo.yo.y', 'oy.oy.o', 'yo.yo.y', 'oy.oy.o')],
  paddleChurn: [churn(PLUS), churn(PLUS, FOAM), churn(CROSS, FOAM)],
  emberBox: [
    box([], []),
    box(['..oo..', '.ouuo.', 'RoooRR'], ['.i', '..i', '.ii']),
    box(['.o..o.', 'ouooo.', 'RRoooR'], ['..i', '.ii', '..i']),
  ],
}

const DONE_TAG = [
  'kkkkkkkk',
  'kppppppk',
  'kppppkpk',
  'kpkpkkpk',
  'kpkkkppk',
  'kppkpppk',
  'kppppppk',
  'kkkkkkkk',
]

/** Keyed by manifest template id: 4 empty, 4 working (2 frames), 4 bag icons, 1 done tag. */
export const PANTRY_MACHINE_ART: Readonly<Record<string, Drawing>> = {
  ...Object.fromEntries(
    Object.entries(MACHINES).flatMap(([kind, [empty, ...busy]]) => [
      [`machine.${kind}`, [empty]],
      [`machine.${kind}.busy`, busy],
      [`item.${kind}`, [empty]],
    ]),
  ),
  'machine.done': [DONE_TAG],
}
