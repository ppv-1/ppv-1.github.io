// Pens, their animals and marks, orchard trees, and how fences and gates are drawn (specs/farm/stock.md rule 14, 15.6).
import { Container } from 'pixi.js'
import type { Sprite, Texture } from 'pixi.js'
import {
  claimedTile,
  decorAt,
  MAP_H,
  MAP_W,
  ORCHARD_ON,
  PENS_ON,
  PEN_ANIMALS,
  PEN_SIZE,
  RARITIES,
  penCover,
  SPECIES,
  treeStage,
  UNITS_PER_TILE,
} from '../engine/index.ts'
import type { FarmState, Pen, Rarity, StockProductId } from '../engine/index.ts'
import type { Prop } from './actors.ts'
import { chunkOf } from './chunks.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { TILE_PX } from './sprites.ts'
import type { Tables } from './textures.ts'

/** No animal pixel goes below this row of the pen (rule 14.6c). */
export const ANIMAL_FLOOR_ROW = 34
/** Top-left corner of the trough, pen px (rule 14.6b). */
export const TROUGH_OFFSET = { x: 16, y: 24 } as const
/** Top-left corners of the animals by order of moving in: left, middle, right (rule 14.6d). */
export const ANIMAL_HOMES: readonly (readonly [number, number])[] = [[4, 17], [16, 6], [28, 16]]
/** One small step; the offsets from home walk at most 2 px each way. */
export const STEP_MS = 700
const STEPS = [0, 1, 2, 1, 0, -1, -2, -1]
/** Marks hop by 1 px, this long up and this long down (rule 15.6b). */
export const HOP_MS = 600
/** Centres of the marks, pen px: one column for each animal on rows -7..8, the bowl alone on rows -23..-8 (rule 15.6a). */
export const MARK_CENTRES: readonly { x: number; y: number }[] = Array.from({ length: PEN_ANIMALS }, (_, i) => ({ x: 8 + i * TILE_PX, y: 1 }))
export const BOWL_CENTRE = { x: 24, y: -15 } as const
/** As the actors' shadows: applied here, never baked. */
const SHADOW_ALPHA = 0.35
const PEN_PX = PEN_SIZE * TILE_PX

/** Top-left corner, pen px, and idle frame of the animal in `place`. Phases differ, so no two step together. */
export function animalPose(penTile: number, place: number, nowMs: number, reduced: boolean): { x: number; y: number; frame: number } {
  const [x, y] = ANIMAL_HOMES[place]
  if (reduced) return { x, y, frame: 0 }
  const step = Math.floor(nowMs / STEP_MS + place / PEN_ANIMALS + (penTile % 7) / 7)
  return { x: x + STEPS[step % STEPS.length], y, frame: step % 2 }
}

/** The one mark of an animal: its waiting product, else the brush while untended, else none (rule 15.6). */
export type AnimalMark = { kind: 'product'; item: StockProductId; rarity: Rarity } | { kind: 'tend' } | null

export function animalMark(pen: Pen, place: number): AnimalMark {
  const animal = pen.animals[place]
  if (!animal || pen.species === null) return null
  if (animal.product !== null) return { kind: 'product', item: SPECIES[pen.species].product, rarity: animal.product }
  return animal.tended ? null : { kind: 'tend' }
}

/** Tonight's trough leaves an animal unfed (SK-AC-32). */
export function bowlShown(pen: Pen): boolean {
  return pen.species !== null && pen.trough < pen.animals.length * SPECIES[pen.species].servings
}

/** Whether the tile beside `i` in the direction n, e, s or w holds a rail fence or gate. */
function joins(state: Pick<FarmState, 'decor'>, i: number): boolean[] {
  const x = i % MAP_W
  const near = [i >= MAP_W ? i - MAP_W : -1, x < MAP_W - 1 ? i + 1 : -1, i < MAP_W * (MAP_H - 1) ? i + MAP_W : -1, x > 0 ? i - 1 : -1]
  return near.map((n) => {
    const decor = n < 0 ? null : decorAt(state, n)
    return decor === 'railFence' || decor === 'fieldGate'
  })
}

