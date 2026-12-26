// The movement simulation (specs/gravity/game.md rules 1 to 12). One velocity vector; every move adds to it or turns it.
import * as C from './constants.ts'
import { boxDistance, createContact, raycast } from './world.ts'
import type { Box, World } from './world.ts'

export type Mode = 'grounded' | 'sliding' | 'airborne' | 'wallrunning' | 'grappling' | 'diving'

/** Held state of every control for one step. The simulation finds the press edges itself. */
export interface Input {
  /** Right is +1. */
  moveX: number
  /** Forward is +1. */
  moveZ: number
  yaw: number
  /** Up is positive. */
  pitch: number
  jump: boolean
  superJump: boolean
  slide: boolean
  sprint: boolean
  grapple: boolean
  /** Dives in the air and slides on the ground. */
  dive: boolean
  /** One tap of forward in the air: true for a single step per notch of the wheel. */
  tapStrafe: boolean
  /** Where the camera is: the grapple ray starts there. */
  eyeX: number
  eyeY: number
  eyeZ: number
}

export interface Player {
  tick: number
  mode: Mode
  /** Feet. `p*` is the position one step ago, for interpolation. */
  x: number
  y: number
  z: number
  px: number
  py: number
  pz: number
  vx: number
  vy: number
  vz: number
  low: boolean
  grounded: boolean
  /** Ground normal while grounded. */
  gx: number
  gy: number
  gz: number
  groundTime: number
  airTime: number
  /** Seconds left of each window or cooldown. */
  jumpBuffer: number
  superBuffer: number
  coyote: number
  slidePushWait: number
  superWait: number
  ropeWait: number
  diveRecover: number
  /** Last touched wall: horizontal unit normal, box, seconds since touch, speed into it at the touch. */
  wx: number
  wz: number
  wallId: number
  wallSince: number
  wallInto: number
  wallTime: number
  /** The wall last jumped from or left, for the re-entry delay and the repeat penalty. */
  usedWall: number
  usedWallSince: number
  usedWallCount: number
  ropeX: number
  ropeY: number
  ropeZ: number
  ropeLength: number
  ropeReelTo: number
  ropeBlocked: number
  /** Feedback for the shell: ticks of the last landing, rope hit and jump, and the landing speed. */
  landTick: number
  landSpeed: number
  ropeTick: number
  jumpTick: number
  superTick: number
  tapTick: number
  /** The last pad launch or the extra jump after it. */
  padTick: number
  /** A pad gave an extra jump that is not used yet. */
  padJump: boolean
  /** Bunny hops in a row: jumps straight off a landing at speed. */
  hops: number
  /** -1 until the player's first input other than looking; then the tick the run began. */
  startTick: number
  finishTick: number
  spawnX: number
  spawnY: number
  spawnZ: number
  spawnYaw: number
  /** Counts respawns, so the shell can turn the camera. */
  respawns: number
  heldJump: boolean
  heldSuper: boolean
  heldGrapple: boolean
  heldDive: boolean
}

const NEVER = -100_000

export function createPlayer(world: World): Player {
  const s = world.spawn
  return {
    tick: 0, mode: 'airborne', x: s.x, y: s.y, z: s.z, px: s.x, py: s.y, pz: s.z, vx: 0, vy: 0, vz: 0,
    low: false, grounded: false, gx: 0, gy: 1, gz: 0, groundTime: 0, airTime: 0,
    jumpBuffer: 0, superBuffer: 0, coyote: 0, slidePushWait: 0, superWait: 0, ropeWait: 0, diveRecover: 0,
    wx: 0, wz: 0, wallId: -1, wallSince: 100, wallInto: 0, wallTime: 0, usedWall: -1, usedWallSince: 100, usedWallCount: 0,
    ropeX: 0, ropeY: 0, ropeZ: 0, ropeLength: 0, ropeReelTo: 0, ropeBlocked: 0,
    landTick: NEVER, landSpeed: 0, ropeTick: NEVER, jumpTick: NEVER, superTick: NEVER, tapTick: NEVER, padTick: NEVER, padJump: false, hops: 0, startTick: -1, finishTick: -1,
    spawnX: s.x, spawnY: s.y, spawnZ: s.z, spawnYaw: s.yaw, respawns: 0,
    heldJump: false, heldSuper: false, heldGrapple: false, heldDive: false,
  }
}

export const speedOf = (p: Player): number => Math.hypot(p.vx, p.vy, p.vz)
export const flatSpeed = (p: Player): number => Math.hypot(p.vx, p.vz)
export const heightOf = (p: Player): number => (p.low ? C.LOW_HEIGHT : C.STAND_HEIGHT)

