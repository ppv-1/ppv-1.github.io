// The layers weather, highlight, effects and night (ui.md rule 5.4).
import { Container, Sprite, Texture } from 'pixi.js'
import { PEN_SIZE, SWATH_WIDTH, weatherToday } from '../engine/index.ts'
import type { FarmState, TileXY, Weather } from '../engine/index.ts'
import { MAX_EFFECTS, effectProgress } from './effects.ts'
import type { Effects } from './effects.ts'
import type { Camera } from './camera-type.ts'
import { NIGHT_COLOR, nightAlpha } from './night.ts'
import { makeSprite, setTexture, tileCentreX, tileCentreY, tileFootX, tileFootY } from './pool.ts'
import type { Tables } from './textures.ts'
import { DROP_STYLES, MAX_DROPS, dropCount, dropKind, placeDrop, skyTint } from './weather-fx.ts'
import type { DropPos } from './weather-fx.ts'

/** A harvest icon rises this many art px over its life. */
export const HARVEST_RISE_PX = 8

/** A mistcup helps its own tile and the 8 around it. */
const MAX_AURA = 9
/** The most tiles one action can mark: the widest swath, or a pen's footprint (stock.md rule 15.2). */
const MAX_MARKED = Math.max(...SWATH_WIDTH, PEN_SIZE * PEN_SIZE)

export interface Highlights {
  readonly container: Container
  /** `reach`: the tiles one action would change. `aura`: the tiles a pack crop helps, drawn under it. `hovered` draws the far marker when it is not one of them. */
  /** `refused` tiles get the far marker too: a pen that cannot stand here. */
  update(reach: readonly TileXY[], aura: readonly TileXY[], hovered: TileXY | null, refused?: readonly TileXY[]): void
}

function place(sprites: readonly Sprite[], tiles: readonly TileXY[]): void {
  sprites.forEach((s, i) => {
    const tile = tiles[i]
    s.visible = tile !== undefined
    if (tile) s.position.set(tileFootX(tile.x), tileFootY(tile.y))
  })
}

export function createHighlights(tables: Tables): Highlights {
  const container = new Container()
  const aura = Array.from({ length: MAX_AURA }, () => makeSprite(container, tables.aura))
  const reach = Array.from({ length: MAX_MARKED }, () => makeSprite(container, tables.reach))
  const out = Array.from({ length: MAX_MARKED }, () => makeSprite(container, tables.far))
  const far = makeSprite(container, tables.far)
  for (const s of [...aura, ...reach, ...out]) s.visible = false
  far.visible = false
  return {
    container,
    update(tiles, ring, hovered, refused = []) {
      place(out, refused)
      place(aura, ring)
      place(reach, tiles)
      const farShown = hovered !== null && !tiles.some((t) => t.x === hovered.x && t.y === hovered.y)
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
          s.position.set(tileCentreX(rec.tx) + rec.dx, tileCentreY(rec.ty) - rise)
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


export interface WeatherLayer {
  readonly container: Container
  update(state: Readonly<FarmState>, nowMs: number, reduced: boolean, camera: Camera): void
}

/** Layer 'weather': one sky-tint sprite and MAX_DROPS pooled drop sprites, all built once. */
export function createWeather(tables: Tables): WeatherLayer {
  const container = new Container()
  const tint = new Sprite(Texture.WHITE)
  tint.visible = false
  container.addChild(tint)
  const drops: Sprite[] = []
  for (let i = 0; i < MAX_DROPS; i++) {
    const s = makeSprite(container, tables.rain)
    s.visible = false
    drops.push(s)
  }
  const pos: DropPos = { x: 0, y: 0 }
  let shown = 0
  // weatherToday allocates a stream, so it runs only when the date or the farm changes (the state object may be new every frame).
  let cached: Weather = 'clear'
  let cachedSeed = -1
  let cachedMode = ''
  let cachedDay = -1
  let cachedYear = -1
  let cachedSeason = ''
  return {
    container,
    update(state, nowMs, reduced, camera) {
      if (cachedSeed !== state.seed || cachedMode !== state.settings.weather || cachedDay !== state.day || cachedYear !== state.year || cachedSeason !== state.season) {
        cached = weatherToday(state)
        cachedSeed = state.seed
        cachedMode = state.settings.weather
        cachedDay = state.day
        cachedYear = state.year
        cachedSeason = state.season
      }
      const ox = camera.offsetX / camera.zoom
      const oy = camera.offsetY / camera.zoom
      const viewW = camera.widthPx / camera.zoom
      const viewH = camera.heightPx / camera.zoom
      const sky = skyTint(cached, state.season)
      tint.visible = sky.alpha > 0
      if (tint.visible) {
        tint.tint = sky.color
        tint.alpha = sky.alpha
        tint.position.set(ox, oy)
        tint.width = viewW
        tint.height = viewH
      }
      const kind = dropKind(cached, state.season)
      const count = dropCount(kind, reduced)
      if (kind !== null && count > 0) {
        const style = DROP_STYLES[kind]
        const texture = kind === 'snow' ? tables.snow : tables.rain
        for (let i = 0; i < count; i++) {
          const s = drops[i]
          placeDrop(i, nowMs, viewW, viewH, kind, pos)
          s.position.set(ox + pos.x, oy + pos.y)
          s.rotation = style.angle
          setTexture(s, texture)
          s.visible = true
        }
      }
      for (let i = count; i < shown; i++) drops[i].visible = false
      shown = count
    },
  }
}
