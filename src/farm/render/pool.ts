// Sprite helpers shared by the layers. Anchors come from the atlas (`texture.defaultAnchor`).
import { Sprite } from 'pixi.js'
import type { Container, Texture } from 'pixi.js'
import { TILE_PX } from './sprites.ts'

/** A sprite with the texture's anchor, added to `parent`. Only called while building the scene. */
export function makeSprite(parent: Container | null, texture: Texture): Sprite {
  const s = new Sprite(texture)
  if (texture.defaultAnchor) s.anchor.copyFrom(texture.defaultAnchor)
  if (parent) parent.addChild(s)
  return s
}

/** Texture swap that also follows the new texture's anchor. No-op when nothing changes. */
export function setTexture(sprite: Sprite, texture: Texture): void {
  if (sprite.texture === texture) return
  sprite.texture = texture
  const a = texture.defaultAnchor
  if (a && (sprite.anchor.x !== a.x || sprite.anchor.y !== a.y)) sprite.anchor.copyFrom(a)
}

/** Art px of the bottom-centre of tile (tx, ty), the anchor point of a `b` sprite. */
export function tileFootX(tx: number): number {
  return tx * TILE_PX + TILE_PX / 2
}
export function tileFootY(ty: number): number {
  return (ty + 1) * TILE_PX
}
export function tileCentreX(tx: number): number {
  return tx * TILE_PX + TILE_PX / 2
}
export function tileCentreY(ty: number): number {
  return ty * TILE_PX + TILE_PX / 2
}

export function countNodes(root: Container): number {
  let n = 1
  for (const c of root.children) n += countNodes(c as Container)
  return n
}