// Scratch, reused every step so the loop allocates nothing. Each step fills it before reading it.
const near: Box[] = []
const contact = createContact()
const wall = { found: false, dist: 0, nx: 0, nz: 0, id: -1 }
const wish = { x: 0, z: 0, size: 0 }
/** Velocity just before this step's collisions. */
const before = { speed: 0, vy: 0 }
/** Launch speed of the jump pad touched in this step, its rim included, or 0. */
let padLaunch = 0
/** The finish was touched from above in this step, its rim included: at speed the rim throws a runner over the pad. */
let atFinish = false

const approach = (from: number, to: number, by: number): number => (from < to ? Math.min(from + by, to) : Math.max(from - by, to))

// shortcut: tests every solid's bounds each step, fine for a few hundred boxes; add a grid beyond about 1000.
function collectNear(world: World, p: Player): void {
  near.length = 0
  const reach = C.MAX_SPEED * C.DT + C.RADIUS + C.WALL_JUMP_REACH
  const mid = p.y + C.STAND_HEIGHT / 2
  for (const b of world.solids) {
    if (Math.abs(b.x - p.x) < b.bx + reach && Math.abs(b.z - p.z) < b.bz + reach && Math.abs(b.y - mid) < b.by + reach + C.STAND_HEIGHT / 2) near.push(b)
  }
}

const SPHERES = 3
/** Height of sphere `i` of the body above the feet: bottom, middle, top. */
const sphereY = (i: number, height: number): number => C.RADIUS + ((height - 2 * C.RADIUS) * i) / (SPHERES - 1)

function fits(p: Player, height: number): boolean {
  for (const b of near) {
    // The bottom sphere stands on the ground, so only the ones above it decide.
    for (let i = 1; i < SPHERES; i++) {
      boxDistance(b, p.x, p.y + sphereY(i, height), p.z, contact)
      if (contact.dist < C.RADIUS - 0.02) return false
    }
  }
  return true
}

/** Takes the part of the velocity that points into a surface away. `keep` restores the old speed along the surface. */
function clipVelocity(p: Player, nx: number, ny: number, nz: number, keep: boolean): void {
  const into = p.vx * nx + p.vy * ny + p.vz * nz
  if (into >= 0) return
  const speed = speedOf(p)
  p.vx -= into * nx
  p.vy -= into * ny
  p.vz -= into * nz
  const after = speedOf(p)
  if (keep && after > 1e-3) {
    const k = speed / after
    p.vx *= k
    p.vy *= k
    p.vz *= k
  }
}

/** Moves by velocity in short parts and pushes the body out of everything it meets. */
function moveAndCollide(p: Player): void {
  const parts = Math.max(1, Math.ceil((speedOf(p) * C.DT) / (C.RADIUS / 2)))
  const h = C.DT / parts
  const height = heightOf(p)
  padLaunch = 0
  atFinish = false
  for (let part = 0; part < parts; part++) {
    p.x += p.vx * h
    p.y += p.vy * h
    p.z += p.vz * h
    for (let pass = 0; pass < 3; pass++) {
      let touched = false
      for (const b of near) {
        for (let i = 0; i < SPHERES; i++) {
          boxDistance(b, p.x, p.y + sphereY(i, height), p.z, contact)
          const depth = C.RADIUS - contact.dist
          if (depth <= 1e-6) continue
          touched = true
          const { nx, ny, nz } = contact
          if (ny > C.WALKABLE_Y) {
            padLaunch = Math.max(padLaunch, b.launch)
            atFinish ||= b.kind === 'finish'
          }
          p.x += nx * depth
          p.y += ny * depth
          p.z += nz * depth
          const into = -(p.vx * nx + p.vy * ny + p.vz * nz)
          if (into <= 0) continue
          if (Math.abs(ny) < C.WALL_MAX_NORMAL_Y && contact.face) {
            const flat = Math.hypot(nx, nz)
            touchWall(p, nx / flat, nz / flat, b.id, into)
          }
          // Between two ground planes the speed is turned, not cut.
          const ramp = p.grounded && ny > C.WALKABLE_Y && nx * p.gx + ny * p.gy + nz * p.gz > 0.8
          clipVelocity(p, nx, ny, nz, ramp)
        }
      }
      if (!touched) break
    }
  }
}

function touchWall(p: Player, nx: number, nz: number, id: number, into: number): void {
  // The same touch is seen by several spheres and steps; keep its strongest value.
  p.wallInto = p.wallSince < C.WALL_COYOTE && p.wallId === id ? Math.max(p.wallInto, into) : into
  p.wx = nx
  p.wz = nz
  p.wallId = id
  p.wallSince = 0
}

