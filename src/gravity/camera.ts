// Third-person follow camera (specs/gravity/game.md rules 14, 16). Every ease is exponential, so frame rate does not matter.
import { flatSpeed, raycast, speedOf, TICK_RATE } from './engine/index.ts'
import type { Player, World } from './engine/index.ts'
import type { Camera } from './render/index.ts'

const DISTANCE = 6.2
const FOCUS_HEIGHT = 1.9
const WALL_GAP = 0.35
const FOV = 1.12
const FOV_GAIN = 0.36
const FAST = 38
const WALL_ROLL = 0.1
const DIP = 0.45

export interface FollowCamera extends Camera {
  /** `x, y, z` is the interpolated feet position; `snap` drops all lag (start and respawn). */
  follow(world: World, p: Player, x: number, y: number, z: number, yaw: number, pitch: number, dt: number, effects: boolean, snap: boolean): void
}

export function createCamera(): FollowCamera {
  let fx = 0
  let fy = 0
  let fz = 0
  return {
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: FOV, distance: DISTANCE,
    follow(world, p, x, y, z, yaw, pitch, dt, effects, snap) {
      const ease = (rate: number): number => (snap ? 1 : 1 - Math.exp(-rate * dt))
      fx += (x - fx) * ease(18)
      fy += (y - fy) * ease(14)
      fz += (z - fz) * ease(18)
      const landed = (p.tick - p.landTick) / TICK_RATE
      const dip = effects && landed < 0.3 ? Math.sin((landed / 0.3) * Math.PI) * DIP * Math.min(1, p.landSpeed / 30) : 0

      const cp = Math.cos(pitch)
      const bx = Math.sin(yaw) * cp
      const by = -Math.sin(pitch)
      const bz = Math.cos(yaw) * cp
      const top = fy + FOCUS_HEIGHT - dip
      // In at once when something is in the way, out slowly afterwards.
      const free = Math.max(0.5, raycast(world, fx, top, fz, bx, by, bz, DISTANCE + WALL_GAP) - WALL_GAP)
      this.distance = free < this.distance ? free : this.distance + (free - this.distance) * ease(5)
      this.x = fx + bx * this.distance
      this.y = top + by * this.distance
      this.z = fz + bz * this.distance
      this.yaw = yaw
      this.pitch = pitch

      const side = p.mode === 'wallrunning' ? Math.sign(p.wx * Math.cos(yaw) - p.wz * Math.sin(yaw)) : 0
      this.roll += ((effects ? -side * WALL_ROLL : 0) - this.roll) * ease(7)
      const rush = effects ? Math.min(1, Math.max(0, Math.max(flatSpeed(p), speedOf(p) * 0.8) - 9) / (FAST - 9)) : 0
      this.fov += (FOV + rush * FOV_GAIN - this.fov) * ease(5)
    },
  }
}
