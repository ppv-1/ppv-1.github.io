// The building blocks of a map (specs/gravity/game.md rule 19). Lengths are metres. `s` is the distance along the course
// and the world z is -s, so a map reads from start to finish. A span is [from, to].
import { makeWorld } from '../world.ts'
import type { BoxSpec, World } from '../world.ts'

export interface MapDef {
  /** Lower-case letters, digits and dashes. Names the leaderboard, so it never changes. */
  id: string
  /** Raise it when a change makes old times unfair: the map then starts an empty leaderboard. */
  version: number
  name: string
  /** One or two sentences on the menu. */
  hint: string
  /** `yaw` 0 looks along the course. */
  spawn: { x: number; y: number; s: number; yaw: number }
  /** Falling below this height returns the player to the last checkpoint. */
  killY: number
  /** Only the red blocks hold a grapple, for a closed map. Without it every surface does. */
  anchorsOnly?: boolean
  /** Everything within 500 m of the origin. One box or more of kind `finish`; `checkpoint` holds the yaw to respawn with. */
  boxes: BoxSpec[]
}

export const createWorld = ({ boxes, spawn, killY, anchorsOnly }: MapDef): World => makeWorld(boxes, { x: spawn.x, y: spawn.y, z: -spawn.s, yaw: spawn.yaw }, killY, anchorsOnly)

export const boardId = (map: MapDef): string => `${map.id}-${map.version}`

/** Towers go down into the mist from their tops. */
export const DEEP = -70

export type Span = readonly [number, number]

/** An upright block given by its extents. */
export function block([x0, x1]: Span, [y0, y1]: Span, [s0, s1]: Span, extra: Partial<BoxSpec> = {}): BoxSpec {
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: -(s0 + s1) / 2, w: x1 - x0, h: y1 - y0, d: s1 - s0, ...extra }
}

/** A slab whose top runs from (s0, y0) to (s1, y1). The lower end is sunk a little into what it meets. */
export function ramp(x: number, w: number, [s0, y0]: Span, [s1, y1]: Span, thick = 1.6): BoxSpec {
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

export const anchor = (x: number, y: number, s: number): BoxSpec => ({ x, y, z: -s, w: 1.1, h: 1.1, d: 1.1, yaw: Math.PI / 4, kind: 'anchor' })

/** A jump pad on a surface at height `y`. `up` is the launch speed: it lifts about up * up / 44 metres (24 is 13 m). */
export const pad = (x: number, y: number, s: number, up: number): BoxSpec => block([x - 1.6, x + 1.6], [y - 0.4, y + 0.07], [s - 1.6, s + 1.6], { kind: 'pad', launch: up })

/** A post beside the route with an arm that holds an anchor. */
export function gallows(x: number, y: number, s: number, base: number, side: number): BoxSpec[] {
  return [
    block([x + side - 0.6, x + side + 0.6], [base, y + 2.6], [s - 0.6, s + 0.6]),
    block([Math.min(x - 0.6, x + side), Math.max(x + 0.6, x + side)], [y + 1.6, y + 2.6], [s - 0.5, s + 0.5]),
    anchor(x, y, s),
  ]
}

/** A bridge high over a gap, between two far towers, with an anchor under it. */
export function bridge(y: number, s: number): BoxSpec[] {
  return [
    block([-34, 34], [y + 2, y + 4.5], [s - 1.6, s + 1.6]),
    block([-0.3, 0.3], [y, y + 2], [s - 0.3, s + 0.3], { ghost: true }),
    block([-44, -33], [DEEP, y + 12], [s - 6, s + 6], { kind: 'tower' }),
    block([33, 44], [DEEP, y + 7], [s - 6, s + 6], { kind: 'tower' }),
    anchor(0, y, s),
  ]
}

export function arch(x0: number, x1: number, y: number, s: number, rise: number, extra: Partial<BoxSpec> = {}): BoxSpec[] {
  return [
    block([x0 - 1.4, x0], [y, y + rise], [s - 0.7, s + 0.7], extra),
    block([x1, x1 + 1.4], [y, y + rise], [s - 0.7, s + 0.7], extra),
    block([x0 - 2, x1 + 2], [y + rise, y + rise + 1.4], [s - 1, s + 1], extra),
  ]
}

/** Drawn only: a line of unequal towers on both sides from one distance to another, too far out for anyone to reach.
 * A wide course gives its `middle` and how far it `spread`s to each side. */
export function skyline(from: number, to: number, middle = 0, spread = 0): BoxSpec[] {
  const out: BoxSpec[] = []
  for (let i = 0; from + i * 12 < to; i++) {
    const side = i % 2 === 0 ? 1 : -1
    // Fixed irrational steps give an uneven but repeatable spread.
    const a = (i * 0.618034) % 1
    const b = (i * 0.414214) % 1
    const x = middle + side * (62 + spread + a * 90)
    const w = 9 + b * 15
    const top = 8 + ((i * 0.732051) % 1) * 62
    const s = from + i * 12
    out.push(block([x - w / 2, x + w / 2], [DEEP, top], [s - w / 2, s + w / 2], { ghost: true, kind: 'tower' }))
    if (i % 3 === 0) out.push(block([x - w / 5, x + w / 5], [top, top + 5 + b * 12], [s - w / 5, s + w / 5], { ghost: true }))
  }
  return out
}

/** Thin supports under a ramp, drawn only. */
export function piers(x: number, half: number, list: readonly Span[]): BoxSpec[] {
  return list.flatMap(([s, top]) => [-half, half].map((o) => block([x + o - 0.6, x + o + 0.6], [DEEP, top], [s - 0.6, s + 0.6], { ghost: true })))
}

/** A red block on a rod under a ceiling at height `under`. */
export const lamp = (x: number, y: number, s: number, under: number): BoxSpec[] => [block([x - 0.15, x + 0.15], [y, under], [s - 0.15, s + 0.15]), anchor(x, y, s)]

/** The parts of a closed hall that runs along the course, `half` to each side of the middle and up to `top`. */
export function hall(half: number, top: number, [from, to]: Span) {
  return {
    /** Runnable side walls and both ends. */
    shell: [
      block([-half - 2, -half], [-40, top], [from, to], { kind: 'wall' }),
      block([half, half + 2], [-40, top], [from, to], { kind: 'wall' }),
      block([-half, half], [DEEP, top], [from, from + 2]),
      block([-half, half], [DEEP, top], [to - 2, to]),
    ],
    /** Ground from wall to wall. */
    floor: (s0: number, s1: number, y: number, extra: Partial<BoxSpec> = {}): BoxSpec => block([-half, half], [DEEP, y], [s0, s1], extra),
    /** Ceiling from wall to wall, down to height `y`. Every stretch needs one, or the hall is open. */
    lid: (s0: number, s1: number, y: number): BoxSpec => block([-half, half], [y, top], [s0, s1]),
    /** A cross beam whose underside is 1.5 m above `y`: only a slide passes. */
    beam: (s: number, y: number, up: number): BoxSpec => block([-half, half], [y + 1.5, up], [s - 0.5, s + 0.5]),
  }
}