/** Bits n = 1, e = 2, s = 4, w = 8: the arms of a rail fence (rule 14.5a). */
export function fenceArms(state: Pick<FarmState, 'decor'>, i: number): number {
  return joins(state, i).reduce((bits, on, k) => (on ? bits | (1 << k) : bits), 0)
}

/** `v` with a fence or gate north or south and none east or west (rule 14.5b). */
export function gateAxis(state: Pick<FarmState, 'decor'>, i: number): 'h' | 'v' {
  const [n, e, s, w] = joins(state, i)
  return (n || s) && !e && !w ? 'v' : 'h'
}

/** Every tile a present player claims or stands on with any part (rule 8.2). */
export function playerTiles(state: Pick<FarmState, 'players'>): Set<number> {
  const out = new Set<number>()
  const half = UNITS_PER_TILE / 2
  for (const id in state.players) {
    const p = state.players[id]
    const claim = claimedTile(p)
    out.add(claim.y * MAP_W + claim.x)
    for (let y = Math.floor((p.y - half) / UNITS_PER_TILE); y <= Math.floor((p.y + half - 1) / UNITS_PER_TILE); y++) {
      for (let x = Math.floor((p.x - half) / UNITS_PER_TILE); x <= Math.floor((p.x + half - 1) / UNITS_PER_TILE); x++) out.add(y * MAP_W + x)
    }
  }
  return out
}

interface PenView extends Prop {
  marks: Container
  shadows: Sprite[]
  animals: Sprite[]
  trough: Sprite
  bowl: Sprite
  icons: Sprite[]
  rarities: Sprite[]
}

interface TreeView extends Prop {
  shadow: Sprite
  body: Sprite
}

export interface Stock {
  /** The pens and trees in `sorted` now, for the depth sort. */
  readonly props: readonly Prop[]
  /** Marks of every pen, above all players. */
  readonly marks: Container
  /** Makes, updates and frees the pens and trees of the live chunks. */
  update(state: Readonly<FarmState>, isLive: (chunk: number) => boolean, nowMs: number, reduced: boolean): void
}

/** Live when a tile, or one up to two rows above it (marks and canopies rise there), is in a live chunk. */
function near(tiles: readonly number[], isLive: (chunk: number) => boolean): boolean {
  return tiles.some((i) => {
    const x = i % MAP_W
    const y = Math.floor(i / MAP_W)
    return isLive(chunkOf(x, y)) || isLive(chunkOf(x, Math.max(0, y - 2)))
  })
}

