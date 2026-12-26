// Open. Swing after swing under high bridges. A narrow beam beside every gap is the slow way, on foot.
import { arch, block, bridge, DEEP, piers, ramp, skyline } from './kit.ts'
import type { MapDef } from './kit.ts'

/** A walkway one and a half metres wide on the right of a gap. */
const wire = (s0: number, s1: number, y: number) => block([5, 6.5], [y - 0.8, y], [s0, s1])
const tower = (s0: number, s1: number, y: number) => block([-8, 8], [DEEP, y], [s0, s1], { kind: 'tower', checkpoint: 0 })

export const HIGHWIRE: MapDef = {
  id: 'highwire',
  version: 1,
  name: 'Highwire',
  hint: 'Red block after red block: let go on the way up and catch the next. The thin beams on the right are for walking.',
  spawn: { x: 0, y: 40.2, s: -3, yaw: 0 },
  killY: -16,
  boxes: [
    tower(-8, 12, 40),
    ...arch(-6, 6, 40, 6, 6),
    // Two single swings.
    ...bridge(61, 38),
    wire(12, 64, 40),
    tower(64, 82, 40),
    ...bridge(62, 108),
    wire(82, 134, 40),
    tower(134, 152, 40),
    // Slide, then three in a row without ground.
    ramp(0, 13, [152, 40], [202, 20]),
    ...piers(0, 5, [[166, 33], [186, 25]]),
    block([-8, 8], [DEEP, 20], [202, 222], { kind: 'tower', checkpoint: 0 }),
    ...bridge(43, 248),
    ...bridge(44, 286),
    ...bridge(45, 324),
    wire(222, 352, 20),
    block([-9, 9], [DEEP, 20], [352, 382], { kind: 'tower' }),
    block([-3.5, 3.5], [19.5, 20.06], [364, 374], { kind: 'finish' }),
    ...arch(-3.8, 3.8, 20, 369, 7),
    ...skyline(-40, 460),
  ],
}
