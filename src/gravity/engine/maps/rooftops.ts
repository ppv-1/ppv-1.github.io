// Open. Jump pads throw the player from roof to roof, left and right; the double jump and tap strafes do the steering.
import { arch, block, DEEP, gallows, pad, piers, ramp, skyline } from './kit.ts'
import type { MapDef } from './kit.ts'

const SIDE = 8
const roof = (x: number, y: number, s0: number, s1: number) => block([x - 7, x + 7], [DEEP, y], [s0, s1], { kind: 'tower', checkpoint: 0 })

export const ROOFTOPS: MapDef = {
  id: 'rooftops',
  version: 1,
  name: 'Rooftops',
  hint: 'Pads throw you from roof to roof. Jump once more in the air and scroll to turn towards the next one.',
  spawn: { x: 0, y: 30.2, s: -3, yaw: 0 },
  killY: -16,
  boxes: [
    block([-8, 8], [DEEP, 30], [-8, 14], { kind: 'tower', checkpoint: 0 }),
    ...arch(-6, 6, 30, 5, 6),
    // Four throws, each to the other side and a little higher.
    pad(0, 30, 12, 26),
    roof(SIDE, 33, 26, 44),
    pad(SIDE - 1, 33, 41, 26),
    roof(-SIDE, 37, 56, 74),
    pad(-SIDE + 1, 37, 71, 26),
    roof(SIDE, 41, 86, 104),
    pad(SIDE - 1, 41, 101, 26),
    roof(-SIDE, 45, 113, 136),
    // A long wall to the next roof, or one swing beside it.
    block([-3, 0], [32, 60], [134, 176], { kind: 'wall' }),
    ...gallows(-12, 64, 157, DEEP, -9),
    block([-15, 8], [DEEP, 44], [178, 198], { kind: 'tower', checkpoint: 0 }),
    // Down a long slope, over the gap at the end, or up from its last pad.
    ramp(0, 13, [198, 44], [258, 20]),
    ...piers(0, 5, [[214, 35.5], [238, 26]]),
    block([-6.5, 6.5], [DEEP, 20], [258, 281], { kind: 'tower' }),
    pad(-4, 20, 273, 29),
    block([-10, 10], [DEEP, 26], [292, 322], { kind: 'tower' }),
    ...gallows(6, 40, 295, 26, 3),
    block([-3.5, 3.5], [25.5, 26.06], [306, 316], { kind: 'finish' }),
    ...arch(-3.8, 3.8, 26, 311, 7),
    ...skyline(-40, 400),
  ],
}
