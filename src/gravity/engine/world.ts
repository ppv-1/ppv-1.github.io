// Oriented boxes: the only collision shape in the world, plus the queries the simulation and camera need.

/** `wall` marks long runnable faces, `tower` gets drawn windows, `anchor` is a grapple point, `pad` a jump pad. */
export type BoxKind = 'stone' | 'wall' | 'tower' | 'anchor' | 'finish' | 'pad'

export interface BoxSpec {
  /** Centre. */
  x: number
  y: number
  z: number
  /** Full size along the box's own axes. */
  w: number
  h: number
  d: number
  yaw?: number
  pitch?: number
  kind?: BoxKind
  /** Drawn only. */
  ghost?: boolean
  /** Landing here moves the respawn point; the value is the yaw to respawn with. */
  checkpoint?: number
  /** Touching the top throws the player up at this speed, m/s. */
  launch?: number
}

export interface Box {
  id: number
  kind: BoxKind
  ghost: boolean
  checkpoint: number | null
  /** 0 for everything but jump pads. */
  launch: number
  x: number
  y: number
  z: number
  /** Half sizes. */
  half: readonly [number, number, number]
  /** Unit axes: own x, y, z. */
  axes: readonly [number, number, number, number, number, number, number, number, number]
  /** Half sizes of the world-aligned bounds. */
  bx: number
  by: number
  bz: number
}

export interface World {
  /** Everything drawn. */
  boxes: Box[]
  solids: Box[]
  anchors: Box[]
  spawn: { x: number; y: number; z: number; yaw: number }
  killY: number
  /** Only anchors hold a grapple. */
  anchorsOnly: boolean
}

export function makeBox(spec: BoxSpec, id: number): Box {
  const cy = Math.cos(spec.yaw ?? 0)
  const sy = Math.sin(spec.yaw ?? 0)
  const cp = Math.cos(spec.pitch ?? 0)
  const sp = Math.sin(spec.pitch ?? 0)
  // Yaw about the world y axis applied after pitch about the box's x axis.
  const axes = [cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp] as const
  const half = [spec.w / 2, spec.h / 2, spec.d / 2] as const
  const bound = (i: number): number =>
    Math.abs(axes[i]!) * half[0] + Math.abs(axes[i + 3]!) * half[1] + Math.abs(axes[i + 6]!) * half[2]
  return {
    id,
    kind: spec.kind ?? 'stone',
    ghost: spec.ghost ?? false,
    checkpoint: spec.checkpoint ?? null,
    launch: spec.launch ?? 0,
    x: spec.x,
    y: spec.y,
    z: spec.z,
    half,
    axes,
    bx: bound(0),
    by: bound(1),
    bz: bound(2),
  }
}

export function makeWorld(specs: readonly BoxSpec[], spawn: World['spawn'], killY: number, anchorsOnly = false): World {
  const boxes = specs.map(makeBox)
  const solids = boxes.filter((b) => !b.ghost)
  return { boxes, solids, anchors: solids.filter((b) => b.kind === 'anchor'), spawn, killY, anchorsOnly }
}

export interface Contact {
  /** Distance from the sphere centre to the box surface; negative inside. */
  dist: number
  nx: number
  ny: number
  nz: number
  /** The nearest point is on a face, not on an edge or corner. */
  face: boolean
}

export const createContact = (): Contact => ({ dist: 0, nx: 0, ny: 0, nz: 0, face: false })

