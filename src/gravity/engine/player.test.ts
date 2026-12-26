import { describe, expect, it } from 'vitest'
import * as C from './constants.ts'
import { courseBot, idleInput, lookAt } from './course-bot.ts'
import { FIRST_LINE } from './maps/first-line.ts'
import { createWorld } from './maps/kit.ts'
import { createPlayer, flatSpeed, speedOf, step } from './player.ts'
import type { Input, Mode, Player } from './player.ts'
import { makeWorld, raycast } from './world.ts'
import type { BoxSpec, World } from './world.ts'

// Forward is -z. The floor's top is y = 0.
const FLOOR: BoxSpec = { x: 0, y: -1, z: 0, w: 400, h: 2, d: 400 }
const slope = (pitch: number): BoxSpec => ({ x: 0, y: -1 / Math.cos(pitch), z: 0, w: 40, h: 2, d: 400, pitch })
const world = (...boxes: BoxSpec[]): World => makeWorld(boxes, { x: 0, y: 0.05, z: 0, yaw: 0 }, -200)

function start(w: World, set: Partial<Player> = {}): Player {
  const p = createPlayer(w)
  Object.assign(p, set)
  return p
}
const press = (set: Partial<Input>): Input => ({ ...idleInput(), ...set })
function run(w: World, p: Player, seconds: number, input: Partial<Input> | ((p: Player) => Input) = {}, each?: (p: Player) => void): void {
  const held = typeof input === 'function' ? null : press(input)
  for (let i = 0; i < Math.round(seconds * C.TICK_RATE); i++) {
    step(w, p, held ?? (input as (p: Player) => Input)(p))
    each?.(p)
  }
}
/** On the floor with a given forward speed, as if running for a while. */
function runner(w: World, speed: number): Player {
  const p = start(w)
  run(w, p, 0.2)
  p.vz = -speed
  p.groundTime = 1
  return p
}

describe('ground (rules 3, 4)', () => {
  const flat = world(FLOOR)
  it('reaches run and sprint speed, and stops without input', () => {
    const p = start(flat)
    run(flat, p, 1, { moveZ: 1 })
    expect(flatSpeed(p)).toBeCloseTo(C.WALK_SPEED, 1)
    run(flat, p, 1, { moveZ: 1, sprint: true })
    expect(flatSpeed(p)).toBeCloseTo(C.SPRINT_SPEED, 1)
    run(flat, p, 1)
    expect(speedOf(p)).toBe(0)
  })
  it('bleeds extra speed off instead of clamping it', () => {
    const p = runner(flat, 25)
    run(flat, p, 0.5, { moveZ: 1, sprint: true })
    expect(flatSpeed(p)).toBeGreaterThan(19)
    expect(flatSpeed(p)).toBeLessThan(25)
  })
  it('runs faster downhill than uphill', () => {
    const hill = world(slope(0.35))
    const up = start(hill, { y: 0.1 })
    const down = start(hill, { y: 0.1 })
    run(hill, up, 1, { moveZ: 1, sprint: true })
    run(hill, down, 1, { moveZ: -1, sprint: true })
    expect(speedOf(down)).toBeGreaterThan(speedOf(up) + 2)
  })
  it('stands still on flat ground and on a slope (GL-AC-2)', () => {
    for (const w of [flat, world(slope(0.4))]) {
      const p = start(w, { y: 0.1 })
      run(w, p, 0.5)
      const { x, y, z } = p
      run(w, p, 3)
      expect(p.grounded).toBe(true)
      expect(Math.hypot(p.x - x, p.y - y, p.z - z)).toBeLessThan(1e-3)
    }
  })
  it('keeps its speed from flat ground onto a ramp and over a downhill crest', () => {
    for (const pitch of [0.35, -0.35]) {
      const ramp: BoxSpec = { x: 0, y: Math.sin(pitch) * 20 - Math.cos(pitch), z: -10 - Math.cos(pitch) * 20 - Math.sin(pitch), w: 20, h: 2, d: 40, pitch }
      const w = world({ ...FLOOR, z: 90, d: 200 }, ramp)
      const p = runner(w, 14)
      let previous = 14
      run(w, p, 1.2, { slide: true }, () => {
        if (p.mode === 'sliding') expect(Math.abs(speedOf(p) - previous)).toBeLessThan(1.2)
        previous = speedOf(p)
      })
      expect(p.grounded).toBe(true)
      expect(Math.sign(p.y)).toBe(Math.sign(pitch))
    }
  })
})

