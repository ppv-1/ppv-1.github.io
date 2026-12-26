// The first map: slide, wall runs, a shaft, two swings and a super jump, with at least two routes through each section.
import { arch, block, bridge, DEEP, gallows, pad, piers, ramp, skyline } from './kit.ts'
import type { MapDef } from './kit.ts'

export const FIRST_LINE: MapDef = {
  id: 'first-line',
  version: 1,
  name: 'First Line',
  hint: 'Slide off the first tower and keep your speed to the red checkered pad. Red blocks hold a grapple best.',
  spawn: { x: 0, y: 40.2, s: -4, yaw: 0 },
  killY: -16,
  boxes: [
    // A. Start tower and the long first slide, with a low lintel over its left half.
    block([-8, 8], [DEEP, 40], [-8, 14], { kind: 'tower', checkpoint: 0 }),
    ...arch(-6, 6, 40, 12, 6),
    ramp(0, 14, [14, 40], [64, 20]),
    ...piers(0, 6, [[28, 32.5], [46, 25.3]]),
    block([-7, 0], [31.1, 34], [39.5, 40.5]),
    block([-7, 7], [DEEP, 20], [64, 92], { kind: 'tower' }),
    ramp(0, 7, [84, 20], [92, 22.6]),

    // B. The gap: two long walls high up, stepping stones, a ramp and a jump pad low down. The wall tops are the shortcut.
    block([-9.2, -6.2], [8, 33], [97, 142], { kind: 'wall' }),
    block([6.2, 9.2], [8, 33], [128, 178], { kind: 'wall' }),
    ...piers(-7.7, 0, [[104, 8], [136, 8]]).filter((_, i) => i % 2 === 0),
    ...piers(7.7, 0, [[142, 8], [174, 8]]).filter((_, i) => i % 2 === 0),
    block([-4, 4], [DEEP, 11], [94, 106], { kind: 'tower' }),
    block([-5, 1], [DEEP, 10], [111, 122], { kind: 'tower' }),
    block([-1, 5], [DEEP, 10], [127, 138], { kind: 'tower' }),
    block([-4, 4], [DEEP, 10], [143, 152], { kind: 'tower' }),
    ramp(0, 6, [150, 10], [170, 20]),
    pad(-2, 10, 147, 31),

    // C. The shaft: bounce up between two walls, swing up from the gallows, or walk the long ramp on the right.
    block([-10, 17], [DEEP, 20], [170, 208], { kind: 'tower', checkpoint: 0 }),
    block([-5.2, -2.2], [20, 40], [190, 208], { kind: 'wall' }),
    block([2.2, 5.2], [20, 40], [190, 208], { kind: 'wall' }),
    ramp(14, 5, [174, 20], [208, 32]),
    ...gallows(-7.6, 44, 209, 32, -2),
    block([-10, 17], [DEEP, 32], [208, 230], { kind: 'tower', checkpoint: 0 }),

    // D. Two swings over the drop, or a dive onto the slope below and a super jump out of it.
    ...bridge(54, 254),
    ...bridge(51, 292),
    ramp(0, 13, [238, 20], [288, 6]),
    ...piers(0, 5, [[250, 15], [272, 9]]),
    block([-6.5, 6.5], [DEEP, 6], [288, 312], { kind: 'tower' }),
    ramp(0, 6, [304, 6], [312, 9]),
    block([-10, 10], [DEEP, 20], [320, 342], { kind: 'tower', checkpoint: 0 }),
    ...gallows(8, 33, 322, 20, 2),

    // E. The last run-up. Over the gap: a super jump, a second shaft on the left, or the gallows on the right.
    ramp(0, 12, [342, 20], [382, 6]),
    ...piers(0, 5, [[356, 14], [370, 9]]),
    block([-10, 8], [DEEP, 6], [382, 402], { kind: 'tower' }),
    block([-10.2, -8.6], [6, 20], [388, 408.5], { kind: 'wall' }),
    block([-4.4, -3], [6, 20], [388, 408.5], { kind: 'wall' }),
    block([-11, 11], [DEEP, 16], [408, 436], { kind: 'tower' }),
    ...gallows(7, 29, 411, 16, 2),
    block([-3.5, 3.5], [15.5, 16.06], [421, 431], { kind: 'finish' }),
    ...arch(-3.8, 3.8, 16, 426, 7),

    ...skyline(-40, 488),
  ],
}
