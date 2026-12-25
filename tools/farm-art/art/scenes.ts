// The three Overgrowth pictures (specs/farm/clearing.md rules 10.7 and 14.5): one 10 x 4 patch of new land in spring,
// with the objects seed 1 puts there at each setting. Frame names only: the drawings are art/objects.ts.
import type { SceneOp } from '../scene.ts'

const T = 16
const COLS = 10
const ROWS = 4
export const OVERGROWTH_W = COLS * T
export const OVERGROWTH_H = ROWS * T

const SEED = 1
const MAP_W = 96
/** Top-left tile. No water, tree, cache or cache ring in the patch; 19 objects on light, 29 on wild (rule 3.4: 20 and 28). */
const PATCH = { x: 22, y: 50 }

/** Rule 3.4, new land, per 1,000 tiles: weed, log, rock, stump, boulder. */
const PER_MILLE = {
  off: [0, 0, 0, 0, 0],
  light: [240, 80, 110, 35, 35],
  wild: [340, 110, 140, 55, 55],
} as const
type Overgrowth = keyof typeof PER_MILLE
const SPRITES = ['object.weed.spring', 'object.log', 'object.rock', 'object.stump', 'object.boulder'] as const

/**
 * `nextInt(stream(SEED, tile, OBJECT_SALT), 1000)` of src/farm/engine/{stream,rng}.ts. A copy, because tools/ may not
 * import the engine; the numbers are part of the save format (rule 3.5), so they do not move.
 */
function draw(tile: number): number {
  const s = ((SEED ^ Math.imul(tile + 1, 0x9e3779b1) ^ 0x4f424a53) + 0x6d2b79f5) >>> 0
  let t = Math.imul(s ^ (s >>> 15), s | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return Math.floor((((t ^ (t >>> 14)) >>> 0) * 1000) / 2 ** 32)
}

function scene(setting: Overgrowth): SceneOp[] {
  const ops: SceneOp[] = []
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const at = { x: i * T, y: j * T }
      // The variants the renderer picks: ground by column, objects by checkerboard (rule 14.1).
      ops.push({ sprite: `ground.spring.${(PATCH.x + i) % 2}`, ...at })
      let r = draw((PATCH.y + j) * MAP_W + PATCH.x + i)
      const kind = PER_MILLE[setting].findIndex((share) => (r -= share) < 0)
      if (kind >= 0) ops.push({ sprite: `${SPRITES[kind]}.${(PATCH.x + i + PATCH.y + j) % 2}`, ...at })
    }
  }
  return ops
}

/** Bakes to `overgrowth-{off,light,wild}.png`. */
export const OVERGROWTH_SCENES: Readonly<Record<Overgrowth, readonly SceneOp[]>> = {
  off: scene('off'),
  light: scene('light'),
  wild: scene('wild'),
}