describe('slide (rule 5)', () => {
  const flat = world(FLOOR)
  it('gains speed downhill, loses it uphill and slowly on the flat', () => {
    const hill = world(slope(0.35))
    const down = start(hill, { y: 0.1 })
    run(hill, down, 0.2)
    down.vz = 8
    run(hill, down, 2, { slide: true })
    expect(down.mode).toBe('sliding')
    expect(speedOf(down)).toBeGreaterThan(18)
    const up = start(hill, { y: 0.1 })
    run(hill, up, 0.2)
    up.vz = -20
    run(hill, up, 1, { slide: true })
    expect(speedOf(up)).toBeLessThan(13)
    const level = runner(flat, 20)
    run(flat, level, 1, { slide: true })
    expect(flatSpeed(level)).toBeGreaterThan(15)
    expect(flatSpeed(level)).toBeLessThan(18)
  })
  it('steers without gaining speed', () => {
    const p = runner(flat, 18)
    run(flat, p, 0.6, { slide: true, moveX: 1 })
    expect(p.vx).toBeGreaterThan(5)
    expect(speedOf(p)).toBeLessThan(18)
  })
  it('passes a low gap that blocks a standing player, and stays low under it', () => {
    const w = world(FLOOR, { x: 0, y: 2.2, z: -12, w: 20, h: 2, d: 8 })
    const p = runner(w, 14)
    run(w, p, 0.65, { slide: true })
    run(w, p, 0.1)
    expect(p.low).toBe(true)
    run(w, p, 1.2, { moveZ: 1 })
    expect(p.z).toBeLessThan(-16)
    expect(p.low).toBe(false)
    const standing = runner(w, 10)
    run(w, standing, 2, { moveZ: 1 })
    expect(standing.z).toBeGreaterThan(-8)
  })
  it('gives the entry push once per cooldown', () => {
    const p = runner(flat, 8)
    run(flat, p, 0.05, { slide: true })
    expect(speedOf(p)).toBeGreaterThan(11)
    run(flat, p, 0.3)
    const before = speedOf(p)
    run(flat, p, 0.05, { slide: true })
    expect(speedOf(p)).toBeLessThan(before)
  })
})

