// Layers 3 and 4 (ui.md rule 5.4): one pooled plot sprite and one pooled crop sprite per soil tile, diffed.
import { Container } from 'pixi.js'
import type { Sprite } from 'pixi.js'
import { MAP_H, MAP_W, tileAt } from '../engine/index.ts'
import type { FarmState } from '../engine/index.ts'
import {
  CROP_NONE,
  CROP_WITHERED,
  PLOT_NONE,
  PLOT_WET,
  createFieldCodes,
  encodeField,
} from './encode.ts'
import { twinkleAlpha } from './effects.ts'
import { makeSprite, setTexture, tileCentreX, tileCentreY, tileFootX, tileFootY } from './pool.ts'
import { CROP_STAGE_COUNT } from './sprites.ts'
import type { Tables } from './textures.ts'

export interface FieldLayers {
  readonly plots: Container
  readonly crops: Container
  /** Touches only tiles whose plot, crop or rarity changed since the last call. */
  update(state: Readonly<FarmState>): void
  /** Slow glimmer of the rarity markers (almanac.md rule 15.11); still when `reduced`. */
  twinkle(nowMs: number, reduced: boolean): void
}

export function createField(tables: Tables): FieldLayers {
  const plots = new Container()
  const crops = new Container()
  const plotSprites: (Sprite | null)[] = Array.from({ length: MAP_W * MAP_H }, () => null)
  const cropSprites: (Sprite | null)[] = Array.from({ length: MAP_W * MAP_H }, () => null)
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (tileAt(x, y) !== 'soil') continue
      const i = y * MAP_W + x
      const p = makeSprite(plots, tables.soilDry)
      p.position.set(tileFootX(x), tileFootY(y))
      p.visible = false
      plotSprites[i] = p
      const c = makeSprite(crops, tables.withered)
      c.position.set(tileFootX(x), tileFootY(y))
      c.visible = false
      cropSprites[i] = c
    }
  }
  // Markers sit in the crop layer, after every crop sprite, so no crop is drawn over one. Made on first use.
  const markerSprites = new Map<number, Sprite>()
  const codes = createFieldCodes()
  return {
    plots,
    crops,
    twinkle(nowMs, reduced) {
      for (const [tile, marker] of markerSprites) if (marker.visible) marker.alpha = twinkleAlpha(tile, nowMs, reduced)
    },
    update(state) {
      const n = encodeField(state, codes.plots, codes.crops, codes.rarities, codes.changed)
      for (let k = 0; k < n; k++) {
        const i = codes.changed[k]
        const p = plotSprites[i]
        const c = cropSprites[i]
        if (!p || !c) continue
        const pc = codes.plots[i]
        if (pc === PLOT_NONE) p.visible = false
        else {
          setTexture(p, pc === PLOT_WET ? tables.soilWet : tables.soilDry)
          p.visible = true
        }
        const cc = codes.crops[i]
        if (cc === CROP_NONE) c.visible = false
        else {
          if (cc === CROP_WITHERED) setTexture(c, tables.withered)
          else setTexture(c, tables.crop[Math.floor((cc - 1) / CROP_STAGE_COUNT)][(cc - 1) % CROP_STAGE_COUNT])
          c.visible = true
        }
        const rc = codes.rarities[i]
        const texture = tables.marker[rc - 1]
        let marker = markerSprites.get(i)
        if (texture === undefined) {
          if (marker) marker.visible = false
        } else {
          marker ??= makeSprite(crops, texture)
          markerSprites.set(i, marker)
          setTexture(marker, texture)
          marker.position.set(tileCentreX(i % MAP_W), tileCentreY(Math.floor(i / MAP_W)))
          marker.visible = true
        }
      }
    },
  }
}
