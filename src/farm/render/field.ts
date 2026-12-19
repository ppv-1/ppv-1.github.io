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
  forgetField,
} from './encode.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { CROP_STAGE_COUNT } from './sprites.ts'
import type { Tables } from './textures.ts'

export interface FieldLayers {
  readonly plots: Container
  readonly crops: Container
  /** Touches only tiles whose plot or crop changed since the last call. */
  update(state: Readonly<FarmState>): void
  forget(): void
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
  const codes = createFieldCodes()
  return {
    plots,
    crops,
    update(state) {
      const n = encodeField(state, codes.plots, codes.crops, codes.changed)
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
      }
    },
    forget() {
      forgetField(codes)
    },
  }
}