describe('jump and hop (rules 4, 6)', () => {
  const flat = world(FLOOR)
  it('keeps horizontal speed out of a slide', () => {
    const p = runner(flat, 20)
    run(flat, p, 0.3, { slide: true })
    const before = flatSpeed(p)
    run(flat, p, 1 / 120, { slide: true, jump: true })
    expect(p.grounded).toBe(false)
    expect(p.vy).toBeGreaterThan(7)
    expect(flatSpeed(p)).toBeGreaterThan(before - 0.2)
  })
  // Above 15 m/s, where a new slide gives no push that would hide the difference.
  it('rewards a jump timed with the landing over a late one', () => {
    const hop = (delay: number): number => {
      const p = runner(flat, 18)
      let landed = -1
      run(flat, p, 1.6, (q) => {
        if (landed < 0 && q.landTick > 0) landed = q.tick
        return press({ slide: true, jump: q.tick < 28 || (landed > 0 && q.tick >= landed + delay) })
      })
      return flatSpeed(p)
    }
    expect(hop(0)).toBeGreaterThan(hop(40) + 1)
  })
  it('never turns a plain fall onto flat ground into speed, whatever the height', () => {
    for (let i = 0; i < 60; i++) {
      const p = start(flat, { y: 2 + i * 0.013, vz: -18, airTime: 1 })
      while (!p.grounded) step(flat, p, press({ slide: true }))
      expect(p.vy).toBeCloseTo(0, 6)
      const landed = flatSpeed(p)
      run(flat, p, 0.1, { slide: true })
      expect(flatSpeed(p)).toBeLessThan(landed)
    }
  })
  it('bunny hops while jump is held at speed: keeps the speed, counts the chain, gains only from timed presses', () => {
    const chain = (jump: (q: Player) => boolean): Player => {
      const p = runner(flat, 14)
      run(flat, p, 3.2, (q) => press({ slide: true, jump: jump(q) }))
      return p
    }
    const held = chain(() => true)
    expect(held.hops).toBeGreaterThan(2)
    expect(flatSpeed(held)).toBeGreaterThan(13)
    // A new press just before each landing.
    const timed = chain((q) => q.tick < 28 || (q.vy < 0 && q.y < 0.3) || q.grounded)
    expect(flatSpeed(timed)).toBeGreaterThan(flatSpeed(held) + 1)
    // Slow, a held key does not bounce, and standing on the ground ends the chain.
    const slow = runner(flat, 5)
    run(flat, slow, 2, { jump: true })
    expect([slow.grounded, slow.hops]).toEqual([true, 0])
    run(flat, held, 2)
    expect(held.hops).toBe(0)
  })
  it('accepts a press just before landing and just after leaving a ledge, and no later', () => {
    const p = start(flat, { y: 1 })
    let peak = 0
    run(flat, p, 0.9, (q) => press({ jump: q.y < 0.5 || q.vy > 0 }), () => (peak = p.vy > 0 ? Math.max(peak, p.y) : peak))
    expect(peak).toBeGreaterThan(1.2)
    const ledge = (wait: number): number => {
      const w = world({ x: 0, y: -1, z: 0, w: 10, h: 2, d: 10 })
      const q = runner(w, 7)
      while (q.grounded) step(w, q, press({ moveZ: 1 }))
      run(w, q, wait, { moveZ: 1 })
      step(w, q, press({ moveZ: 1, jump: true }))
      return q.vy
    }
    expect(ledge(0.08)).toBeGreaterThan(6)
    expect(ledge(0.2)).toBeLessThan(0)
  })
  it('a chain of slide jumps never passes the soft cap', () => {
    const p = runner(flat, 14)
    run(flat, p, 9, (q) => press({ moveZ: 1, slide: true, jump: q.tick % 4 < 2 }), () => expect(flatSpeed(p)).toBeLessThan(C.SPEED_SOFT_CAP + 0.1))
    expect(flatSpeed(p)).toBeGreaterThan(14)
  })
})

describe('air (rule 10)', () => {
  const empty = world()
  it('keeps momentum when input stops or changes', () => {
    const p = start(empty, { y: 100, vz: -20 })
    run(empty, p, 0.5)
    expect(-p.vz).toBeGreaterThan(19)
    run(empty, p, 0.2, { moveX: 1 })
    run(empty, p, 0.2, { moveX: -1 })
    expect(flatSpeed(p)).toBeGreaterThan(18)
  })
  it('gains speed from strafing with the turn, more than from holding forward', () => {
    const forward = start(empty, { y: 100, vz: -14 })
    run(empty, forward, 1, { moveZ: 1 })
    const strafe = start(empty, { y: 100, vz: -14 })
    // The camera trails the flight path a little while it turns with the strafe key.
    run(empty, strafe, 1, (q) => press({ moveX: 1, yaw: Math.atan2(-q.vx, -q.vz) + 0.15 }))
    expect(flatSpeed(strafe)).toBeGreaterThan(flatSpeed(forward) + 0.5)
  })
  it('stops gaining at the soft cap but keeps higher speed', () => {
    const p = start(empty, { y: 100, vz: -30 })
    run(empty, p, 0.5, (q) => press({ moveX: 1, yaw: Math.atan2(-q.vx, -q.vz) }))
    expect(flatSpeed(p)).toBeLessThanOrEqual(30)
    expect(flatSpeed(p)).toBeGreaterThan(28)
  })
})

