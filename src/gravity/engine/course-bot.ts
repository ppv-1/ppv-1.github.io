// Test only: a scripted player that finishes the map First Line through `Input` alone. Unit tests and the DEV handle use it.
import { CHEST, flatSpeed } from './player.ts'
import type { Input, Player } from './player.ts'

export const idleInput = (): Input => ({
  moveX: 0, moveZ: 0, yaw: 0, pitch: 0, jump: false, superJump: false, slide: false, sprint: false, grapple: false, dive: false, eyeX: 0, eyeY: 0, eyeZ: 0,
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