export function createStock(tables: Tables, sorted: Container): Stock {
  const marks = sorted.addChild(new Container())
  marks.zIndex = Number.MAX_SAFE_INTEGER
  const pens = new Map<string, PenView>()
  const trees = new Map<string, TreeView>()
  const props: Prop[] = []

  /** A sprite whose top-left corner is (x, y) of the pen, whatever its anchor. */
  function at(s: Sprite, x: number, y: number): void {
    s.position.set(x + s.anchor.x * s.width - PEN_PX / 2, y + s.anchor.y * s.height - PEN_PX)
  }

  function makePen(tile: number): PenView {
    const footX = ((tile % MAP_W) + PEN_SIZE / 2) * TILE_PX
    const footY = (Math.floor(tile / MAP_W) + PEN_SIZE) * TILE_PX
    const node = sorted.addChild(new Container())
    node.position.set(footX, footY)
    const own = marks.addChild(new Container())
    const each = (parent: Container, tex: Texture): Sprite[] => Array.from({ length: PEN_ANIMALS }, () => makeSprite(parent, tex))
    makeSprite(node, tables.penBack)
    const shadows = each(node, tables.shadowSmall)
    for (const s of shadows) s.alpha = SHADOW_ALPHA
    // Drawn by bottom row (rule 14.6e): middle, right, left.
    const animals: Sprite[] = []
    for (const place of [1, 2, 0]) animals[place] = makeSprite(node, tables.markTend)
    makeSprite(node, tables.penFront)
    const trough = makeSprite(node, tables.troughEmpty)
    // The marks' positions are pen px from the top-left corner.
    own.position.set(footX - PEN_PX / 2, footY - PEN_PX)
    const bowl = makeSprite(own, tables.markHungry)
    bowl.position.set(BOWL_CENTRE.x, BOWL_CENTRE.y)
    const icons = each(own, tables.markTend)
    const rarities = each(own, tables.marker[0])
    MARK_CENTRES.forEach((c, i) => {
      icons[i].position.set(c.x, c.y)
      rarities[i].position.set(c.x, c.y)
    })
    return { node, marks: own, shadows, animals, trough, bowl, icons, rarities, key: { footY, kind: 'prop', x: footX, id: `pen:${tile}` } }
  }

  function drawPen(view: PenView, pen: Pen, tile: number, nowMs: number, reduced: boolean): void {
    setTexture(view.trough, pen.trough > 0 ? tables.troughFull : tables.troughEmpty)
    at(view.trough, TROUGH_OFFSET.x, TROUGH_OFFSET.y)
    view.bowl.visible = bowlShown(pen)
    for (let i = 0; i < PEN_ANIMALS; i++) {
      const animal = view.animals[i]
      const here = pen.species !== null && i < pen.animals.length
      animal.visible = view.shadows[i].visible = here
      if (here && pen.species !== null) {
        const pose = animalPose(tile, i, nowMs, reduced)
        setTexture(animal, tables.animal[pen.species][pose.frame])
        at(animal, pose.x, pose.y)
        view.shadows[i].position.set(animal.x, animal.y - 1)
      }
      const mark = animalMark(pen, i)
      view.icons[i].visible = mark !== null
      view.rarities[i].visible = mark?.kind === 'product' && mark.rarity !== 'common'
      if (mark === null) continue
      setTexture(view.icons[i], mark.kind === 'tend' ? tables.markTend : tables.item(`item.${mark.item}`))
      if (mark.kind === 'product' && mark.rarity !== 'common') {
        setTexture(view.rarities[i], tables.marker[RARITIES.indexOf(mark.rarity) - 1])
      }
    }
    const hop = reduced || Math.floor((nowMs + tile * 97) / HOP_MS) % 2 === 0 ? 0 : -1
    view.marks.y = view.key.footY - PEN_PX + hop
  }

  function makeTree(tile: number): TreeView {
    const footX = tileFootX(tile % MAP_W)
    const footY = tileFootY(Math.floor(tile / MAP_W))
    const node = sorted.addChild(new Container())
    node.position.set(footX, footY)
    const shadow = makeSprite(node, tables.shadowSmall)
    shadow.alpha = SHADOW_ALPHA
    shadow.position.set(0, -1)
    const body = makeSprite(node, tables.paver)
    return { node, shadow, body, key: { footY, kind: 'prop', x: footX, id: `fruit:${tile}` } }
  }

  /** Frees the views whose pen or tree is gone or out of the live chunks. */
  function sweep<T extends Prop>(views: Map<string, T>, keep: ReadonlySet<string>, free: (v: T) => void): void {
    for (const [key, view] of views) {
      if (keep.has(key)) continue
      free(view)
      view.node.destroy({ children: true })
      views.delete(key)
    }
  }

  return {
    props,
    marks,
    update(state, isLive, nowMs, reduced) {
      const shownPens = new Set<string>()
      const shownTrees = new Set<string>()
      if (PENS_ON) {
        for (const key in state.pens) {
          const tile = Number(key)
          if (!near(penCover(tile), isLive)) continue
          shownPens.add(key)
          let view = pens.get(key)
          if (!view) pens.set(key, (view = makePen(tile)))
          drawPen(view, state.pens[key], tile, nowMs, reduced)
        }
      }
      if (ORCHARD_ON) {
        for (const key in state.trees) {
          const tile = Number(key)
          if (!near([tile], isLive)) continue
          shownTrees.add(key)
          let view = trees.get(key)
          if (!view) trees.set(key, (view = makeTree(tile)))
          const tree = state.trees[key]
          const stage = treeStage(tree)
          setTexture(view.body, tables.orchard[tree.kind][stage][state.season])
          view.shadow.visible = stage > 0
          setTexture(view.shadow, stage > 1 ? tables.shadowLarge : tables.shadowSmall)
        }
      }
      sweep(pens, shownPens, (v) => v.marks.destroy({ children: true }))
      sweep(trees, shownTrees, () => undefined)
      props.length = 0
      props.push(...pens.values(), ...trees.values())
    },
  }
}
