// Closed. A narrow hall made for wall runs: blocks on one side, then the other, force a jump across every time.
import { block, hall, lamp, pad, ramp } from './kit.ts'
import type { MapDef } from './kit.ts'

const HALF = 4.5
const { shell, floor, lid, beam } = hall(HALF, 60, [-10, 318])
/** Juts out from one wall and leaves the other free. */
const stop = (side: 1 | -1, s: number) => block(side < 0 ? [-HALF, -0.5] : [0.5, HALF], [-40, 46], [s, s + 2])

export const CROSSWALL: MapDef = {
  id: 'crosswall',
  version: 1,
  name: 'Crosswall',
  hint: 'Run the wall, jump across before the block, run the other wall. The first hall has a floor below; the second does not.',
  spawn: { x: 0, y: 30.2, s: -3, yaw: 0 },
  killY: -14,
  anchorsOnly: true,
  boxes: [
    ...shell,
    lid(-8, 222, 46),
    lid(222, 246, 38),
    lid(246, 268, 30),
    lid(268, 316, 46),
    // First hall: a fall lands on the lower floor, and a pad at its end leads back up.
    floor(-8, 10, 30, { checkpoint: 0 }),
    floor(10, 104, 20),
    stop(-1, 34),
    stop(1, 58),
    stop(-1, 82),
    pad(1.5, 20, 95, 25),
    floor(104, 120, 30, { checkpoint: 0 }),
    // Second hall: nothing below, two red blocks to save a run.
    stop(1, 144),
    stop(-1, 168),
    stop(1, 192),
    ...lamp(-2, 43, 137, 46),
    ...lamp(2, 43, 180, 46),
    floor(210, 222, 30, { checkpoint: 0 }),
    // A slide under a beam, then the shaft up to the finish.
    ramp(0, 9, [222, 30], [262, 14]),
    beam(250, 18.8, 31),
    floor(262, 288, 14),
    block([-HALF, -2.2], [14, 38], [270, 288], { kind: 'wall' }),
    block([2.2, HALF], [14, 38], [270, 288], { kind: 'wall' }),
    ...lamp(0, 43, 286, 46),
    floor(288, 316, 30),
    block([-3.5, 3.5], [29.5, 30.06], [298, 308], { kind: 'finish' }),
  ],
}