describe('walls (rules 7, 8)', () => {
  // A long wall whose face is x = 2, facing -x.
  const WALL: BoxSpec = { x: 3, y: 10, z: -50, w: 2, h: 40, d: 200 }
  const single = world(WALL)
  const flying = { x: 1.2, y: 10, vx: 6, vz: -14, vy: 2, airTime: 1 }
  const held = { moveZ: 1, moveX: 0.3 }
  it('runs along the wall, keeps speed and falls far less than in free flight', () => {
    const p = start(single, flying)
    run(single, p, 1, held)
    expect(p.mode).toBe('wallrunning')
    expect(-p.vz).toBeGreaterThan(13.9)
    expect(p.y).toBeGreaterThan(9)
  })
  it('ends when slow, when steering away, at the end of the wall and after its time', () => {
    const slow = start(single, { ...flying, vz: -3, vx: 1 })
    run(single, slow, 0.5, { moveX: 1 })
    expect(slow.mode).toBe('airborne')
    const away = start(single, flying)
    run(single, away, 0.5, held)
    run(single, away, 0.1, { moveX: -1 })
    expect(away.mode).toBe('airborne')
    expect(-away.vz).toBeGreaterThan(13)
    const short = world({ ...WALL, z: 0, d: 20 })
    const end = start(short, flying)
    run(short, end, 1, held)
    expect(end.mode).toBe('airborne')
    expect(-end.vz).toBeGreaterThan(13)
    const long = start(single, flying)
    run(single, long, C.WALL_TIME + 0.3, held)
    expect(long.mode).toBe('airborne')
  })
  it('bounces away and up, keeps the speed along the wall and returns speed into it', () => {
    const p = start(single, flying)
    run(single, p, 0.5, held)
    const along = p.vz
    run(single, p, 1 / 120, { jump: true })
    expect(p.vx).toBeLessThan(-C.WALL_JUMP_OUT + 0.5)
    expect(p.vy).toBeGreaterThan(8)
    expect(Math.abs(p.vz - along)).toBeLessThan(0.3)
    const fast = start(single, { x: 0, y: 10, vx: 20, airTime: 1 })
    run(single, fast, 0.1, (q) => press({ jump: q.x > 1.4 }))
    expect(fast.vx).toBeLessThan(-14)
  })
  it('lets the held direction shape the bounce', () => {
    const bounce = (moveZ: number): number => {
      const p = start(single, { x: 1.55, y: 10, vz: -8, airTime: 1 })
      run(single, p, 1 / 120, { jump: true, moveZ })
      return -p.vz
    }
    expect(bounce(1)).toBeGreaterThan(bounce(0) + 2)
    expect(bounce(-1)).toBeLessThan(bounce(0) - 2)
  })
  it('climbs between two walls but not on one', () => {
    const climb = (w: World, move: (q: Player) => number): number => {
      const p = start(w, { x: 0, y: 10, vx: 8, airTime: 1 })
      let top = 0
      run(w, p, 4, (q) => press({ moveX: move(q), jump: q.tick % 4 < 2 && Math.abs(q.x) > 1.2 }), () => (top = Math.max(top, p.y)))
      return top
    }
    const shaft = world(WALL, { ...WALL, x: -3 })
    expect(climb(shaft, (q) => Math.sign(q.vx))).toBeGreaterThan(22)
    expect(climb(single, () => 1)).toBeLessThan(18)
  })
})