/** Smallest vertical drop to a walkable face under the body, its normal in `ground`; Infinity when there is none. */
const ground = { nx: 0, ny: 1, nz: 0, box: null as Box | null }
function groundDrop(p: Player): number {
  let best = Infinity
  // While grounded a face reaches a little past its edge, which bridges the seam at the top of a ramp.
  const slack = p.grounded ? C.RADIUS / 2 : 0
  const cy = p.y + C.RADIUS
  for (const b of near) {
    // The box axis nearest to vertical is its top face.
    let axis = 0
    for (let i = 1; i < 3; i++) if (Math.abs(b.axes[i * 3 + 1]!) > Math.abs(b.axes[axis * 3 + 1]!)) axis = i
    const sign = b.axes[axis * 3 + 1]! < 0 ? -1 : 1
    const nx = b.axes[axis * 3]! * sign
    const ny = b.axes[axis * 3 + 1]! * sign
    const nz = b.axes[axis * 3 + 2]! * sign
    if (ny <= C.WALKABLE_Y) continue
    const gap = (p.x - b.x) * nx + (cy - b.y) * ny + (p.z - b.z) * nz - b.half[axis]! - C.RADIUS
    const drop = gap / ny
    if (drop < -0.1 || drop > C.GROUND_SNAP || drop >= best) continue
    // The touch point has to lie on the face, so nobody stands on thin air past an edge.
    const tx = p.x - nx * C.RADIUS - b.x
    const ty = cy - drop - ny * C.RADIUS - b.y
    const tz = p.z - nz * C.RADIUS - b.z
    let on = true
    for (let i = 0; i < 3 && on; i++) {
      if (i !== axis) on = Math.abs(tx * b.axes[i * 3]! + ty * b.axes[i * 3 + 1]! + tz * b.axes[i * 3 + 2]!) <= b.half[i]! + slack
    }
    if (!on) continue
    best = drop
    ground.nx = nx
    ground.ny = ny
    ground.nz = nz
    ground.box = b
  }
  return best
}

function updateGround(p: Player, input: Input): void {
  const was = p.grounded
  const drop = groundDrop(p)
  const { nx, ny, nz } = ground
  const away = p.vx * nx + p.vy * ny + p.vz * nz
  // From the air only a real touch counts; from the ground the body follows slopes down unless it flies off a crest.
  const stick = was && p.mode !== 'grappling' ? drop <= C.GROUND_SNAP && away < C.TAKEOFF_SPEED && !(p.vy > C.TAKEOFF_RISE && drop > 0.01) : drop <= 0.02 && away < 0.5
  if (!stick || drop === Infinity) {
    p.grounded = false
    return
  }
  p.y -= Math.max(drop, 0)
  if (!was) {
    p.landSpeed = -before.vy
    if (p.airTime > 0.15) p.landTick = p.tick
    p.groundTime = 0
    // Ground is noticed up to 2 cm early, before any collision took the fall away; left in, a slide would turn it into speed.
    clipVelocity(p, nx, ny, nz, false)
    if ((p.mode === 'diving' || p.diveRecover > 0) && (input.slide || input.dive)) diveLanding(p)
  }
  p.grounded = true
  p.gx = nx
  p.gy = ny
  p.gz = nz
  if (away > 1e-6) {
    // Follow the slope down at full speed.
    const speed = speedOf(p)
    p.vx -= away * nx
    p.vy -= away * ny
    p.vz -= away * nz
    const after = speedOf(p)
    if (was && after > 1e-3) {
      const k = speed / after
      p.vx *= k
      p.vy *= k
      p.vz *= k
    }
  }
}

/** Rule 11: a dive that lands in a slide keeps part of the speed the ground would have taken. */
function diveLanding(p: Player): void {
  const after = speedOf(p)
  if (after < 1 || before.speed <= after) return
  const k = (after + C.DIVE_LANDING_KEEP * (before.speed - after)) / after
  p.vx *= k
  p.vy *= k
  p.vz *= k
}

function readWish(input: Input): void {
  const sin = Math.sin(input.yaw)
  const cos = Math.cos(input.yaw)
  const x = -sin * input.moveZ + cos * input.moveX
  const z = -cos * input.moveZ - sin * input.moveX
  const size = Math.hypot(x, z)
  wish.size = Math.min(size, 1)
  wish.x = size > 1e-6 ? x / size : 0
  wish.z = size > 1e-6 ? z / size : 0
}

function capFlatGain(p: Player, old: number): void {
  const limit = Math.max(old, C.SPEED_SOFT_CAP)
  const now = flatSpeed(p)
  if (now > limit) {
    p.vx *= limit / now
    p.vz *= limit / now
  }
}

/** Turns the velocity towards a unit direction by at most `angle`, keeping its length. */
function turnTowards(p: Player, tx: number, ty: number, tz: number, angle: number): void {
  const speed = speedOf(p)
  if (speed < 0.5) return
  const ux = p.vx / speed
  const uy = p.vy / speed
  const uz = p.vz / speed
  const dot = Math.max(-1, Math.min(1, ux * tx + uy * ty + uz * tz))
  const total = Math.acos(dot)
  if (total < 1e-4 || total > Math.PI - 1e-3) return
  const by = Math.min(angle, total)
  const a = Math.sin(total - by) / Math.sin(total)
  const b = Math.sin(by) / Math.sin(total)
  p.vx = (ux * a + tx * b) * speed
  p.vy = (uy * a + ty * b) * speed
  p.vz = (uz * a + tz * b) * speed
}

