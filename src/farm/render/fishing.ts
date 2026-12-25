// The held rod, the line and the float of a cast (specs/farm/pantry.md rules 12.6 and 12.7). Art px throughout.
import { Graphics } from 'pixi.js'
import type { Container, Sprite } from 'pixi.js'
import type { Facing, Player } from '../engine/index.ts'
import { makeSprite, setTexture, tileCentreX } from './pool.ts'
import { TILE_PX } from './sprites.ts'
import type { Tables } from './textures.ts'

type Point = readonly [number, number]
interface RodPoints {
  readonly hand: Point
  readonly tip: Point
}

/** From the upper left corner of the 16 x 24 player frame, y down; points may lie outside the frame (rule 12.6). */
export const ROD_POINTS: Readonly<Record<Facing, RodPoints>> = {
  down: { hand: [14, 15], tip: [21, 29] },
  up: { hand: [14, 14], tip: [20, -8] },
  left: { hand: [5, 14], tip: [-10, -3] },
  right: { hand: [10, 14], tip: [25, -3] },
}
/** The cast with `use` frames 0 and 1; facing up and down, and with reduced motion, the rod is at ROD_POINTS at once. */
export const ROD_CAST_POINTS: Readonly<Partial<Record<Facing, readonly [RodPoints, RodPoints]>>> = {
  left: [
    { hand: [8, 10], tip: [13, -8] },
    { hand: [3, 13], tip: [-14, 2] },
  ],
  right: [
    { hand: [7, 10], tip: [2, -8] },
    { hand: [12, 13], tip: [29, 2] },
  ],
}

/** The player sprite is anchored bottom centre on the feet. */
const FRAME_LEFT = -8
const FRAME_TOP = -24
/** Rows of the float picture where its top is, resting and dipped. */
const FLOAT_TOP = [3, 6] as const
/** The line hangs this far below the straight stroke at its middle (the curve's control point is twice that). */
const LINE_SAG = 2
const LINE_STEPS = 8
const ROD_WOOD = 0x94693f
const ROD_INK = 0x2b2118
const LINE_PAPER = 0xf1e4c4

/** `useFrame` is the running frame of the use animation, -1 when none. `cast` is true while the rod is still swinging. */
export function rodAt(facing: Facing, useFrame: number, reduced: boolean): RodPoints & { cast: boolean } {
  const swing = !reduced && (useFrame === 0 || useFrame === 1) ? ROD_CAST_POINTS[facing]?.[useFrame] : undefined
  return { ...(swing ?? ROD_POINTS[facing]), cast: swing !== undefined }
}

/** The float picture's bottom centre in map art px, and the row of its top. */
export function floatAt(line: { tx: number; ty: number }, dipped: boolean): { x: number; y: number; top: number } {
  return { x: tileCentreX(line.tx), y: (line.ty + 1) * TILE_PX, top: FLOAT_TOP[dipped ? 1 : 0] }
}

/** The art px of a 1 px stroke, ends included. */
function stroke([x0, y0]: Point, [x1, y1]: Point): [number, number][] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
  return Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1))])
}

/** The wood pixels, and the ink on their right and lower side. */
export function rodPixels(hand: Point, tip: Point): { wood: [number, number][]; ink: [number, number][] } {
  const wood = stroke(hand, tip)
  return { wood, ink: wood.flatMap(([x, y]): [number, number][] => [[x + 1, y], [x, y + 1]]) }
}

/** A sagging stroke from `from` to `to`. */
export function linePixels(from: Point, to: Point): [number, number][] {
  const point = (i: number): Point => {
    const t = i / LINE_STEPS
    const sag = 4 * LINE_SAG * t * (1 - t)
    return [Math.round(from[0] + (to[0] - from[0]) * t), Math.round(from[1] + (to[1] - from[1]) * t + sag)]
  }
  return Array.from({ length: LINE_STEPS }, (_, i) => stroke(point(i), point(i + 1)).slice(i === 0 ? 0 : 1)).flat()
}

export interface FishingView {
  /**
   * Draws the cast of `player`, whose sprite is `body` inside `node`; hides it when no line is out. The node stands on the
   * player's feet. `dipped` shows the bite.
   */
  update(player: Readonly<Player>, useFrame: number, dipped: boolean, reduced: boolean): void
}

/** One pooled Graphics and float per player, made at the first cast: nothing exists while fishing is off. */
export function createFishingView(tables: Tables, node: Container, body: Sprite): FishingView {
  const art = new Graphics()
  let float: Sprite | null = null
  let drawn = ''

  const paint = (pixels: readonly Point[], color: number): void => {
    for (const [x, y] of pixels) art.rect(x, y, 1, 1)
    art.fill(color)
  }

  return {
    update(player, useFrame, dipped, reduced) {
      const line = player.line
      if (!line) {
        if (float) art.visible = float.visible = false
        return
      }
      if (!float) {
        // Both sit directly in the player's node, so they sort with the farmer.
        node.addChild(art)
        float = makeSprite(node, tables.float[0])
      }
      // Facing up, the farmer covers rod, line and float.
      const under = player.facing === 'up'
      if (under !== node.getChildIndex(art) < node.getChildIndex(body)) {
        if (under) {
          node.addChildAt(art, node.getChildIndex(body))
          node.addChildAt(float, node.getChildIndex(body))
        } else node.addChild(art, float)
      }
      const rod = rodAt(player.facing, useFrame, reduced)
      const at = floatAt(line, dipped)
      const fx = at.x - node.x
      const fy = at.y - node.y
      art.visible = true
      float.visible = !rod.cast
      setTexture(float, tables.float[dipped ? 1 : 0])
      float.position.set(fx, fy)
      const key = `${player.facing},${useFrame},${rod.cast},${fx},${fy},${at.top}`
      if (key === drawn) return
      drawn = key
      const local = ([x, y]: Point): Point => [FRAME_LEFT + x, FRAME_TOP + y]
      const hand = local(rod.hand)
      const tip = local(rod.tip)
      const { wood, ink } = rodPixels(hand, tip)
      art.clear()
      // The line first, so the rod lies over its end. It is not out until the swing is over.
      if (!rod.cast) paint(linePixels(tip, [fx, fy - TILE_PX + at.top]), LINE_PAPER)
      paint(ink, ROD_INK)
      paint(wood, ROD_WOOD)
    },
  }
}