describe('grapple (rule 9)', () => {
  const ceiling = world({ x: 0, y: 40.5, z: -20, w: 1, h: 1, d: 1 }, { x: 0, y: 3, z: 60, w: 40, h: 2, d: 10 })
  const hang = (set: Partial<Player> = {}): Player => start(ceiling, { y: 20, airTime: 1, ...set })
  const pull = (p: Player): Input => {
    const input = press({ grapple: true })
    lookAt(input, p, 0, 40, 20)
    return input
  }
  it('attaches in the air to what the camera points at, and to nothing out of range', () => {
    const p = hang()
    step(ceiling, p, pull(p))
    expect(p.mode).toBe('grappling')
    expect(p.ropeY).toBeCloseTo(40, 0)
    const far = hang({ y: -20 })
    step(ceiling, far, pull(far))
    expect(far.mode).toBe('airborne')
  })
  it('holds only anchors where the map says so', () => {
    const boxes: BoxSpec[] = [{ x: 0, y: 40.5, z: -20, w: 6, h: 1, d: 6 }, { x: 12, y: 30, z: -20, w: 1, h: 1, d: 1, kind: 'anchor' }]
    const w = makeWorld(boxes, { x: 0, y: 20, z: 0, yaw: 0 }, -200, true)
    const p = start(w, { y: 20, airTime: 1 })
    step(w, p, pull(p))
    expect(p.mode).toBe('airborne')
    step(w, p, idleInput())
    const aim = press({ grapple: true })
    lookAt(aim, p, 12, 30, 20)
    step(w, p, aim)
    expect([p.mode, p.ropeX]).toEqual(['grappling', 12])
  })
  it('swings past the anchor with bounded stretch and speed, and builds speed', () => {
    const p = hang({ vz: -5 })
    let fastest = 0
    run(ceiling, p, 3, pull, () => {
      expect(p.mode).toBe('grappling')
      const d = Math.hypot(p.ropeX - p.x, p.ropeY - p.y - 1.2, p.ropeZ - p.z)
      expect(d - p.ropeLength).toBeLessThan(3)
      fastest = Math.max(fastest, speedOf(p))
    })
    expect(p.z).toBeLessThan(-25)
    expect(fastest).toBeGreaterThan(18)
    expect(fastest).toBeLessThan(30)
  })
  it('does not bounce like a spring when a fall is caught', () => {
    const p = hang({ x: 0, y: 24, z: -20, vy: -20 })
    run(ceiling, p, 4, pull)
    run(ceiling, p, 1, pull, () => expect(Math.abs(p.vy)).toBeLessThan(0.3))
    expect(p.mode).toBe('grappling')
  })
  it('keeps the whole velocity on release', () => {
    const p = hang({ vz: -10 })
    run(ceiling, p, 0.8, pull)
    const { vx, vy, vz } = p
    step(ceiling, p, idleInput())
    expect(p.mode).toBe('airborne')
    expect(Math.hypot(p.vx - vx, p.vy - vy, p.vz - vz)).toBeLessThan(0.3)
    expect(speedOf(p)).toBeGreaterThan(12)
  })
  it('prefers an anchor near the aim, and breaks when geometry blocks the rope', () => {
    const w = world({ x: 1, y: 30, z: -20, w: 1, h: 1, d: 1, kind: 'anchor' }, { x: 0, y: 30, z: -40, w: 60, h: 60, d: 2 })
    const p = start(w, { y: 28, airTime: 1 })
    const aim = (q: Player): Input => {
      const input = press({ grapple: true })
      lookAt(input, q, 0, 30, 20)
      return input
    }
    step(w, p, aim(p))
    expect(p.ropeX).toBe(1)
    const blocked = world({ x: 0, y: 41, z: -20, w: 4, h: 2, d: 4 }, { x: 0, y: 25, z: -10, w: 10, h: 1, d: 6 })
    const q = start(blocked, { y: 15, airTime: 1, mode: 'grappling', ropeX: 0, ropeY: 40, ropeZ: -20, ropeLength: 30, ropeReelTo: 10, heldGrapple: true })
    run(blocked, q, 0.5, pull)
    expect(q.mode).toBe('airborne')
  })
})