/** Nearest near-vertical face at chest height, up to the wall-jump reach. */
function probeWall(p: Player): void {
  wall.found = false
  wall.dist = C.RADIUS + C.WALL_JUMP_REACH
  for (const b of near) {
    if (b.kind === 'anchor') continue
    boxDistance(b, p.x, p.y + C.STAND_HEIGHT / 2, p.z, contact)
    if (!contact.face || contact.dist >= wall.dist || Math.abs(contact.ny) > C.WALL_MAX_NORMAL_Y) continue
    const flat = Math.hypot(contact.nx, contact.nz)
    wall.found = true
    wall.dist = contact.dist
    wall.nx = contact.nx / flat
    wall.nz = contact.nz / flat
    wall.id = b.id
  }
}

function useWall(p: Player, id: number): void {
  if (p.usedWall !== id) p.usedWallCount = 0
  p.usedWall = id
  p.usedWallSince = 0
}

function wallJump(p: Player, nx: number, nz: number, id: number): void {
  const old = flatSpeed(p)
  const normal = p.vx * nx + p.vz * nz
  const into = Math.max(-normal, p.wallSince < C.WALL_COYOTE ? p.wallInto : 0)
  const out = Math.max(C.WALL_JUMP_OUT, into * C.WALL_BOUNCE_RETURN)
  const inward = Math.min(0, wish.x * nx + wish.z * nz)
  p.vx += nx * (out - normal) + (wish.x - inward * nx) * wish.size * C.WALL_JUMP_STEER
  p.vz += nz * (out - normal) + (wish.z - inward * nz) * wish.size * C.WALL_JUMP_STEER
  capFlatGain(p, old)
  useWall(p, id)
  p.vy = Math.max(p.vy * 0.5, 0) + C.WALL_JUMP_UP * C.WALL_REPEAT ** p.usedWallCount
  p.usedWallCount++
  p.wallSince = 100
  p.wallInto = 0
  p.jumpBuffer = 0
  p.jumpTick = p.tick
  p.mode = 'airborne'
}

/** `timed` is a press of its own; a key held through the landing hops too, but gains nothing. */
function groundJump(p: Player, timed: boolean): void {
  const speed = flatSpeed(p)
  // Rule 6: a jump straight after landing is worth more than one after friction has worked.
  if (p.grounded && p.airTime > 0 && p.groundTime <= C.HOP_WINDOW && speed > C.HOP_MIN_SPEED) {
    p.hops++
    const gain = timed ? C.HOP_GAIN * Math.max(0, 1 - speed / C.SPEED_SOFT_CAP) : 0
    p.vx += (p.vx / speed) * gain
    p.vz += (p.vz / speed) * gain
  }
  p.vy = Math.max(p.vy, 0) + C.JUMP_SPEED
  p.jumpBuffer = 0
  p.jumpTick = p.tick
  leaveGround(p)
}

function leaveGround(p: Player): void {
  p.grounded = false
  p.coyote = 0
  p.airTime = 0
}

function superJump(p: Player): void {
  const speed = flatSpeed(p)
  const along = ((wish.x * p.vx + wish.z * p.vz) / speed) * wish.size
  const spend = along < -0.3 ? C.SUPER_SPEND_BACK : along > 0.3 ? C.SUPER_SPEND_FORWARD : C.SUPER_SPEND
  p.vx *= 1 - spend
  p.vz *= 1 - spend
  p.vy = Math.max(p.vy, 0) + C.JUMP_SPEED + C.SUPER_GAIN * spend * speed
  p.superBuffer = 0
  p.superWait = C.SUPER_COOLDOWN
  p.jumpTick = p.superTick = p.tick
  leaveGround(p)
}

/** Rule 21: one more jump in the air after a pad. It opens the tap strafe window again. */
function padJump(p: Player): void {
  p.vy = Math.max(p.vy + C.PAD_JUMP_ADD, C.PAD_JUMP_MIN)
  p.padJump = false
  p.jumpBuffer = 0
  p.jumpTick = p.padTick = p.tick
  p.mode = 'airborne'
}

export const superReady = (p: Player): boolean => p.superWait <= 0 && flatSpeed(p) >= C.SUPER_MIN_SPEED

export interface RopeTarget {
  x: number
  y: number
  z: number
  anchor: boolean
}

export const CHEST = 1.2
/** A line that gets this close to its end is clear: the end itself lies on or in a box. */
const LINE_SLACK = 1.2

function clearLine(world: World, p: Player, x: number, y: number, z: number): boolean {
  const dx = x - p.x
  const dy = y - (p.y + CHEST)
  const dz = z - p.z
  const d = Math.hypot(dx, dy, dz)
  return d < 1 || raycast(world, p.x, p.y + CHEST, p.z, dx / d, dy / d, dz / d, d) >= d - LINE_SLACK
}

