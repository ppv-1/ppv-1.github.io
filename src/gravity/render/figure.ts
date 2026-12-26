// The runner: a few ink strokes posed from the movement state, plus the marks that movement leaves (rule 16).
import { CHEST, flatSpeed, heightOf, raycast, speedOf, TICK_RATE } from '../engine/index.ts'
import type { Mode, Player, World } from '../engine/index.ts'
import type { Batch } from './batch.ts'
import { LOOK } from './shaders.ts'

// A pose is joint positions in the body frame, metres: right, up, forward. Order: hip, neck, head, hands L R, feet L R.
const JOINTS = 7
const [HIP, NECK, HEAD, HAND_L, HAND_R, FOOT_L, FOOT_R] = [0, 1, 2, 3, 4, 5, 6] as const
type Pose = readonly number[]
const POSES: Record<Mode, Pose> = {
  grounded: [0, 0.95, 0, 0, 1.45, 0.08, 0, 1.66, 0.14, -0.3, 1, 0.1, 0.3, 1, 0.1, -0.13, 0.05, 0, 0.13, 0.05, 0],
  sliding: [0, 0.3, 0, 0, 0.66, -0.38, 0, 0.86, -0.36, -0.42, 0.25, -0.5, 0.35, 0.75, 0.1, -0.14, 0.08, 0.85, 0.16, 0.3, 0.55],
  airborne: [0, 0.98, 0, 0, 1.46, 0.12, 0, 1.68, 0.18, -0.52, 1.5, 0.1, 0.52, 1.42, -0.1, -0.16, 0.42, 0.28, 0.16, 0.18, -0.38],
  wallrunning: [0, 0.95, 0, 0, 1.44, 0.16, 0, 1.65, 0.24, -0.4, 1.3, 0.2, 0.4, 1.3, 0.2, -0.13, 0.1, 0, 0.13, 0.1, 0],
  grappling: [0, 0.9, -0.05, 0, 1.4, 0, 0, 1.62, 0.02, -0.3, 1.05, -0.2, 0.12, 1.9, 0.25, -0.14, 0.12, -0.25, 0.14, 0.3, 0.1],
  diving: [0, 0.95, -0.3, 0, 0.85, 0.25, 0, 0.88, 0.47, -0.42, 0.85, -0.25, 0.42, 0.85, -0.25, -0.1, 1.1, -1.15, 0.1, 1.12, -1.15],
}

const TRAIL = 26
const TRAIL_EVERY = 0.03
const TRAIL_SPEED = 13
/** Shorter than the camera distance, so a trail never crosses the view. */
const TRAIL_LENGTH = 4.5
const SCARF = 7
const STREAKS = 16
const STREAK_SPEED = 20

export interface Figure {
  /** `x, y, z` is the interpolated feet position. */
  draw(batch: Batch, p: Player, x: number, y: number, z: number, dt: number, visible: boolean, effects: boolean): void
}

