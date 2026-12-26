// Closed. A chute of three long slopes with low beams, posts to steer around and two gaps to clear at speed.
import { block, hall, lamp, pad, ramp } from './kit.ts'
import type { MapDef } from './kit.ts'

const { shell, floor, lid, beam } = hall(8, 110, [-10, 304])

export const SLIPWAY: MapDef = {
  id: 'slipway',
  version: 1,
  name: 'Slipway',
  hint: 'Stay low and let it run. Slide under the beams, steer past the posts and carry the speed over the gaps.',
  spawn: { x: 0, y: 92.2, s: -3, yaw: 0 },
  killY: -14,
  anchorsOnly: true,
  boxes: [
    ...shell,
    // The ceiling follows the slopes down in steps.
    lid(-8, 24, 99),
    lid(24, 44, 92),
    lid(44, 64, 84),
    lid(64, 104, 80),
    lid(104, 124, 69),
    lid(124, 144, 61),
    lid(144, 200, 53),
    lid(200, 222, 37),
    lid(222, 302, 32),

    // First slope: one beam, then a gap.
    floor(-8, 8, 92, { checkpoint: 0 }),
    ramp(0, 16, [8, 92], [68, 68]),
    beam(38, 80, 93),
    floor(68, 82, 68, { checkpoint: 0 }),
    ...lamp(0, 78, 91, 80),
    // Second slope: a post in the middle, then posts on both sides, then a gap.
    floor(96, 104, 62),
    ramp(0, 16, [104, 62], [164, 38]),
    block([-2, 2], [44, 61], [134, 135.5]),
    block([-8, -5], [36, 53], [156, 157.5]),
    block([5, 8], [36, 53], [156, 157.5]),
    floor(164, 176, 38, { checkpoint: 0 }),
    ...lamp(0, 50, 184, 53),
    // Third slope: a beam at full speed, then up to the finish.
    floor(189, 201, 30),
    ramp(0, 16, [201, 30], [246, 12]),
    beam(228, 19.2, 33),
    floor(246, 272, 12),
    pad(-5, 12, 264, 24),
    ...lamp(5, 29, 276, 32),
    floor(272, 302, 21),
    block([-3.5, 3.5], [20.5, 21.06], [284, 294], { kind: 'finish' }),
  ],
}