/** Rule 9: what a grapple fired now would hold. Fills `out`; false when nothing is in reach. The HUD asks the same question. */
export function findRopeTarget(world: World, p: Player, input: Input, out: RopeTarget): boolean {
  const cp = Math.cos(input.pitch)
  const dx = -Math.sin(input.yaw) * cp
  const dy = Math.sin(input.pitch)
  const dz = -Math.cos(input.yaw) * cp
  let best = C.ROPE_ASSIST
  let found = false
  for (const a of world.anchors) {
    if (Math.hypot(a.x - p.x, a.y - p.y - CHEST, a.z - p.z) > C.ROPE_RANGE) continue
    const ex = a.x - input.eyeX
    const ey = a.y - input.eyeY
    const ez = a.z - input.eyeZ
    const cos = (ex * dx + ey * dy + ez * dz) / Math.hypot(ex, ey, ez)
    if (cos <= best || !clearLine(world, p, a.x, a.y, a.z)) continue
    best = cos
    found = true
    out.x = a.x
    out.y = a.y
    out.z = a.z
    out.anchor = true
  }
  if (found || world.anchorsOnly) return found
  // Start level with the player, so nothing between camera and player is picked.
  const skip = Math.max(0, (p.x - input.eyeX) * dx + (p.y + CHEST - input.eyeY) * dy + (p.z - input.eyeZ) * dz)
  const sx = input.eyeX + dx * skip
  const sy = input.eyeY + dy * skip
  const sz = input.eyeZ + dz * skip
  const t = raycast(world, sx, sy, sz, dx, dy, dz, C.ROPE_RANGE)
  out.x = sx + dx * t
  out.y = sy + dy * t
  out.z = sz + dz * t
  out.anchor = false
  return t < C.ROPE_RANGE && Math.hypot(out.x - p.x, out.y - p.y - CHEST, out.z - p.z) <= C.ROPE_RANGE && clearLine(world, p, out.x, out.y, out.z)
}

const target: RopeTarget = { x: 0, y: 0, z: 0, anchor: false }

function attachRope(world: World, p: Player, input: Input): void {
  if (!findRopeTarget(world, p, input, target)) return
  const dx = target.x - p.x
  const dy = target.y - p.y - CHEST
  const dz = target.z - p.z
  const d = Math.hypot(dx, dy, dz)
  if (d < C.ROPE_MIN / 2) return
  p.mode = 'grappling'
  p.ropeX = target.x
  p.ropeY = target.y
  p.ropeZ = target.z
  p.ropeLength = d
  p.ropeReelTo = Math.max(C.ROPE_MIN, d * C.ROPE_REEL_TO)
  p.ropeBlocked = 0
  p.ropeTick = p.tick
  // A first tug, unless the player already flies towards the anchor.
  if ((p.vx * dx + p.vy * dy + p.vz * dz) / d < C.ROPE_REEL) {
    p.vx += (dx / d) * C.ROPE_ATTACH_PULL
    p.vy += (dy / d) * C.ROPE_ATTACH_PULL
    p.vz += (dz / d) * C.ROPE_ATTACH_PULL
  }
}

function releaseRope(p: Player): void {
  p.mode = 'airborne'
  p.ropeWait = C.ROPE_COOLDOWN
}

function pullRope(world: World, p: Player): void {
  const dx = p.ropeX - p.x
  const dy = p.ropeY - p.y - CHEST
  const dz = p.ropeZ - p.z
  const d = Math.hypot(dx, dy, dz)
  p.ropeBlocked = clearLine(world, p, p.ropeX, p.ropeY, p.ropeZ) ? 0 : p.ropeBlocked + C.DT
  if (d < 2 || p.ropeBlocked > C.ROPE_BLOCKED_TIME) {
    releaseRope(p)
    return
  }
  if (p.ropeLength > p.ropeReelTo) p.ropeLength = Math.max(p.ropeReelTo, p.ropeLength - C.ROPE_REEL * C.DT)
  // Slack is taken in, so the rope never snaps tight from far away.
  p.ropeLength = Math.max(C.ROPE_MIN, Math.min(p.ropeLength, d + 0.5))
  const stretch = d - p.ropeLength
  if (stretch > 0) {
    const out = -(p.vx * dx + p.vy * dy + p.vz * dz) / d
    const pull = Math.max(0, Math.min(C.ROPE_MAX_PULL, C.ROPE_STIFFNESS * stretch + C.ROPE_DAMPING * out)) * C.DT
    p.vx += (dx / d) * pull
    p.vy += (dy / d) * pull
    p.vz += (dz / d) * pull
  }
  if (wish.size > 0 && p.vx * wish.x + p.vz * wish.z < C.ROPE_SWING_SPEED) {
    p.vx += wish.x * C.ROPE_SWING_ACCEL * C.DT
    p.vz += wish.z * C.ROPE_SWING_ACCEL * C.DT
  }
}

