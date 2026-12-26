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
      if (s >= at + 7 && second) lookAt(input, p, 0, p.y, 340)
      // Dive out of the last swing and land in the slide, which keeps the speed.
      input.dive = second && s > 308
    }
  } else if (s < 408 && p.y < 21.5) {
    // Slide, then turn the speed into height, holding back for the highest arc.
    lookAt(input, p, 1, p.y, 426)
    input.dive = s < 400 && p.superTick < 0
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

const onTap = (p: Player): boolean => p.tick % 8 < 4
const walk = (): Input => ({ ...idleInput(), moveZ: 1, sprint: true })

/** Jump off the edge at `edge`, hold the red block at (x, y, at) until past it, then fly on towards `to`. */
function swing(input: Input, p: Player, edge: number, x: number, y: number, at: number, to: number, past = 5): void {
  const s = -p.z
  const hold = s > edge && s < at + past
  lookAt(input, p, hold ? x : to, hold ? y : p.y, hold ? at : s + 14)
  input.jump = p.grounded && s > edge - 1.5
  input.grapple = hold && (p.mode === 'grappling' || (p.vy < 3 && onTap(p)))
}

/** Bounce up between two walls around x = 0, staying near `mid`, then go on over the top. */
function shaft(input: Input, p: Player, mid: number, top: number): void {
  const s = -p.z
  lookAt(input, p, 0, p.y, s + 40)
  input.moveZ = p.y > top + 0.5 ? 1 : Math.max(-1, Math.min(1, (mid - s) / 4))
  input.moveX = p.grounded ? Math.max(-1, Math.min(1, -p.x)) : p.vx >= 0 ? 1 : -1
  input.jump = Math.abs(s - mid) < 5 && p.y < top + 1.5 && (p.grounded || Math.abs(p.x) > 1.3) && onTap(p)
}

/** The extra jump of a pad, near the top of the throw. */
const padHop = (p: Player): boolean => p.padJump && p.vy < 4

/** Finishes Rooftops. */
export function rooftopsBot(p: Player): Input {
  const input = walk()
  const s = -p.z
  // The roof last stood on tells where to go: to its pad, and in the air to the next roof.
  const roofs = [[0, 12, 30], [7, 41, 33], [-7, 71, 37], [7, 101, 41], [-8, 122, 45]] as const
  const here = roofs.findIndex(([, , y]) => Math.abs(p.spawnY - y) < 1)
  if (here >= 0 && here < 4) {
    const [x, at, y] = roofs[p.grounded ? here : here + 1]!
    lookAt(input, p, x, p.y, at)
    input.sprint = false
    // The extra jump only when the throw falls short.
    input.jump = p.padJump && p.vy < -2 && p.y < y + 5
  } else if (s < 178) {
    swing(input, p, 136, -12, 64, 157, -8)
    if (s < 136) lookAt(input, p, -9, p.y, 150)
  } else if (s < 279) {
    lookAt(input, p, 0, p.y, s + 15)
    input.slide = s > 197 && s < 276
    input.superJump = s > 278 && onTap(p)
    if (s > 277) input.moveZ = 0
  } else lookAt(input, p, 0, p.y, Math.max(s + 1, 311))
  return input
}

/** Finishes Highwire. */
export function highwireBot(p: Player): Input {
  const input = walk()
  const s = -p.z
  if (s < 66) swing(input, p, 12, 0, 61, 38, 0)
  else if (s < 136) swing(input, p, 82, 0, 62, 108, 0, 9)
  else if (s < 221) {
    lookAt(input, p, 0, p.y, s + 15)
    input.slide = s > 151 && s < 216
    input.jump = s > 220
  } else if (s < 255) swing(input, p, 222, 0, 43, 248, 0)
  else if (s < 293) swing(input, p, 255, 0, 44, 286, 0)
  else if (s < 353) swing(input, p, 293, 0, 45, 324, 0)
  else lookAt(input, p, 0, p.y, Math.max(s + 1, 369))
  return input
}

/** Finishes The Well. The last ledge touched tells the leg. */
export function wellBot(p: Player): Input {
  const input = walk()
  const s = -p.z
  const ledge = Math.round(p.spawnY)
  if (ledge < 21) {
    lookAt(input, p, 0, p.y, 34)
    input.jump = padHop(p)
  } else if (ledge < 35) {
    lookAt(input, p, -7, p.y, p.grounded ? 28 : 2)
    input.jump = padHop(p)
  } else if (ledge < 49) {
    if (p.grounded && Math.abs(p.x) > 1.2) lookAt(input, p, 0, p.y, 1)
    else shaft(input, p, 7, 50)
  } else if (ledge < 61) {
    lookAt(input, p, 0, p.y, p.grounded ? 28 : 3)
    input.jump = padHop(p)
  } else {
    // Hang on until the rope has lifted high enough, then hop off it forwards.
    if (p.mode === 'grappling' || p.y < 69) swing(input, p, 10, 0, 87, 21, 0, 20)
    else lookAt(input, p, 0, p.y, 33)
    if (p.mode === 'grappling') input.jump = p.y > 73 && p.vz < -2 && s > 15
  }
  return input
}

/** Finishes Slipway. */
export function slipwayBot(p: Player): Input {
  const input = walk()
  const s = -p.z
  const x = s < 104 ? 0 : s < 128 ? 3.6 : 0
  lookAt(input, p, x, p.y, s + (x === 0 ? 15 : 8))
  input.slide = p.superTick < 0
  input.jump = p.grounded && ((s > 80 && s < 83) || (s > 174 && s < 177))
  input.superJump = s > 262 && onTap(p)
  if (s > 260 && p.superTick < 0) input.moveZ = 0
  if (s > 276) lookAt(input, p, 0, p.y, Math.max(s + 1, 289))
  return input
}

/** Finishes Crosswall. */
export function crosswallBot(p: Player): Input {
  const input = walk()
  const s = -p.z
  // Which wall to run up to each block, and where to leave it.
  const runs = [[1, 38], [-1, 62], [1, 106], [-1, 148], [1, 172], [-1, 214]] as const
  const run = runs.find(([, end]) => s < end)
  if (s < 211 && run) {
    const [side, end] = run
    lookAt(input, p, side * 6, p.y, s + 9)
    input.jump = p.mode === 'wallrunning' ? s > end - 2 : p.grounded && ((s > 8.5 && s < 10) || (s > 118.5 && s < 120))
    if (p.grounded && s > 104 && s < 119) lookAt(input, p, -2, p.y, s + 9)
  } else if (s < 268) {
    lookAt(input, p, 0, p.y, s + 12)
    input.slide = s > 221
  } else if (s < 289) shaft(input, p, 278, 30)
  else lookAt(input, p, 0, p.y, Math.max(s + 1, 303))
  return input
}

/** By map id. A map without one is checked for form only. */
export const BOTS: Readonly<Record<string, ((p: Player) => Input) | undefined>> = { 'first-line': courseBot, 'high-dive': highDiveBot, undercroft: undercroftBot,
  rooftops: rooftopsBot, highwire: highwireBot, 'the-well': wellBot, slipway: slipwayBot, crosswall: crosswallBot,
}
