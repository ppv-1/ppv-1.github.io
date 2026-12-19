// The landing page's still scene (specs/farm/art.md rule 9): 10 x 6 tiles of the sheet's own spring sprites.
// Focal point: the tilled patch at the centre with the player beside it; tree, pond corner and fence frame it.
import type { SceneOp, ShadeMap } from '../scene.ts'

const T = 16
const COLS = 10
const ROWS = 6
export const PREVIEW_W = COLS * T
export const PREVIEW_H = ROWS * T

/** Matches the renderer's drop-shadow lift (src/farm/render/actors.ts), so the shadow sits where the game draws it. */
const SHADOW_LIFT = 1
const SHADOW_H = 8

const PATH_ROW = 2
/** Pond tiles: the top-right corner, running off the top and right edges. */
const POND = { x0: 7, x1: 9, y0: 0, y1: 1 }
const TREE_X = 8
const PATCH = { x0: 2, y0: 3 }
const FENCE = { row: 5, x0: 1, x1: 8 }
const PLAYER_TILE = { x: 8, y: 4 }

/** Patch tiles, row by row: soil (w wet, d dry) and the crop on it, or null for bare soil. */
const PATCH_ROWS: readonly (readonly [string, string | null])[][] = [
  [['w', 'crop.dewbulb.3'], ['w', 'crop.dewbulb.3'], ['w', 'crop.sunpod.3'], ['d', 'crop.sunpod.2'], ['d', 'crop.flarecurl.1'], ['d', null]],
  [['w', 'crop.duskgourd.3'], ['w', 'crop.duskgourd.2'], ['w', 'crop.dewbulb.2'], ['d', 'crop.sunpod.1'], ['d', 'crop.dewbulb.0'], ['d', null]],
]

/** Under a shadow each colour takes the next darker step of its own material. */
export const PREVIEW_SHADE: ShadeMap = {
  sprout: 'leaf-light',
  'leaf-light': 'leaf-mid',
  'leaf-mid': 'leaf-dark',
  straw: 'soil-mid',
  'soil-mid': 'soil-dark',
  'soil-dark': 'soil-wet',
  'stone-light': 'stone-mid',
  'stone-mid': 'stone-dark',
}

const inPond = (x: number, y: number): boolean => x >= POND.x0 && x <= POND.x1 && y >= POND.y0 && y <= POND.y1
const at = (sprite: string, tx: number, ty: number): SceneOp => ({ sprite, x: tx * T, y: ty * T })
/** A shadow frame centred under a foot point, as the renderer places it. */
const shadow = (sprite: string, w: number, footX: number, footY: number): SceneOp => ({
  sprite,
  x: footX - w / 2,
  y: footY - SHADOW_LIFT - SHADOW_H / 2,
  shade: true,
})

function scene(): SceneOp[] {
  const ops: SceneOp[] = []
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (inPond(x, y)) ops.push(at('water.spring.0', x, y))
      else if (y === PATH_ROW) ops.push(at('path', x, y))
      else ops.push(at(`ground.spring.${(y * COLS + x) % 2}`, x, y))
    }
  }
  for (let y = POND.y0; y <= POND.y1; y++) {
    for (let x = POND.x0; x <= POND.x1; x++) {
      // Only sides that face land inside the frame; the pond runs on past the top and right edges.
      if (x - 1 >= 0 && !inPond(x - 1, y)) ops.push(at('shore.spring.w', x, y))
      if (y + 1 < ROWS && !inPond(x, y + 1)) ops.push(at('shore.spring.s', x, y))
    }
  }
  PATCH_ROWS.forEach((row, j) =>
    row.forEach(([soil, crop], i) => {
      const tx = PATCH.x0 + i
      const ty = PATCH.y0 + j
      ops.push(at(soil === 'w' ? 'soil.tilled.wet' : 'soil.tilled.dry', tx, ty))
      if (crop !== null) ops.push(at(crop, tx, ty))
    }),
  )
  // Props in foot order (back to front), each over its own shadow.
  ops.push(shadow('shadow.large', 2 * T, TREE_X + T, 2 * T))
  ops.push({ sprite: 'tree.spring', x: TREE_X, y: 0 })
  const footX = PLAYER_TILE.x * T + T / 2
  const footY = (PLAYER_TILE.y + 1) * T
  ops.push(shadow('shadow.small', T, footX, footY))
  ops.push({ sprite: 'player.0.left.idle', x: footX - T / 2, y: footY - 24 })
  for (let x = FENCE.x0; x <= FENCE.x1; x++) {
    ops.push(at('fence.post', x, FENCE.row))
    if (x > FENCE.x0) ops.push(at('fence.rail.w', x, FENCE.row))
    if (x < FENCE.x1) ops.push(at('fence.rail.e', x, FENCE.row))
  }
  return ops
}

export const PREVIEW_SCENE: readonly SceneOp[] = scene()
