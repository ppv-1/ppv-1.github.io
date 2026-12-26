// Closed. One tall room, climbed from side to side: every ledge is above the one across the drop.
import { block, hall, lamp, pad } from './kit.ts'
import type { MapDef } from './kit.ts'

const TOP = 96
const { shell, floor, lid } = hall(10, TOP, [-4, 40])
/** Near ledges end at 10, far ones begin at 26. The yaw looks at the next ledge. */
const near = (y: number) => block([-10, 10], [y - 2, y], [-2, 10], { checkpoint: 0 })
const far = (y: number) => block([-10, 10], [y - 2, y], [26, 38], { checkpoint: Math.PI })

export const THE_WELL: MapDef = {
  id: 'the-well',
  version: 1,
  name: 'The Well',
  hint: 'Straight up. Cross the drop from ledge to ledge: pads, red blocks and one shaft to bounce through.',
  spawn: { x: 0, y: 10.2, s: 1, yaw: 0 },
  killY: -12,
  anchorsOnly: true,
  boxes: [
    ...shell,
    lid(-2, 38, 90),
    floor(-2, 12, 10, { checkpoint: 0 }),
    // 1. A pad straight across.
    pad(0, 10, 10, 27),
    far(22),
    // 2. A red block over the drop, or the pad in the corner.
    ...lamp(4, 52, 13, 90),
    pad(-7, 22, 28, 31),
    near(36),
    // 3. The shaft, or the pad in the corner.
    block([-5.2, -2.2], [36, 60], [3, 26], { kind: 'wall' }),
    block([2.2, 5.2], [36, 60], [3, 26], { kind: 'wall' }),
    pad(-7.6, 36, 8, 31),
    far(50),
    // 4. Back once more by pad.
    pad(0, 50, 28, 30),
    near(62),
    // 5. The last red block, high under the ceiling, or a pad in the corner.
    ...lamp(0, 87, 21, 90),
    pad(-7, 62, 8, 28),
    block([-10, 10], [68, 70], [26, 38]),
    block([-3, 3], [69.5, 70.06], [30, 36], { kind: 'finish' }),
  ],
}
