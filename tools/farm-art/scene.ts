// Composes a still scene from baked frames (specs/farm/art.md rule 9). Pure: frames and scene in, RGBA out.
import { BASE_PALETTE, ROLES, type Palette, type Role, hexToRgb } from './palette.ts'
import type { Frame } from './variants.ts'

/**
 * One draw step. `x`, `y` place the frame's top-left corner in art px. A `shade` step draws nothing of its own:
 * every scene pixel under the frame's opaque pixels takes the darker role of the shade map, so a drop shadow
 * stays opaque and inside the palette.
 */
export interface SceneOp {
  readonly sprite: string
  readonly x: number
  readonly y: number
  readonly shade?: true
}

export interface Scene {
  readonly w: number
  readonly h: number
  /** Draw order: later steps cover earlier ones. */
  readonly ops: readonly SceneOp[]
}

export type ShadeMap = Readonly<Partial<Record<Role, Role>>>

export interface Composed {
  readonly w: number
  readonly h: number
  readonly rgba: Uint8Array
}

const OPAQUE = 255

function rgbKey(r: number, g: number, b: number): number {
  return (r << 16) | (g << 8) | b
}

export function composeScene(frames: readonly Frame[], scene: Scene, shade: ShadeMap, palette: Palette = BASE_PALETTE): Composed {
  const byName = new Map(frames.map((f) => [f.name, f]))
  const darker = new Map<number, [number, number, number]>()
  for (const role of ROLES) {
    const to = shade[role]
    if (to === undefined) continue
    const [r, g, b] = hexToRgb(palette[role])
    darker.set(rgbKey(r, g, b), hexToRgb(palette[to]))
  }
  const { w: W, h: H } = scene
  const out = new Uint8Array(W * H * 4)
  scene.ops.forEach((op, step) => {
    const f = byName.get(op.sprite)
    if (f === undefined) throw new Error(`scene step ${step}: no frame '${op.sprite}'`)
    for (let y = 0; y < f.h; y++) {
      const sy = op.y + y
      if (sy < 0 || sy >= H) continue
      for (let x = 0; x < f.w; x++) {
        const sx = op.x + x
        if (sx < 0 || sx >= W) continue
        const src = (y * f.w + x) * 4
        if (f.rgba[src + 3] !== OPAQUE) continue
        const dst = (sy * W + sx) * 4
        if (op.shade === true) {
          const to = darker.get(rgbKey(out[dst], out[dst + 1], out[dst + 2]))
          if (to !== undefined) out.set(to, dst)
        } else {
          out.set(f.rgba.subarray(src, src + 4), dst)
        }
      }
    }
  })
  for (let i = 0; i < W * H; i++) {
    if (out[i * 4 + 3] !== OPAQUE) throw new Error(`scene pixel (${i % W}, ${Math.floor(i / W)}) is left transparent`)
  }
  return { w: W, h: H, rgba: out }
}