describe('dive (rule 11)', () => {
  const empty = world()
  it('turns down, gains speed, and turns the fall into forward speed on release', () => {
    const plain = start(empty, { y: 100, vz: -10, airTime: 1 })
    const p = start(empty, { y: 100, vz: -10, airTime: 1 })
    run(empty, plain, 1)
    run(empty, p, 1, { dive: true })
    expect(p.mode).toBe('diving')
    expect(p.vy).toBeLessThan(-10)
    expect(flatSpeed(p)).toBeGreaterThan(flatSpeed(plain) + 5)
    const before = flatSpeed(p)
    run(empty, p, 0.4)
    expect(p.mode).toBe('airborne')
    expect(flatSpeed(p)).toBeGreaterThan(before + 5)
    expect(p.vy).toBeGreaterThan(-9)
  })
  it('lands in a slide faster than a plain fall does', () => {
    const w = world(FLOOR)
    const land = (input: Partial<Input>): number => {
      const p = start(w, { y: 20, vz: -12, airTime: 1 })
      while (!p.grounded) step(w, p, press(input))
      expect(p.landSpeed).toBeGreaterThan(5)
      return flatSpeed(p)
    }
    expect(land({ dive: true })).toBeGreaterThan(land({ slide: true }) + 8)
  })
  it('a held slide key does not turn a slide jump into a dive', () => {
    const w = world(FLOOR)
    const p = runner(w, 15)
    run(w, p, 0.2, { dive: true })
    expect(p.mode).toBe('sliding')
    run(w, p, 0.3, { dive: true, jump: true })
    expect(p.mode).toBe('airborne')
  })
})

describe('super jump (rule 12)', () => {
  const flat = world(FLOOR)
  const leap = (speed: number, moveZ: number): { height: number; distance: number; left: number } => {
    const p = runner(flat, speed)
    const from = p.z
    let height = 0
    run(flat, p, 1 / 120, { superJump: true, moveZ })
    const left = flatSpeed(p)
    while (!p.grounded) {
      step(flat, p, idleInput())
      height = Math.max(height, p.y)
    }
    return { height, distance: from - p.z, left }
  }
  it('scales with speed and costs some of it', () => {
    expect(leap(24, 0).height).toBeGreaterThan(leap(14, 0).height + 2)
    expect(leap(24, 0).distance).toBeGreaterThan(leap(14, 0).distance + 5)
    expect(leap(24, 0).left).toBeLessThan(15)
  })
  it('goes higher holding back and further holding forward', () => {
    expect(leap(24, -1).height).toBeGreaterThan(leap(24, 0).height + 3)
    expect(leap(24, 1).distance).toBeGreaterThan(leap(24, -1).distance + 3)
  })
  it('needs speed, ground and a cooldown', () => {
    const slow = runner(flat, 8)
    run(flat, slow, 0.1, { superJump: true })
    expect(slow.grounded).toBe(true)
    const air = start(flat, { y: 30, vz: -20, airTime: 1 })
    run(flat, air, 0.1, { superJump: true })
    expect(air.vy).toBeLessThan(0)
    const twice = runner(flat, 24)
    run(flat, twice, 0.05, { superJump: true })
    while (!twice.grounded) step(flat, twice, idleInput())
    twice.vz = -24
    run(flat, twice, 0.05, { superJump: true })
    expect(twice.grounded).toBe(true)
  })
})

describe('collision (GL-AC-2)', () => {
  it('never passes a thin wall or floor at the speed cap', () => {
    const w = world({ x: 0, y: 0, z: -10, w: 60, h: 60, d: 1 }, { x: 0, y: -31, z: 0, w: 60, h: 1, d: 60 })
    for (let i = 0; i < 24; i++) {
      const a = (i / 24 - 0.5) * 2.4
      const wall = start(w, { y: 0, z: i * 0.13, vz: -C.MAX_SPEED * Math.cos(a), vx: C.MAX_SPEED * Math.sin(a) * 0.3 })
      run(w, wall, 0.4, {}, () => expect(wall.z).toBeGreaterThan(-9.5 + C.RADIUS - 0.05))
      const fall = start(w, { y: 0, z: 10 + i * 0.13, vy: -C.MAX_SPEED })
      run(w, fall, 1.2, {}, () => expect(fall.y).toBeGreaterThan(-30.55))
    }
  })
  it('casts rays against turned boxes', () => {
    const w = world({ x: 0, y: 0, z: -10, w: 2, h: 2, d: 2, yaw: Math.PI / 4 })
    expect(raycast(w, 0, 0, 0, 0, 0, -1, 50)).toBeCloseTo(10 - Math.SQRT2, 5)
    expect(raycast(w, 0, 0, 0, 0, 0, 1, 50)).toBe(50)
    expect(raycast(w, 3, 0, 0, 0, 0, -1, 50)).toBe(50)
  })
})