/** Rule 10. */
function airMove(p: Player): void {
  if (wish.size === 0) return
  const old = flatSpeed(p)
  const along = p.vx * wish.x + p.vz * wish.z
  if (old > 1 && along > 0) {
    // Steer the flight path towards the held direction without changing speed.
    const cross = p.vz * wish.x - p.vx * wish.z
    const angle = Math.atan2(cross, along)
    const by = Math.sign(angle) * Math.min(Math.abs(angle), Math.min(4, C.AIR_TURN / old) * C.DT)
    const sin = Math.sin(by)
    const cos = Math.cos(by)
    const vx = p.vx * cos + p.vz * sin
    p.vz = p.vz * cos - p.vx * sin
    p.vx = vx
  }
  const limit = old < C.AIR_CONTROL_SPEED ? C.AIR_CONTROL_SPEED : C.AIR_STRAFE_SPEED
  const now = p.vx * wish.x + p.vz * wish.z
  if (now < limit) {
    const add = Math.min(C.AIR_ACCEL * (now < 0 ? C.AIR_BRAKE : 1) * C.DT, limit - now)
    p.vx += wish.x * add
    p.vz += wish.z * add
    capFlatGain(p, old)
  }
}

/**
 * Rule 20: a tap turns the flight path towards forward plus the held side, and keeps nearly all speed. Air steering bends
 * a path slowly; taps snap it round.
 */
function tapStrafe(p: Player, input: Input): void {
  const since = Math.min(p.airTime, (p.tick - p.jumpTick) * C.DT, (p.tick - p.padTick) * C.DT)
  const strength = 1 - Math.max(0, since - C.TAP_FULL_TIME) / C.TAP_FADE_TIME
  if (strength <= 0 || (p.tick - p.tapTick) * C.DT < C.TAP_INTERVAL) return
  p.tapTick = p.tick
  // Forward is what the tap presses, whatever else is held.
  const x = -Math.sin(input.yaw) + Math.cos(input.yaw) * input.moveX
  const z = -Math.cos(input.yaw) - Math.sin(input.yaw) * input.moveX
  const angle = Math.atan2(p.vz * x - p.vx * z, p.vx * x + p.vz * z)
  const by = Math.sign(angle) * Math.min(Math.abs(angle), C.TAP_TURN * strength)
  const keep = 1 - C.TAP_LOSS * Math.abs(by)
  const sin = Math.sin(by) * keep
  const cos = Math.cos(by) * keep
  const vx = p.vx * cos + p.vz * sin
  p.vz = p.vz * cos - p.vx * sin
  p.vx = vx
}

function runMove(p: Player, input: Input): void {
  const speed = speedOf(p)
  if (wish.size === 0) {
    const loss = (speed > C.SPRINT_SPEED ? C.OVERSPEED_LOSS : C.GROUND_STOP) * C.DT
    const k = speed > loss ? (speed - loss) / speed : 0
    p.vx *= k
    p.vy *= k
    p.vz *= k
    return
  }
  const into = wish.x * p.gx + wish.z * p.gz
  let dx = wish.x - into * p.gx
  let dy = -into * p.gy
  let dz = wish.z - into * p.gz
  const size = Math.hypot(dx, dy, dz)
  dx /= size
  dy /= size
  dz /= size
  const run = (p.low ? C.CROUCH_SPEED : input.sprint ? C.SPRINT_SPEED : C.WALK_SPEED) * (1 - C.SLOPE_RUN * dy) * wish.size
  const goalSpeed = Math.max(run, speed - C.OVERSPEED_LOSS * C.DT)
  const ax = dx * goalSpeed - p.vx
  const ay = dy * goalSpeed - p.vy
  const az = dz * goalSpeed - p.vz
  const need = Math.hypot(ax, ay, az)
  const k = need > 1e-9 ? Math.min(1, (C.GROUND_ACCEL * C.DT) / need) : 0
  p.vx += ax * k
  p.vy += ay * k
  p.vz += az * k
}

function slideMove(p: Player): void {
  const g = C.GRAVITY * p.gy * C.DT
  p.vx += g * p.gx
  p.vy += g * p.gy - C.GRAVITY * C.DT
  p.vz += g * p.gz
  const speed = speedOf(p)
  if (speed < 0.1) return
  const ux = p.vx / speed
  const uy = p.vy / speed
  const uz = p.vz / speed
  const along = (wish.x * ux + wish.z * uz) * wish.size
  const friction = (C.SLIDE_FRICTION * (along < -0.5 ? 3 : 1) + C.SLIDE_DRAG * speed * speed) * C.DT
  // Steering pushes sideways only, so a slide turns but never speeds up from input.
  const side = C.SLIDE_STEER * wish.size * C.DT
  const dot = wish.x * ux + wish.z * uz
  p.vx += (wish.x - dot * ux) * side
  p.vy -= dot * uy * side
  p.vz += (wish.z - dot * uz) * side
  clipVelocity(p, p.gx, p.gy, p.gz, false)
  const k = Math.max(0, speed - friction) / Math.max(speedOf(p), 1e-6)
  p.vx *= k
  p.vy *= k
  p.vz *= k
}

