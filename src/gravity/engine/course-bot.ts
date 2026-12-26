// Test only: scripted players that each finish one map through `Input` alone. Unit tests and the DEV handle use it.
import { CHEST, flatSpeed } from './player.ts'
import type { Input, Player } from './player.ts'

export const idleInput = (): Input => ({
  moveX: 0, moveZ: 0, yaw: 0, pitch: 0, jump: false, superJump: false, slide: false, sprint: false, grapple: false, dive: false, tapStrafe: false, eyeX: 0, eyeY: 0, eyeZ: 0,
})

/** Points the camera at a course position (x, height, distance) from 6 m behind the chest. */
export function lookAt(input: Input, p: Player, x: number, y: number, s: number): void {
  const dx = x - p.x
  const dy = y - p.y - CHEST
  const dz = -s - p.z
  input.yaw = Math.atan2(-dx, -dz)
  input.pitch = Math.atan2(dy, Math.hypot(dx, dz))
  const cp = Math.cos(input.pitch)
  input.eyeX = p.x + Math.sin(input.yaw) * cp * 6
  input.eyeY = p.y + CHEST - Math.sin(input.pitch) * 6
  input.eyeZ = p.z + Math.cos(input.yaw) * cp * 6
}

export function courseBot(p: Player): Input {
  const input = idleInput()
  const s = -p.z
  // Taps instead of holds, so every press is a new one.
  const tap = p.tick % 8 < 4
  input.moveZ = 1
  input.sprint = true
  if (s < 92) {
    // Slide the ramp on the open side, then jump off the kicker.
    lookAt(input, p, s < 60 ? 3 : -1.5, p.y, s + 15)
    input.slide = s > 13 && s < 83
    input.jump = s > 90.5
  } else if (s < 169 && p.y > 11.5) {
    // Left wall, bounce, right wall, bounce to the platform.
    const left = s < 118.5
    lookAt(input, p, left ? -9 : s < 158 ? 9 : 0, p.y, s + 10)
    input.jump = p.mode === 'wallrunning' && (left ? s > 118 : s > 160) && tap
  } else if (s < 207.6) {
    // Up the shaft: bounce whenever a wall is touched, always steering to the other one.
    if (s < 192) lookAt(input, p, 0, p.y, 196)
    else {
      lookAt(input, p, 0, p.y, 230)
      input.moveZ = p.y > 32.5 ? 1 : Math.max(-1, Math.min(1, (199 - s) / 4))
      input.moveX = p.grounded ? 1 : p.vx >= 0 ? 1 : -1
      input.jump = (p.grounded || Math.abs(p.x) > 1.3) && p.y < 33 && tap
    }
  } else if (s < 320) {
    // Two swings. Release on the way up, past the anchor.
    const second = s > 262
    const at = second ? 292 : 254
    lookAt(input, p, 0, second ? 51 : 54, at)
    if (s < 229) input.jump = s > 227.5
    else {
      input.grapple = s < at + 7 && (p.mode === 'grappling' || (p.vy < 2 && tap))
      if (s >= at + 7 && second) lookAt(input, p, 0, p.y, 330)
    }
  } else if (s < 408 && p.y < 21.5) {
    // Slide, then turn the speed into height, holding back for the highest arc.
    lookAt(input, p, 1, p.y, 426)
    input.slide = s > 341 && s < 400 && p.vy < 3
    input.superJump = s > 398 && tap
    if (s > 397) input.moveZ = p.superTick > p.tick - 60 ? 0 : -1
    if (!p.grounded && p.superTick > 0 && p.tick - p.superTick > 60) input.moveZ = 1
  } else {
    lookAt(input, p, 0, p.y, 426)
    if (s > 422 && flatSpeed(p) > 3) input.moveZ = 0
  }
  return input
}