/** A `ghost` is the bare figure in its own look: no rope, shadow, marks or trails. */
export function createFigure(world: World, ghost = false): Figure {
  const body = ghost ? LOOK.ghost : LOOK.ink
  const pose = Float32Array.from(POSES.grounded)
  const at = new Float32Array(JOINTS * 3)
  const trail = new Float32Array(TRAIL * 4)
  const scarf = new Float32Array(SCARF * 3)
  let heading = world.spawn.yaw
  let lean = 0
  let stride = 0
  let trailAt = 0
  let trailWait = 0
  let travelled = 0
  let respawns = -1

  const joint = (i: number, axis: number): number => at[i * 3 + axis]!

  /** Two strokes with a bend, for an arm or a leg. `bx, by, bz` moves the middle. */
  function limb(b: Batch, from: number, to: number, bx: number, by: number, bz: number, thick: number): void {
    const x0 = joint(from, 0)
    const y0 = joint(from, 1)
    const z0 = joint(from, 2)
    const x1 = joint(to, 0)
    const y1 = joint(to, 1)
    const z1 = joint(to, 2)
    const mx = (x0 + x1) / 2 + bx
    const my = (y0 + y1) / 2 + by
    const mz = (z0 + z1) / 2 + bz
    b.beam(x0, y0, z0, mx, my, mz, thick, body, 0.02)
    b.beam(mx, my, mz, x1, y1, z1, thick * 0.8, body, 0.02)
  }

  /** Short strokes flying outwards from a point: landings and rope hits. */
  function burst(b: Batch, x: number, y: number, z: number, age: number, size: number, look: number): void {
    const r0 = 0.3 + size * age
    const r1 = r0 + size * 0.35 * (1 - age)
    for (let i = 0; i < 10; i++) {
      const a = i * 0.628 + 0.3
      const c = Math.cos(a)
      const s = Math.sin(a)
      b.beam(x + c * r0, y + 0.06, z + s * r0, x + c * r1, y + 0.1 + 0.25 * age, z + s * r1, 0.05 * (1 - age), look, 0.1)
    }
  }

  return {
    draw(b, p, x, y, z, dt, visible, effects) {
      const speed = speedOf(p)
      const flat = flatSpeed(p)
      if (respawns !== p.respawns) {
        respawns = p.respawns
        trail.fill(0)
        for (let i = 0; i < SCARF; i++) scarf.set([x, y + 1.4, z], i * 3)
        heading = p.spawnYaw
      }
      if (flat > 0.8) {
        const want = Math.atan2(-p.vx, -p.vz)
        heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * (1 - Math.exp(-14 * dt))
      }
      const fx = -Math.sin(heading)
      const fz = -Math.cos(heading)
      const rx = -fz
      const rz = fx

      const goal = POSES[p.mode]
      const ease = 1 - Math.exp(-13 * dt)
      for (let i = 0; i < pose.length; i++) pose[i]! += (goal[i]! - pose[i]!) * ease
      const wallSide = p.mode === 'wallrunning' ? Math.sign(p.wx * rx + p.wz * rz) : 0
      lean += (wallSide * 0.42 - lean) * ease

      // The run cycle moves feet and hands against each other, with distance covered.
      const running = (p.mode === 'grounded' && flat > 0.5) || p.mode === 'wallrunning'
      stride += flat * dt * (flat > 12 ? 1.1 : 1.6)
      const swing = running ? Math.min(1, flat / 8) : 0
      const reach = Math.sin(stride) * 0.48 * swing
      const lift = Math.cos(stride) * 0.24 * swing
      const squash = p.low && p.mode === 'grounded' ? 0.55 : 1
      for (let i = 0; i < JOINTS; i++) {
        let side = pose[i * 3]!
        let up = pose[i * 3 + 1]! * squash
        let ahead = pose[i * 3 + 2]!
        if (i === FOOT_L || i === HAND_R) ahead += reach * (i === FOOT_L ? 1 : 0.7)
        if (i === FOOT_R || i === HAND_L) ahead -= reach * (i === FOOT_R ? 1 : 0.7)
        if (i === FOOT_L) up += Math.max(0, lift)
        if (i === FOOT_R) up += Math.max(0, -lift)
        if (i <= HEAD) ahead += up * 0.12 * swing
        side += lean * up
        at[i * 3] = x + rx * side + fx * ahead
        at[i * 3 + 1] = y + up
        at[i * 3 + 2] = z + rz * side + fz * ahead
      }
      // The rope hand holds the rope.
      if (p.mode === 'grappling' && !ghost) {
        const dx = p.ropeX - x
        const dy = p.ropeY - y - 1.35
        const dz = p.ropeZ - z
        const d = Math.hypot(dx, dy, dz)
        at.set([x + (dx / d) * 0.68, y + 1.35 + (dy / d) * 0.68, z + (dz / d) * 0.68], HAND_R * 3)
      }

      if (visible) {
        b.beam(joint(HIP, 0), joint(HIP, 1), joint(HIP, 2), joint(NECK, 0), joint(NECK, 1), joint(NECK, 2), 0.27, body, 0.06)
        const hx = joint(HEAD, 0)
        const hy = joint(HEAD, 1)
        const hz = joint(HEAD, 2)
        b.box(hx, hy, hz, rx * 0.12, 0, rz * 0.12, 0, 0.14, 0, -fx * 0.13, 0, -fz * 0.13, ghost ? body : LOOK.stone, -0.2)
        limb(b, NECK, HAND_L, -rx * 0.1 - fx * 0.12, -0.08, -rz * 0.1 - fz * 0.12, 0.11)
        limb(b, NECK, HAND_R, rx * 0.1 - fx * 0.12, -0.08, rz * 0.1 - fz * 0.12, 0.11)
        limb(b, HIP, FOOT_L, fx * 0.13, 0.05, fz * 0.13, 0.15)
        limb(b, HIP, FOOT_R, fx * 0.13, 0.05, fz * 0.13, 0.15)
      }

      // The scarf: each point follows the one before it at a fixed length and hangs a little.
      scarf[0] = joint(NECK, 0) - fx * 0.08
      scarf[1] = joint(NECK, 1) + 0.04
      scarf[2] = joint(NECK, 2) - fz * 0.08
      for (let i = 1; i < SCARF; i++) {
        const o = i * 3
        scarf[o + 1]! -= 1.6 * dt
        const dx = scarf[o]! - scarf[o - 3]!
        const dy = scarf[o + 1]! - scarf[o - 2]!
        const dz = scarf[o + 2]! - scarf[o - 1]!
        const k = 0.2 / Math.max(Math.hypot(dx, dy, dz), 0.2)
        scarf[o] = scarf[o - 3]! + dx * k
        scarf[o + 1] = scarf[o - 2]! + dy * k
        scarf[o + 2] = scarf[o - 1]! + dz * k
        if (visible) b.beam(scarf[o - 3]!, scarf[o - 2]!, scarf[o - 1]!, scarf[o]!, scarf[o + 1]!, scarf[o + 2]!, 0.15 - i * 0.012, ghost ? body : LOOK.accent, 0)
      }
      if (ghost) return

      // A hatched blob on the ground below, so every landing can be judged.
      const drop = raycast(world, x, y + 0.5, z, 0, -1, 0, 60)
      if (drop < 60) {
        const size = 0.5 + drop * 0.02
        const up = p.grounded ? { x: p.gx, y: p.gy, z: p.gz } : null
        const gy = y + 0.5 - drop + 0.04
        // Follow the slope while standing on it; level in the air is close enough.
        const tx = up ? -up.x / up.y : 0
        const tz = up ? -up.z / up.y : 0
        b.box(x, gy, z, size, size * tx, 0, 0, 0.02, 0, 0, size * tz, size, LOOK.shadow, 0)
      }

      if (p.mode === 'grappling') {
        // A plucked string right after the hit, straight soon after.
        const age = (p.tick - p.ropeTick) / TICK_RATE
        const shake = effects ? 0.35 * Math.exp(-age * 9) : 0
        const parts = 10
        let ox = joint(HAND_R, 0)
        let oy = joint(HAND_R, 1)
        let oz = joint(HAND_R, 2)
        const sx = ox
        const sy = oy
        const sz = oz
        for (let i = 1; i <= parts; i++) {
          const t = i / parts
          const w = Math.sin(t * Math.PI * 3 + age * 60) * Math.sin(t * Math.PI) * shake
          const nx = sx + (p.ropeX - sx) * t + rx * w
          const ny = sy + (p.ropeY - sy) * t + w * 0.5
          const nz = sz + (p.ropeZ - sz) * t + rz * w
          b.beam(ox, oy, oz, nx, ny, nz, 0.07, LOOK.accent, 0.25)
          ox = nx
          oy = ny
          oz = nz
        }
        if (age < 0.35) burst(b, p.ropeX, p.ropeY, p.ropeZ, age / 0.35, 2.2, LOOK.accent)
      }

      const landed = (p.tick - p.landTick) / TICK_RATE
      if (landed < 0.35 && p.landSpeed > 6) burst(b, x, y, z, landed / 0.35, Math.min(3, p.landSpeed * 0.12), LOOK.ink)
      const launched = (p.tick - p.padTick) / TICK_RATE
      if (launched < 0.4) burst(b, x, y - 0.4, z, launched / 0.4, 3, LOOK.accent)
      if (p.mode === 'wallrunning') {
        // Scuffs where the feet meet the wall.
        const wx = x - p.wx * 0.38
        const wz = z - p.wz * 0.38
        for (let i = 0; i < 4; i++) {
          const back = ((stride * 0.35 + i * 0.25) % 1) * 1.8
          b.beam(wx - fx * back, y + 0.12 + i * 0.09, wz - fz * back, wx - fx * (back + 0.5), y + 0.12 + i * 0.09, wz - fz * (back + 0.5), 0.045, LOOK.ink, 0.1)
        }
      }
      if (!effects) return

      // Two pencil trails from the shoulders.
      trailWait -= dt
      if (trailWait <= 0) {
        trailWait = TRAIL_EVERY
        trailAt = (trailAt + 1) % TRAIL
        trail.set([x, y + heightOf(p) * 0.6, z, speed > TRAIL_SPEED ? Math.min(1, (speed - TRAIL_SPEED) / 14) : 0], trailAt * 4)
      }
      for (let i = 0; i < TRAIL - 1; i++) {
        const a = ((trailAt - i + TRAIL) % TRAIL) * 4
        const c = ((trailAt - i - 1 + TRAIL) % TRAIL) * 4
        const behind = Math.hypot(trail[c]! - x, trail[c + 1]! - y, trail[c + 2]! - z)
        const width = 0.055 * Math.min(trail[a + 3]!, trail[c + 3]!) * (1 - behind / TRAIL_LENGTH)
        if (width < 0.004) continue
        for (const side of [-0.32, 0.32]) {
          b.beam(trail[a]! + rx * side, trail[a + 1]! + side * 0.3, trail[a + 2]! + rz * side, trail[c]! + rx * side, trail[c + 1]! + side * 0.3, trail[c + 2]! + rz * side, width, LOOK.ink, 0.2 + i * 0.02)
        }
      }
      // Loose strokes rush past at high speed, well away from the middle of the view.
      travelled += speed * dt
      if (speed < STREAK_SPEED) return
      const [ux, uy, uz] = [p.vx / speed, p.vy / speed, p.vz / speed]
      const width = 0.05 * Math.min(1, (speed - STREAK_SPEED) / 14)
      for (let i = 0; i < STREAKS; i++) {
        const turn = i * 2.4
        const r = 3.6 + ((i * 0.618) % 1) * 4
        const along = 22 - ((travelled * 1.2 + i * 5.3) % 34)
        const cx = x + rx * Math.cos(turn) * r + ux * along
        const cy = y + CHEST + Math.sin(turn) * r + uy * along
        const cz = z + rz * Math.cos(turn) * r + uz * along
        const len = speed * 0.07
        b.beam(cx, cy, cz, cx + ux * len, cy + uy * len, cz + uz * len, width, LOOK.ink, 0.35)
      }
    },
  }
}