function startSlide(p: Player): void {
  const speed = speedOf(p)
  p.mode = 'sliding'
  if (p.slidePushWait > 0 || speed >= C.SLIDE_PUSH_LIMIT || speed < 1) return
  const k = Math.min(speed + C.SLIDE_PUSH, C.SLIDE_PUSH_LIMIT) / speed
  p.vx *= k
  p.vy *= k
  p.vz *= k
  p.slidePushWait = C.SLIDE_PUSH_COOLDOWN
}

/** Rule 7: start, continue or end a wall run. Returns true while running. */
function wallRun(p: Player, input: Input): boolean {
  const running = p.mode === 'wallrunning'
  const reach = C.RADIUS + C.WALL_REACH
  const away = wish.x * wall.nx + wish.z * wall.nz
  let tx = -wall.nz
  let tz = wall.nx
  let along = p.vx * tx + p.vz * tz
  if (along < 0) {
    tx = -tx
    tz = -tz
    along = -along
  }
  const held = (wish.x * tx + wish.z * tz) * wish.size
  if (!wall.found || wall.dist > reach || input.slide || input.dive) {
    if (running) useWall(p, p.wallId)
    return false
  }
  if (!running) {
    const blocked = wall.id === p.usedWall && p.usedWallSince < C.WALL_REENTRY
    if (blocked || p.airTime < 0.08 || wish.size === 0 || away > 0.3 || held < -0.2 || along < C.WALL_MIN_SPEED) return false
    if (groundDrop(p) !== Infinity) return false
    // Part of the speed into the wall is turned along it.
    const turned = along + 0.6 * (flatSpeed(p) - along)
    p.vx = tx * turned
    p.vz = tz * turned
    p.vy = Math.max(-3, Math.min(7, p.vy))
    p.wallTime = 0
    along = turned
  }
  if (p.wallTime > C.WALL_TIME || along < C.WALL_END_SPEED || (away > 0.5 && wish.size > 0)) {
    useWall(p, wall.id)
    return false
  }
  p.mode = 'wallrunning'
  p.wallTime += C.DT
  if (p.wallTime > C.WALL_COYOTE) p.wallInto = 0
  p.wx = wall.nx
  p.wz = wall.nz
  p.wallId = wall.id
  p.wallSince = 0
  const tired = p.wallTime / C.WALL_TIME
  p.vy -= C.GRAVITY * C.WALL_SINK * tired * tired * C.DT
  if (p.vy < 0) p.vy *= Math.exp(-5 * (1 - tired) * C.DT)
  if (held > 0.1 && along < C.WALL_RUN_SPEED) along = Math.min(C.WALL_RUN_SPEED, along + C.WALL_ACCEL * held * C.DT)
  else if (held < -0.1) along -= C.WALL_ACCEL * C.DT
  else along -= C.WALL_FRICTION * C.DT
  // Curved paths do not exist on boxes, so the velocity is simply along the wall plus a light press into it.
  p.vx = tx * along - wall.nx * C.WALL_STICK
  p.vz = tz * along - wall.nz * C.WALL_STICK
  return true
}

function respawn(p: Player): void {
  p.x = p.px = p.spawnX
  p.y = p.py = p.spawnY
  p.z = p.pz = p.spawnZ
  p.vx = p.vy = p.vz = 0
  p.mode = 'airborne'
  p.grounded = p.low = false
  p.superWait = 0
  p.padJump = false
  p.hops = 0
  p.respawns++
}

const tickDown = (v: number): number => approach(v, 0, C.DT)