describe('tap strafe (rule 20)', () => {
  const empty = world()
  /** Flight of 0.12 s with D held, looking along the path, tapping every `every` steps. */
  const fly = (every: number, airTime = 0): Player => {
    const p = start(empty, { y: 100, vz: -20, airTime })
    run(empty, p, 0.12, (q) => press({ moveX: 1, tapStrafe: q.tick % every === every - 1 }))
    return p
  }
  const turned = (p: Player): number => Math.atan2(p.vx, -p.vz)
  it('snaps the path to forward and the held side, much quicker than air steering, and keeps speed', () => {
    const tapped = fly(6)
    expect(turned(tapped)).toBeGreaterThan(0.6)
    expect(turned(tapped)).toBeGreaterThan(turned(fly(1000)) * 1.7)
    expect(flatSpeed(tapped)).toBeGreaterThan(18)
  })
  it('turns right round without a side key when the camera looks back', () => {
    const p = start(empty, { y: 100, vz: -20 })
    run(empty, p, 0.5, (q) => press({ yaw: Math.PI - 0.1, tapStrafe: q.tick % 5 === 0 }))
    expect(p.vz).toBeGreaterThan(16)
  })
  it('fades after leaving the ground, and a faster wheel gains nothing', () => {
    expect(turned(fly(6, 2))).toBeCloseTo(turned(fly(1000, 2)), 5)
    expect(turned(fly(1))).toBeLessThan(turned(fly(5)) + 0.05)
  })
  it('does nothing on the ground', () => {
    const flat = world(FLOOR)
    const p = runner(flat, 9)
    const q = runner(flat, 9)
    run(flat, p, 0.2, { moveZ: 1, sprint: true, yaw: 1 })
    run(flat, q, 0.2, { moveZ: 1, sprint: true, yaw: 1, tapStrafe: true })
    expect([q.vx, q.vz]).toEqual([p.vx, p.vz])
  })
})

describe('jump pad (rule 21)', () => {
  const w = world(FLOOR, { x: 0, y: -0.165, z: -10, w: 3.2, h: 0.47, d: 3.2, kind: 'pad', launch: 24 })
  it('throws a runner or slider up and keeps the speed along the ground', () => {
    for (const input of [{ moveZ: 1, sprint: true }, { slide: true }]) {
      const p = runner(w, 12)
      let before = 0
      let top = 0
      run(w, p, 2, input, () => {
        if (p.padTick < 0) before = flatSpeed(p)
        top = Math.max(top, p.y)
      })
      expect(p.padTick).toBeGreaterThan(0)
      expect(top).toBeGreaterThan(11.5)
      expect(flatSpeed(p)).toBeGreaterThan(before - 1.5)
    }
  })
  it('gives one extra jump, which opens the tap strafe window again', () => {
    const p = runner(w, 12)
    run(w, p, 1, { moveZ: 1, sprint: true })
    expect(p.padJump).toBe(true)
    // Long after the launch taps are dead, until the extra jump.
    run(w, p, 1.4)
    expect((p.tick - p.padTick) * C.DT).toBeGreaterThan(C.TAP_FULL_TIME + C.TAP_FADE_TIME)
    run(w, p, 0.05, { moveX: 1, tapStrafe: true })
    expect(p.tapTick).toBeLessThan(0)
    expect(p.vy).toBeLessThan(0)
    const flat = flatSpeed(p)
    run(w, p, 1 / 120, { jump: true })
    expect(p.vy).toBeGreaterThan(9)
    expect(flatSpeed(p)).toBeGreaterThan(flat - 0.2)
    const heading = (): number => Math.atan2(p.vx, -p.vz)
    const before = heading()
    run(w, p, 0.05, { yaw: -before - 1.5, tapStrafe: true })
    expect(Math.abs(heading() - before)).toBeGreaterThan(0.5)
    const rise = p.vy
    run(w, p, 0.05)
    run(w, p, 1 / 120, { jump: true })
    expect(p.vy).toBeLessThan(rise)
  })
  it('keeps the extra jump when jump was pressed just before the pad, and loses it on landing', () => {
    const p = start(w, { y: 1, z: -10 })
    run(w, p, 0.5, (q) => press({ jump: q.y < 0.5 }))
    expect(p.padTick).toBeGreaterThan(0)
    expect(p.padJump).toBe(true)
    run(w, p, 0.6, { moveZ: 1 })
    while (!p.grounded) step(w, p, press({ moveZ: 1 }))
    run(w, p, 0.05)
    expect(p.padJump).toBe(false)
  })
  it('works at the speed cap and from a fall', () => {
    const fast = runner(w, 50)
    run(w, fast, 0.3, { slide: true })
    expect(fast.padTick).toBeGreaterThan(0)
    const fall = start(w, { y: 30, z: -10 })
    run(w, fall, 2.5)
    expect(fall.padTick).toBeGreaterThan(0)
  })
})

