// A name plate: text on an opaque tag, its bottom centre at the node's origin (ui.md rule 15.11). Screen space.
import { BitmapText, Container, Texture } from 'pixi.js'
import type { Sprite } from 'pixi.js'
import { makeSprite } from './pool.ts'
import { TILE_PX } from './sprites.ts'

const LABEL_FONT_SIZE = 13
const LABEL_PAD_X = 3
const LABEL_PAD_Y = 1
/** The pennant at its art size: screen px, like the text. */
const PENNANT_PX = TILE_PX
const LABEL_TEXT = 0xf1e4c4
const LABEL_TAG = 0x2b2118
/** Opaque (ui.md rule 15.11): see-through plates lost contrast over the whitewashed wall. */
const LABEL_TAG_ALPHA = 1

export interface NamePlate {
  readonly node: Container
  readonly tag: Sprite
  /** `pennant`: the top earner's mark stands before the name, on the tag (almanac.md rule 7.4). Re-measures only on a change. */
  set(name: string, pennant: boolean): void
}

export function createPlate(pennantTexture: Texture): NamePlate {
  const node = new Container()
  const tag = makeSprite(node, Texture.WHITE)
  tag.anchor.set(0.5, 1)
  tag.tint = LABEL_TAG
  tag.alpha = LABEL_TAG_ALPHA
  const label = new BitmapText({
    text: ' ',
    style: { fontFamily: 'Bitter, Georgia, serif', fontSize: LABEL_FONT_SIZE, fontWeight: '700', fill: LABEL_TEXT },
  })
  label.anchor.set(0.5, 1)
  label.position.set(0, -LABEL_PAD_Y)
  node.addChild(label)
  const flag = makeSprite(node, pennantTexture)
  node.visible = false
  let shown: string | null = null
  flag.visible = false
  return {
    node,
    tag,
    set(name, pennant) {
      if (shown === name && flag.visible === pennant) return
      shown = name
      flag.visible = pennant
      label.text = name
      const flagW = pennant ? PENNANT_PX : 0
      tag.width = Math.ceil(label.width) + LABEL_PAD_X * 2 + flagW
      tag.height = Math.ceil(label.height) + LABEL_PAD_Y * 2
      label.x = flagW / 2
      flag.position.set(Math.round((flagW - tag.width) / 2) + 1, -Math.round(tag.height / 2))
    },
  }
}
