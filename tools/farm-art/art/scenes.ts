// The three Overgrowth pictures (specs/farm/clearing.md rules 10.7 and 14.5): one 10 x 4 patch of new land in spring,
// with the objects seed 1 puts there at each setting. Frame names only: the drawings are art/objects.ts and art/terrain.ts.
import type { SceneOp } from '../scene.ts'

const T = 16
export const OVERGROWTH_W = 10 * T
export const OVERGROWTH_H = 4 * T
/** Tall grass reaches this far past its tile. */
const OVERHANG = 4

/** Top-left tile. No water, tree, cache or cache ring in the patch. */
const PATCH = { x: 79, y: 19 }

/**
 * What `generatedObject` of src/farm/engine/objects.ts gives there for seed 1. Written out, because tools/ may not import
 * the engine; the draw is part of the save format after release (rule 3.5), so it does not move.
 */
const OBJECTS = {
  off: ['..........', '..........', '..........', '..........'],
  light: ['.llww.....', 'wslsw.....', 'lllw....br', 'lslsw..ww.'],
  wild: ['.llww....r', 'wslsww....', 'lllwsw..br', 'lslswlwww.'],
} as const
type Overgrowth = keyof typeof OBJECTS

const SPRITES: Readonly<Record<string, string>> = {
  w: 'object.weed.spring',
  l: 'object.log',
  r: 'object.rock',
  s: 'object.stump',
  b: 'object.boulder',
}

/** The layers and variants of the renderer: ground by column, then tall grass and objects by checkerboard (rule 14.1). */
function scene(setting: Overgrowth): SceneOp[] {
  const ground: SceneOp[] = []
  const tall: SceneOp[] = []
  const objects: SceneOp[] = []
  OBJECTS[setting].forEach((row, j) => {
    ;[...row].forEach((key, i) => {
      const at = { x: i * T, y: j * T }
      ground.push({ sprite: `ground.spring.${(PATCH.x + i) % 2}`, ...at })
      const sprite = SPRITES[key]
      if (sprite === undefined) return
      const variant = (PATCH.x + i + PATCH.y + j) % 2
      tall.push({ sprite: `ground.tall.spring.${variant}`, x: at.x - OVERHANG, y: at.y - OVERHANG })
      objects.push({ sprite: `${sprite}.${variant}`, ...at })
    })
  })
  return [...ground, ...tall, ...objects]
}

/** Bakes to `overgrowth-{off,light,wild}.png`. */
export const OVERGROWTH_SCENES: Readonly<Record<Overgrowth, readonly SceneOp[]>> = {
  off: scene('off'),
  light: scene('light'),
  wild: scene('wild'),
}
