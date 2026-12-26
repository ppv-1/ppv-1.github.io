// The third map: indoors. One long hall with a floor that rises and falls, closed on every side, where only the red
// blocks hold a grapple. The ceiling hangs low enough that nothing can be flown over.
import { anchor, block, DEEP, pad, ramp } from './kit.ts'
import type { MapDef } from './kit.ts'
import type { BoxSpec } from '../world.ts'

const HALF = 12
const TOP = 60
const END = 398

const floor = (from: number, to: number, y: number, extra: Partial<BoxSpec> = {}): BoxSpec => block([-HALF, HALF], [DEEP, y], [from, to], extra)
/** The ceiling over a stretch, down to height `y`. */
const lid = (from: number, to: number, y: number): BoxSpec => block([-HALF, HALF], [y, TOP], [from, to])
/** A red block on a rod under a ceiling at height `under`. */
const lamp = (x: number, y: number, s: number, under: number): BoxSpec[] => [block([x - 0.15, x + 0.15], [y, under], [s - 0.15, s + 0.15]), anchor(x, y, s)]

export const UNDERCROFT: MapDef = {
  id: 'undercroft',
  version: 1,
  name: 'Undercroft',
  hint: 'Indoors: only the red blocks hold a grapple here. Slide under the low beam, weave through the baffles and climb out.',
  spawn: { x: 0, y: 40.2, s: -1, yaw: 0 },
  killY: -12,
  anchorsOnly: true,
  boxes: [
    // The shell: two side walls made for running, both ends, and the ceiling in steps.
    block([-HALF - 2, -HALF], [-40, TOP], [-8, END + 2], { kind: 'wall' }),
    block([HALF, HALF + 2], [-40, TOP], [-8, END + 2], { kind: 'wall' }),
    block([-HALF, HALF], [DEEP, TOP], [-8, -6]),
    block([-HALF, HALF], [DEEP, TOP], [END, END + 2]),
    lid(-6, 27, 47),
    lid(27, 44, 40),
    lid(44, 62, 33),
    lid(62, 138, 36),
    lid(138, 178, 27),
    lid(178, 216, 50),
    lid(216, 284, 56),
    lid(284, 306, 49),
    lid(306, 324, 37),
    lid(324, END, 27),

    // A. Slide down and under a beam too low to stand under.
    floor(-6, 10, 40, { checkpoint: 0 }),
    ramp(0, 24, [10, 40], [60, 20]),
    block([-HALF, HALF], [25.5, 33], [49.5, 50.5]),
    floor(60, 84, 20),

    // B. The first pit: one swing, the side walls, or stones and a jump pad at the bottom.
    ...lamp(0, 33, 104, 36),
    block([-4, 4], [DEEP, 14], [88, 96]),
    block([-7, 1], [DEEP, 13], [101, 109]),
    block([-4, 4], [DEEP, 12], [114, 123]),
    pad(0, 12, 120, 24),

    // C. Baffles: three sharp turns to take without losing speed.
    floor(128, 196, 20, { checkpoint: 0 }),
    block([-HALF, 5], [20, 27], [142, 143.5], { kind: 'wall' }),
    block([-5, HALF], [20, 27], [155, 156.5], { kind: 'wall' }),
    block([-HALF, 5], [20, 27], [168, 169.5], { kind: 'wall' }),

    // D. Up 16 m: bounce up the shaft in the middle, swing up on the right, or take the pad on the left.
    block([-5.2, -2.2], [20, 44], [180, 196], { kind: 'wall' }),
    block([2.2, 5.2], [20, 44], [180, 196], { kind: 'wall' }),
    ...lamp(8.5, 47, 197, 50),
    pad(-8.5, 20, 184, 31),
    floor(196, 214, 36, { checkpoint: 0 }),

    // E. The great pit: two swings on the left, or the right wall, the free wall and across.
    ...lamp(-6, 52, 233, 56),
    ...lamp(-6, 53, 264, 56),
    block([1.5, 4], [16, 50], [238, 274], { kind: 'wall' }),
    floor(282, 302, 28, { checkpoint: 0 }),

    // F. Dive down the last slope, then up to the finish: super jump, pad on the left, or red block on the right.
    ramp(0, 24, [309, 18], [349, 6]),
    floor(349, 372, 6),
    pad(-8, 6, 363, 24),
    ...lamp(8, 24, 376, 27),
    floor(372, END, 15),
    block([-3.5, 3.5], [14.5, 15.06], [382, 392], { kind: 'finish' }),
  ],
}