/** Nearest surface point of `b` seen from a point: distance and outward normal, written to `out`. */
export function boxDistance(b: Box, x: number, y: number, z: number, out: Contact): void {
  const a = b.axes
  const [hx, hy, hz] = b.half
  const dx = x - b.x
  const dy = y - b.y
  const dz = z - b.z
  const lx = dx * a[0] + dy * a[1] + dz * a[2]
  const ly = dx * a[3] + dy * a[4] + dz * a[5]
  const lz = dx * a[6] + dy * a[7] + dz * a[8]
  // How far outside each slab the point is.
  const ox = Math.max(Math.abs(lx) - hx, 0) * Math.sign(lx)
  const oy = Math.max(Math.abs(ly) - hy, 0) * Math.sign(ly)
  const oz = Math.max(Math.abs(lz) - hz, 0) * Math.sign(lz)
  let nx = ox
  let ny = oy
  let nz = oz
  const outside = Math.hypot(ox, oy, oz)
  if (outside > 1e-9) {
    out.dist = outside
    nx /= outside
    ny /= outside
    nz /= outside
    out.face = (ox !== 0 ? 1 : 0) + (oy !== 0 ? 1 : 0) + (oz !== 0 ? 1 : 0) === 1
  } else {
    // Inside: leave through the nearest face.
    const px = hx - Math.abs(lx)
    const py = hy - Math.abs(ly)
    const pz = hz - Math.abs(lz)
    nx = ny = nz = 0
    if (py <= px && py <= pz) ny = ly < 0 ? -1 : 1
    else if (px <= pz) nx = lx < 0 ? -1 : 1
    else nz = lz < 0 ? -1 : 1
    out.dist = -Math.min(px, py, pz)
    out.face = true
  }
  out.nx = nx * a[0] + ny * a[3] + nz * a[6]
  out.ny = nx * a[1] + ny * a[4] + nz * a[7]
  out.nz = nx * a[2] + ny * a[5] + nz * a[8]
}

/** Distance along the ray (unit direction) to the first solid, or `max` when nothing is hit. Ignores boxes that hold the origin. */
export function raycast(world: World, x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): number {
  let best = max
  for (const b of world.solids) {
    const rx = b.x - x
    const ry = b.y - y
    const rz = b.z - z
    // Skip boxes whose bounding sphere the ray misses.
    const along = rx * dx + ry * dy + rz * dz
    const r = Math.hypot(b.half[0], b.half[1], b.half[2])
    if (along < -r || along - r > best || rx * rx + ry * ry + rz * rz - along * along > r * r) continue
    let near = -Infinity
    let far = Infinity
    for (let i = 0; i < 3; i++) {
      const ax = b.axes[i * 3]!
      const ay = b.axes[i * 3 + 1]!
      const az = b.axes[i * 3 + 2]!
      const e = rx * ax + ry * ay + rz * az
      const f = dx * ax + dy * ay + dz * az
      const h = b.half[i]!
      if (Math.abs(f) < 1e-9) {
        if (Math.abs(e) > h) near = Infinity
        continue
      }
      const t1 = (e - h) / f
      const t2 = (e + h) / f
      near = Math.max(near, Math.min(t1, t2))
      far = Math.min(far, Math.max(t1, t2))
    }
    if (near >= 0 && near <= far && near < best) best = near
  }
  return best
}

export interface Pick {
  box: Box
  /** Where the ray meets the box, and the outward normal there. */
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
}

/** The first box along a ray, with the face it hits. For the editor; the game itself only needs the distance. */
export function pick(world: World, x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): Pick | null {
  const t = raycast(world, x, y, z, dx, dy, dz, max)
  if (t >= max) return null
  const at = { x: x + dx * t, y: y + dy * t, z: z + dz * t }
  // Just before the hit the ray is outside the box, so the nearest face there is the one it meets.
  const back = 1e-4
  const c = createContact()
  let found: Pick | null = null
  let nearest = 1e-3
  for (const box of world.solids) {
    boxDistance(box, at.x - dx * back, at.y - dy * back, at.z - dz * back, c)
    if (Math.abs(c.dist) >= nearest || c.nx * dx + c.ny * dy + c.nz * dz >= 0) continue
    nearest = Math.abs(c.dist)
    found = { box, ...at, nx: c.nx, ny: c.ny, nz: c.nz }
  }
  return found
}
