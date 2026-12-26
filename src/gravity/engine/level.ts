// The course, as data (specs/gravity/game.md rule 13). `s` is the distance along the course; the world z is -s.
import { makeWorld } from './world.ts'
import type { BoxSpec, World } from './world.ts'

/** Towers go down into the mist from their tops. */
const DEEP = -70

type Span = readonly [number, number]

/** An upright block given by its extents. */
function block([x0, x1]: Span, [y0, y1]: Span, [s0, s1]: Span, extra: Partial<BoxSpec> = {}): BoxSpec {
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: -(s0 + s1) / 2, w: x1 - x0, h: y1 - y0, d: s1 - s0, ...extra }
}

/** A slab whose top runs from (s0, y0) to (s1, y1). The lower end is sunk a little into what it meets. */
function ramp(x: number, w: number, [s0, y0]: Span, [s1, y1]: Span, thick = 1.6): BoxSpec {
  const pitch = Math.atan2(y1 - y0, s1 - s0)
  const sink = 0.4
  const length = Math.hypot(s1 - s0, y1 - y0) + sink
  // Shift towards the lower end by half the extra length, then down by half the thickness along the normal.
  const shift = ((y1 < y0 ? 1 : -1) * sink) / 2
  return {
    x,
    y: (y0 + y1) / 2 + Math.sin(pitch) * shift - (Math.cos(pitch) * thick) / 2,
    z: -((s0 + s1) / 2 + Math.cos(pitch) * shift) - (Math.sin(pitch) * thick) / 2,
    w,
    h: thick,
    d: length,
    pitch,
  }
}

const anchor = (x: number, y: number, s: number): BoxSpec => ({ x, y, z: -s, w: 1.1, h: 1.1, d: 1.1, yaw: Math.PI / 4, kind: 'anchor' })

/** A post beside the route with an arm that holds an anchor. */
function gallows(x: number, y: number, s: number, base: number, side: number): BoxSpec[] {
  return [
    block([x + side - 0.6, x + side + 0.6], [base, y + 2.6], [s - 0.6, s + 0.6]),
    block([Math.min(x - 0.6, x + side), Math.max(x + 0.6, x + side)], [y + 1.6, y + 2.6], [s - 0.5, s + 0.5]),
    anchor(x, y, s),
  ]
}

/** A bridge high over a gap, between two far towers, with an anchor under it. */
function bridge(y: number, s: number): BoxSpec[] {
  return [
    block([-34, 34], [y + 2, y + 4.5], [s - 1.6, s + 1.6]),
    block([-0.3, 0.3], [y, y + 2], [s - 0.3, s + 0.3], { ghost: true }),
    block([-44, -33], [DEEP, y + 12], [s - 6, s + 6], { kind: 'tower' }),
    block([33, 44], [DEEP, y + 7], [s - 6, s + 6], { kind: 'tower' }),
    anchor(0, y, s),
  ]
}

function arch(x0: number, x1: number, y: number, s: number, rise: number, extra: Partial<BoxSpec> = {}): BoxSpec[] {
  return [
    block([x0 - 1.4, x0], [y, y + rise], [s - 0.7, s + 0.7], extra),
    block([x1, x1 + 1.4], [y, y + rise], [s - 0.7, s + 0.7], extra),
    block([x0 - 2, x1 + 2], [y + rise, y + rise + 1.4], [s - 1, s + 1], extra),
  ]
}

/** Drawn only: a line of unequal towers on both sides, far enough away that nobody reaches them. */
function skyline(): BoxSpec[] {
  const out: BoxSpec[] = []
  for (let i = 0; i < 44; i++) {
    const side = i % 2 === 0 ? 1 : -1
    // Fixed irrational steps give an uneven but repeatable spread.
    const a = (i * 0.618034) % 1
    const b = (i * 0.414214) % 1
    const x = side * (62 + a * 90)
    const w = 9 + b * 15
    const top = 8 + ((i * 0.732051) % 1) * 62
    const s = -40 + i * 12
    out.push(block([x - w / 2, x + w / 2], [DEEP, top], [s - w / 2, s + w / 2], { ghost: true, kind: 'tower' }))
    if (i % 3 === 0) out.push(block([x - w / 5, x + w / 5], [top, top + 5 + b * 12], [s - w / 5, s + w / 5], { ghost: true }))
  }
  return out
}

/** Thin supports under a ramp, drawn only. */
function piers(x: number, half: number, list: readonly Span[]): BoxSpec[] {
  return list.flatMap(([s, top]) => [-half, half].map((o) => block([x + o - 0.6, x + o + 0.6], [DEEP, top], [s - 0.6, s + 0.6], { ghost: true })))
}

const COURSE: BoxSpec[] = [
  // A. Start tower and the long first slide, with a low lintel over its left half.
  block([-8, 8], [DEEP, 40], [-8, 14], { kind: 'tower', checkpoint: 0 }),
  ...arch(-6, 6, 40, 12, 6),
  ramp(0, 14, [14, 40], [64, 20]),
  ...piers(0, 6, [[28, 32.5], [46, 25.3]]),
  block([-7, 0], [31.1, 34], [39.5, 40.5]),
  block([-7, 7], [DEEP, 20], [64, 92], { kind: 'tower' }),
  ramp(0, 7, [84, 20], [92, 22.6]),

  // B. The gap: two long walls high up, stepping stones and a ramp low down. The wall tops are the shortcut.
  block([-9.2, -6.2], [8, 33], [97, 142], { kind: 'wall' }),
  block([6.2, 9.2], [8, 33], [128, 178], { kind: 'wall' }),
  ...piers(-7.7, 0, [[104, 8], [136, 8]]).filter((_, i) => i % 2 === 0),
  ...piers(7.7, 0, [[142, 8], [174, 8]]).filter((_, i) => i % 2 === 0),
  block([-4, 4], [DEEP, 11], [94, 106], { kind: 'tower' }),
  block([-5, 1], [DEEP, 10], [111, 122], { kind: 'tower' }),
  block([-1, 5], [DEEP, 10], [127, 138], { kind: 'tower' }),
  block([-4, 4], [DEEP, 10], [143, 152], { kind: 'tower' }),
  ramp(0, 6, [150, 10], [170, 20]),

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
]

export function createCourse(): World {
  return makeWorld([...COURSE, ...skyline()], { x: 0, y: 40.2, z: 4, yaw: 0 }, -16)
}
