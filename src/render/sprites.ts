import { Sprite } from 'pixi.js'
import type { Container, Texture } from 'pixi.js'

/** A hidden, non-interactive sprite added to `parent`. Only called while a playfield is built. */
export function makeSpriteIn(parent: Container, texture: Texture): Sprite {
  const s = new Sprite(texture)
  s.visible = false
  s.eventMode = 'none'
  parent.addChild(s)
  return s
}