/** Finishes High Dive: swing, wall run to the right, shaft, dive, super jump. */
export function highDiveBot(p: Player): Input {
  const input = idleInput()
  const s = -p.z
  const tap = p.tick % 8 < 4
  input.moveZ = 1
  input.sprint = true
  if (p.x < -8 && s < 149) {
    if (s < 97) {
      lookAt(input, p, -20, p.y, s + 15)
      input.slide = s > 11 && s < 88
      input.jump = s > 94.5
    } else {
      lookAt(input, p, -20, 47, 122)
      input.grapple = s < 129 && (p.mode === 'grappling' || (p.vy < 3 && tap))
      if (!input.grapple && s >= 129) lookAt(input, p, -20, p.y, 165)
    }
  } else if (p.x < 13 && s < 180) {
    // Along the end wall, leaning into it.
    const wall = p.mode === 'wallrunning'
    lookAt(input, p, p.x + 10, p.y, p.x < -14 ? 174 : !wall && p.x > 5 ? 165 : 179)
    // Off the edge onto the wall, and off the wall onto the next tower.
    input.jump = (p.x > -9.5 && p.grounded) || (wall && p.x > 6 && tap)
  } else if (s < 208.5 && p.y < 43) {
    if (s < 191) lookAt(input, p, 22, p.y, 200)
    else {
      lookAt(input, p, 22, p.y, 240)
      const top = p.y > 41
      input.moveZ = top ? 1 : Math.max(-1, Math.min(1, (199 - s) / 4))
      input.moveX = p.grounded || p.vx >= 0 ? 1 : -1
      input.jump = (p.grounded || Math.abs(p.x - 22) > 1.3) && !top && tap
    }
  } else if (s < 339 && p.y > -20 && p.superTick < 0) {
    lookAt(input, p, 23, p.y, 360)
    input.jump = p.grounded && s > 226 && s < 229
    input.dive = s > 230 && s < 331
    input.superJump = s > 329 && tap
    if (s > 328) input.moveZ = -1
  } else {
    lookAt(input, p, 22, p.y, 357)
    if (!p.grounded && p.tick - p.superTick < 60) input.moveZ = 0
  }
  return input
}

/** Finishes Undercroft: slide, swing, baffles, shaft, two swings, dive, super jump. */
export function undercroftBot(p: Player): Input {
  const input = idleInput()
  const s = -p.z
  const tap = p.tick % 8 < 4
  input.moveZ = 1
  input.sprint = true
  /** Jump off an edge, hold a red block until past it, then fly on. */
  const swing = (edge: number, x: number, y: number, at: number, to: number): void => {
    const hold = s > edge && s < at + 5
    lookAt(input, p, hold ? x : to, hold ? y : p.y, hold ? at : s + 14)
    input.jump = p.grounded && s > edge - 1.5
    input.grapple = hold && (p.mode === 'grappling' || (p.vy < 3 && tap))
  }
  if (s < 82) {
    lookAt(input, p, 0, p.y, s + 15)
    input.slide = s > 9 && s < 78
  } else if (s < 129) swing(84, 0, 33, 104, 4)
  else if (s < 179) {
    // Through the openings: right, left, right.
    const [x, at] = s < 143.5 ? [8.5, 143] : s < 156.5 ? [-8.5, 156] : s < 169.5 ? [8.5, 169] : [0, 180]
    lookAt(input, p, x, p.y, Math.max(at, s + 0.5))
  } else if (s < 196.5 && p.y < 38) {
    lookAt(input, p, 0, p.y, 230)
    input.moveZ = p.grounded && s < 184 ? 1 : Math.max(-1, Math.min(1, (189 - s) / 4))
    input.moveX = p.grounded ? Math.max(-1, Math.min(1, -p.x)) : p.vx >= 0 ? 1 : -1
    input.jump = s > 182 && (p.grounded || Math.abs(p.x) > 1.3) && tap
    if (p.y > 36.5) input.moveZ = 1
  } else if (s < 214) {
    lookAt(input, p, -6, p.y, 220)
    input.jump = p.grounded && s > 212.5
  } else if (s < 242) swing(214, -6, 52, 233, -6)
  else if (s < 283) swing(242, -6, 53, 264, -2)
  else if (s < 373 && p.superTick < 0) {
    lookAt(input, p, 0, p.y, 392)
    input.jump = p.grounded && s > 300.5 && s < 303
    input.dive = s > 303 && s < 366
    input.superJump = s > 364 && tap
    if (s > 363) input.moveZ = 0
  } else {
    lookAt(input, p, 0, p.y, 387)
    if (!p.grounded && p.tick - p.superTick < 40) input.moveZ = 0
  }
  return input
}

/** By map id. A map without one is checked for form only. */
export const BOTS: Readonly<Record<string, ((p: Player) => Input) | undefined>> = { 'first-line': courseBot, 'high-dive': highDiveBot, undercroft: undercroftBot }