describe('finish (rule 13)', () => {
  it('counts at any speed, also when its rim throws the runner over it', () => {
    const w = world(FLOOR, { x: 0, y: -0.22, z: -30, w: 7, h: 0.56, d: 10, kind: 'finish' })
    for (let speed = 6; speed <= 54; speed += 4) {
      const p = runner(w, speed)
      p.startTick = 1
      run(w, p, 6, { slide: true, moveZ: 1 })
      expect(p.finishTick, `${speed} m/s`).toBeGreaterThan(0)
    }
  })
})

describe('clock (rule 13)', () => {
  const flat = world(FLOOR)
  it('starts with any input except looking around', () => {
    const looking = start(flat)
    run(flat, looking, 0.5, (q) => press({ yaw: q.tick / 10, pitch: 0.5, eyeX: q.tick }))
    expect(looking.startTick).toBe(-1)
    const inputs: Partial<Input>[] = [
      { moveX: 1 }, { moveZ: -1 }, { jump: true }, { superJump: true }, { slide: true }, { sprint: true }, { grapple: true }, { dive: true }, { tapStrafe: true },
    ]
    for (const input of inputs) {
      const p = start(flat)
      step(flat, p, press(input))
      expect(p.startTick, JSON.stringify(input)).toBe(1)
    }
  })
})

describe('course (rule 13, GL-AC-3)', () => {
  const course = createWorld(FIRST_LINE)
  const play = (): { p: Player; modes: Set<Mode> } => {
    const p = createPlayer(course)
    const modes = new Set<Mode>()
    while (p.finishTick < 0 && p.tick < 60 * C.TICK_RATE) {
      step(course, p, courseBot(p))
      modes.add(p.mode)
    }
    return { p, modes }
  }
  it('is finished without a fall through inputs only, the same way every time', () => {
    const { p, modes } = play()
    expect(p.finishTick).toBeGreaterThan(0)
    expect(p.respawns).toBe(0)
    expect(p.superTick).toBeGreaterThan(0)
    expect([...modes].sort()).toEqual(['airborne', 'diving', 'grappling', 'grounded', 'sliding', 'wallrunning'])
    expect(play().p).toEqual(p)
  })
  it('returns a falling player to the last checkpoint', () => {
    const p = start(course, { x: 0, y: 21, z: -180 })
    run(course, p, 0.5)
    p.x = 25
    run(course, p, 3)
    expect(p.respawns).toBe(1)
    expect(p.y).toBeCloseTo(20, 0)
    expect(p.z).toBeCloseTo(-189, 0)
  })
})
