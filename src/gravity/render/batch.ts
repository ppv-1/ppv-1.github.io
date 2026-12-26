// A reusable list of box instances. Everything drawn in this game is an instance of one unit cube.

/** Centre, three half axes, look and tone. */
export const FLOATS = 14

export class Batch {
  readonly data: Float32Array
  count = 0
  constructor(capacity: number) {
    this.data = new Float32Array(capacity * FLOATS)
  }

  clear(): void {
    this.count = 0
  }

  /** Axis arguments are half vectors. Past the capacity a box is dropped. */
  box(
    x: number, y: number, z: number,
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    look: number, tone: number,
  ): void {
    const o = this.count * FLOATS
    if (o + FLOATS > this.data.length) return
    const d = this.data
    d[o] = x
    d[o + 1] = y
    d[o + 2] = z
    d[o + 3] = ax
    d[o + 4] = ay
    d[o + 5] = az
    d[o + 6] = bx
    d[o + 7] = by
    d[o + 8] = bz
    d[o + 9] = cx
    d[o + 10] = cy
    d[o + 11] = cz
    d[o + 12] = look
    d[o + 13] = tone
    this.count++
  }

  /** A square bar between two points. */
  beam(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, thick: number, look: number, tone: number): void {
    const dx = (x1 - x0) / 2
    const dy = (y1 - y0) / 2
    const dz = (z1 - z0) / 2
    const flat = Math.hypot(dx, dz)
    const len = Math.hypot(flat, dy)
    if (len < 1e-5) return
    const h = thick / 2
    // Side axis level with the ground, or world x for an upright bar.
    const sx = flat > 1e-5 ? dz / flat : 1
    const sz = flat > 1e-5 ? -dx / flat : 0
    const ux = (dy * sz) / len
    const uy = (dz * sx - dx * sz) / len
    const uz = (-dy * sx) / len
    this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, sx * h, 0, sz * h, ux * h, uy * h, uz * h, dx, dy, dz, look, tone)
  }
}
