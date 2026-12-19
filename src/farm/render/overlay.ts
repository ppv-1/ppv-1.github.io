// Layers 5, 7 and 8 (ui.md rule 5.4): target highlights, tile effects and the night tint.
import { Container, Sprite, Texture } from 'pixi.js'
import type { TileXY } from '../engine/index.ts'
import { MAX_EFFECTS, effectProgress } from './effects.ts'
import type { Effects } from './effects.ts'
import type { Camera } from './camera-type.ts'
import { NIGHT_COLOR, nightAlpha } from './night.ts'
import { makeSprite, setTexture, tileCentreX, tileCentreY, tileFootX, tileFootY } from './pool.ts'
import type { Tables } from './textures.ts'

/** A harvest icon rises this many art px over its life. */
export const HARVEST_RISE_PX = 8

export interface Highlights {
  readonly container: Container
  update(target: TileXY | null, hovered: TileXY | null): void
}

export function createHighlights(tables: Tables): Highlights {
  const container = new Container()
  const reach = makeSprite(container, tables.reach)
  const far = makeSprite(container, tables.far)
  reach.visible = false
  far.visible = false
  return {
    container,
    update(target, hovered) {
      reach.visible = target !== null
      if (target) reach.position.set(tileFootX(target.x), tileFootY(target.y))
      const farShown = hovered !== null && !(target && hovered.x === target.x && hovered.y === target.y)
      far.visible = farShown
      if (farShown && hovered) far.position.set(tileFootX(hovered.x), tileFootY(hovered.y))
    },
  }
}

export interface EffectSprites {
  readonly container: Container
  update(fx: Effects, nowMs: number, reduced: boolean): void
}

export function createEffectSprites(tables: Tables): EffectSprites {
  const container = new Container()
  const sprites: Sprite[] = []
  for (let i = 0; i < MAX_EFFECTS; i++) {
    const s = makeSprite(container, tables.far)
    s.visible = false
    sprites.push(s)
  }
  return {
    container,
    update(fx, nowMs, reduced) {
      for (let i = 0; i < MAX_EFFECTS; i++) {
        const rec = fx.records[i]
        const s = sprites[i]
        const p = effectProgress(rec, nowMs)
        if (p === null) {
          s.visible = false
          continue
        }
        s.visible = true
        s.alpha = 1 - p
        if (rec.kind === 'harvest') {
          setTexture(s, tables.item(rec.item))
          const rise = reduced ? 0 : Math.round(HARVEST_RISE_PX * p)
          s.position.set(tileCentreX(rec.tx), tileCentreY(rec.ty) - rise)
        } else {
          setTexture(s, tables.far)
          s.position.set(tileFootX(rec.tx), tileFootY(rec.ty))
        }
      }
    },
  }
}

export interface NightLayer {
  readonly sprite: Sprite
  update(dayMinute: number, reduced: boolean, camera: Camera): void
}

export function createNight(): NightLayer {
  const sprite = new Sprite(Texture.WHITE)
  sprite.tint = NIGHT_COLOR
  sprite.visible = false
  return {
    sprite,
    update(dayMinute, reduced, camera) {
      const a = nightAlpha(dayMinute, reduced)
      sprite.visible = a > 0
      if (a <= 0) return
      sprite.alpha = a
      sprite.position.set(camera.offsetX / camera.zoom, camera.offsetY / camera.zoom)
      sprite.width = camera.widthPx / camera.zoom
      sprite.height = camera.heightPx / camera.zoom
    },
  }
}

