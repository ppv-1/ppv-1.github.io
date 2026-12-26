// The second map: a swing, a turn to the right along a wall, a climb, then a long dive onto the last slope. Two or more
// routes through every section. The first half runs at OUT, the second at BACK, side by side.
import { arch, block, DEEP, gallows, pad, piers, ramp, skyline } from './kit.ts'
import type { MapDef } from './kit.ts'

const OUT = -20
const BACK = 22

export const HIGH_DIVE: MapDef = {
  id: 'high-dive',
  version: 1,
  name: 'High Dive',
  hint: 'Swing across, turn right along the wall and climb. Then dive off the top tower and keep the speed to the finish.',
  spawn: { x: OUT, y: 50.2, s: -3, yaw: 0 },
  killY: -30,
  boxes: [
    // A. Start tower and slide.
    block([OUT - 8, OUT + 8], [DEEP, 50], [-8, 12], { kind: 'tower', checkpoint: 0 }),
    ...arch(OUT - 5, OUT + 5, 50, 10, 6),
    ramp(OUT, 12, [12, 50], [72, 26]),
    ...piers(OUT, 5, [[28, 41.5], [50, 32.8]]),
    block([OUT - 6, OUT + 6], [DEEP, 26], [72, 96], { kind: 'tower' }),

    // B. The gap: one swing from the gallows, or stepping stones, then a jump pad or a ramp back up.
    ...gallows(OUT, 47, 122, DEEP, -10),
    block([OUT - 3, OUT + 3], [DEEP, 19], [99, 107], { kind: 'tower' }),
    block([OUT - 1, OUT + 5], [DEEP, 18], [112, 120], { kind: 'tower' }),
    block([OUT - 4, OUT + 2], [DEEP, 17], [125, 134], { kind: 'tower' }),
    ramp(OUT - 1, 5, [132, 17], [150, 26]),
    pad(OUT - 1, 17, 129, 30),

    // C. The turn: run the end wall to the right, or hop over the posts. The far side is lower, as a wall run sinks.
    block([OUT - 8, OUT + 12], [DEEP, 26], [150, 176], { kind: 'tower', checkpoint: -Math.PI / 2 }),
    block([OUT - 8, BACK - 10], [16, 46], [176, 179], { kind: 'wall' }),
    block([-4.5, -1.5], [DEEP, 26], [158, 161]),
    block([2, 5], [DEEP, 25], [158, 161]),
    block([8.5, 12], [DEEP, 24], [158, 161]),

    // D. The climb: a shaft between two walls, the gallows or the jump pad on the left, or the long ramp on the right.
    block([BACK - 10, BACK + 10], [DEEP, 23], [150, 208], { kind: 'tower', checkpoint: 0 }),
    block([BACK - 5.2, BACK - 2.2], [23, 48], [190, 208], { kind: 'wall' }),
    block([BACK + 2.2, BACK + 5.2], [23, 48], [190, 208], { kind: 'wall' }),
    ramp(BACK + 8, 4, [174, 23], [208, 40]),
    ...gallows(BACK - 7.6, 52, 209, 40, -2),
    pad(BACK - 7.6, 23, 194, 30),
    block([BACK - 10, BACK + 10], [DEEP, 40], [208, 228], { kind: 'tower', checkpoint: 0 }),

    // E. The dive, 24 m down onto the slope. The slope is out of sight from the top, so an arch marks where to jump.
    ...arch(BACK - 6, BACK + 6, 40, 227, 6),
    ramp(BACK, 14, [245, 16], [307, -6]),
    ...piers(BACK, 6, [[258, 9.5], [284, 0.3]]),
    block([BACK - 11, BACK + 8], [DEEP, -6], [307, 333], { kind: 'tower' }),

    // F. Up to the finish: a super jump, a second shaft on the left, or the gallows on the right.
    block([BACK - 10.2, BACK - 8.6], [-6, 8], [319, 339.5], { kind: 'wall' }),
    block([BACK - 4.4, BACK - 3], [-6, 8], [319, 339.5], { kind: 'wall' }),
    block([BACK - 11, BACK + 11], [DEEP, 4], [339, 367], { kind: 'tower' }),
    ...gallows(BACK + 7, 17, 342, 4, 2),
    block([BACK - 3.5, BACK + 3.5], [3.5, 4.06], [352, 362], { kind: 'finish' }),
    ...arch(BACK - 3.8, BACK + 3.8, 4, 357, 7),

    ...skyline(-40, 430),
  ],
}