/** Advances the player by one fixed step. */
export function step(world: World, p: Player, input: Input): void {
  p.tick++
  p.px = p.x
  p.py = p.y
  p.pz = p.z
  readWish(input)
  // Everything but looking around starts the clock, so nothing can be prepared for free.
  const active = wish.size > 0 || input.jump || input.superJump || input.slide || input.sprint || input.grapple || input.dive || input.tapStrafe
  if (p.startTick < 0 && active) p.startTick = p.tick
  const sliding = input.slide || input.dive

  p.jumpBuffer = input.jump && !p.heldJump ? C.JUMP_BUFFER : tickDown(p.jumpBuffer)
  p.superBuffer = input.superJump && !p.heldSuper ? C.JUMP_BUFFER : tickDown(p.superBuffer)
  const ropePressed = input.grapple && !p.heldGrapple
  const divePressed = input.dive && !p.heldDive
  p.heldJump = input.jump
  p.heldSuper = input.superJump
  p.heldGrapple = input.grapple
  p.heldDive = input.dive
  p.slidePushWait = tickDown(p.slidePushWait)
  p.superWait = tickDown(p.superWait)
  p.ropeWait = tickDown(p.ropeWait)
  p.diveRecover = tickDown(p.diveRecover)
  p.wallSince += C.DT
  p.usedWallSince += C.DT
  if (p.grounded) {
    p.coyote = C.COYOTE
    p.groundTime += C.DT
    if (p.groundTime > C.HOP_WINDOW) p.hops = 0
    p.usedWall = -1
    p.usedWallCount = 0
    p.padJump = false
  } else {
    p.coyote = tickDown(p.coyote)
    p.airTime += C.DT
  }

  collectNear(world, p)
  probeWall(p)

  // Body height.
  if (p.grounded && sliding) p.low = true
  else if (p.low && fits(p, C.STAND_HEIGHT)) p.low = false

  // Actions, in order of priority.
  if (ropePressed && p.ropeWait <= 0 && p.mode !== 'grappling') attachRope(world, p, input)
  else if (p.mode === 'grappling' && !input.grapple) releaseRope(p)
  if (p.superBuffer > 0 && superReady(p) && (p.grounded || p.coyote > 0)) superJump(p)
  else if (p.jumpBuffer > 0) {
    if (p.grounded || p.coyote > 0) groundJump(p, true)
    else if (p.mode === 'grappling') {
      releaseRope(p)
      p.vy = Math.max(p.vy, 0) + C.ROPE_HOP
      p.jumpBuffer = 0
      p.jumpTick = p.tick
    } else if (wall.found) wallJump(p, wall.nx, wall.nz, wall.id)
    else if (p.wallSince < C.WALL_COYOTE) wallJump(p, p.wx, p.wz, p.wallId)
    else if (p.padJump) padJump(p)
  } else if (input.jump && p.grounded && p.airTime > 0 && p.groundTime <= C.DT && flatSpeed(p) > C.HOP_MIN_SPEED) groundJump(p, false)

  // One movement mode adds its forces to the shared velocity.
  if (p.mode === 'grappling') {
    p.vy -= C.GRAVITY * (input.dive ? C.DIVE_GRAVITY : 1) * C.DT
    airMove(p)
    pullRope(world, p)
  } else if (p.grounded) {
    const slope = Math.hypot(p.gx, p.gz)
    const speed = speedOf(p)
    const slide = (sliding || p.low) && (speed > (p.mode === 'sliding' ? C.SLIDE_MIN_SPEED : C.SLIDE_MIN_ENTRY) || slope > C.SLIDE_SLOPE)
    if (slide) {
      if (p.mode !== 'sliding') startSlide(p)
      slideMove(p)
    } else {
      p.mode = 'grounded'
      runMove(p, input)
    }
  } else if (!wallRun(p, input)) {
    if (p.mode === 'diving' && !input.dive) p.diveRecover = C.DIVE_RECOVER_TIME
    p.mode = input.dive && (p.mode === 'diving' || divePressed) ? 'diving' : 'airborne'
    if (p.mode === 'diving') {
      p.vy -= C.GRAVITY * C.DIVE_GRAVITY * C.DT
      const cos = Math.cos(C.DIVE_ANGLE)
      turnTowards(p, -Math.sin(input.yaw) * cos, -Math.sin(C.DIVE_ANGLE), -Math.cos(input.yaw) * cos, C.DIVE_TURN * C.DT)
    } else {
      p.vy -= C.GRAVITY * C.DT
      const flat = flatSpeed(p)
      if (p.diveRecover > 0 && p.vy < 0 && flat > 0.5) turnTowards(p, p.vx / flat, 0, p.vz / flat, C.DIVE_RECOVER_TURN * C.DT)
      if (input.tapStrafe) tapStrafe(p, input)
      airMove(p)
    }
  }
  if (!p.grounded) {
    const speed = speedOf(p)
    const k = Math.min(1 - C.AIR_DRAG * speed * C.DT, C.MAX_SPEED / Math.max(speed, C.MAX_SPEED))
    p.vx *= k
    p.vy *= k
    p.vz *= k
  }

  before.speed = speedOf(p)
  before.vy = p.vy
  moveAndCollide(p)
  updateGround(p, input)
  if (p.grounded) {
    const box = ground.box!
    if (box.checkpoint !== null) {
      p.spawnX = box.x
      p.spawnY = box.y + box.by + 0.1
      p.spawnZ = box.z
      p.spawnYaw = box.checkpoint
    }
    atFinish ||= box.kind === 'finish'
    padLaunch = Math.max(padLaunch, box.launch)
  }
  if (atFinish && p.finishTick < 0 && p.startTick >= 0) p.finishTick = p.tick
  if (padLaunch > 0) {
    // Rule 21: up only, so what the player brings along is what they fly with.
    p.vy = padLaunch
    p.padTick = p.tick
    p.padJump = true
    // A press meant for the ground must not use up the extra jump.
    p.jumpBuffer = 0
    if (p.mode === 'sliding') p.mode = 'airborne'
    leaveGround(p)
  }
  if (p.y < world.killY) respawn(p)
}
