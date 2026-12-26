// Layers 3 and 4 (ui.md rule 5.4): paver, plot, compost, crop, rarity, object, chest, fence and gate sprites, made only for
// tiles that show something and only in chunks near the camera (clearing.md rules 2.3 and 14.4: one tile high, so no depth sort).
import { Container } from 'pixi.js'
import type { Sprite, Texture } from 'pixi.js'
import { chestAt, DECOR_ON, decorAt, machineAt, MAP_W, objectAt } from '../engine/index.ts'
import type { FarmState } from '../engine/index.ts'
import type { Camera } from './camera-type.ts'
import { CHUNK_COUNT, CHUNK_KEEP_TILES, chunkBounds, chunkInView, chunkOf } from './chunks.ts'
import {
  CROP_NONE,
  CROP_WITHERED,
  PLOT_NONE,
  PLOT_WET,
  createFieldCodes,
  createThingCodes,
  encodeField,
  encodeThings,
  machineLook,
} from './encode.ts'
import { EFFECT_MS, shakeOffset, twinkleAlpha } from './effects.ts'
import type { Effects } from './effects.ts'
import { makeSprite, setTexture, tileCentreX, tileCentreY, tileFootX, tileFootY } from './pool.ts'
import { CROP_STAGE_COUNT, OBJECT_VARIANTS, TILE_PX } from './sprites.ts'
import { fenceArms, gateAxis, playerTiles } from './stock.ts'
import type { Tables } from './textures.ts'

/** What may change the baked ground. */
export interface FieldChanges {
  /** Seed, settings and season: with another value every tile may look different. */
  readonly world: string
  /** Tiles whose object, chest, fixture or machine may have changed since the last call. */
  readonly tiles: readonly number[]
}

export interface FieldLayers {
  readonly plots: Container
  readonly crops: Container
  /** Draws the tiles whose plot, crop, rarity, compost, object, chest, fixture or machine picture changed (busy machines rest on their first frame when `reduced`), the gates that opened or closed, and the chunks that came near the camera or left it. */
  update(state: Readonly<FarmState>, camera: Camera, reduced?: boolean): FieldChanges
  /** Slow glimmer of the rarity markers (almanac.md rule 15.11); still when `reduced`. */
  twinkle(nowMs: number, reduced: boolean): void
  /** Moves the objects that were hit (clearing.md rule 10.3); they rest when `reduced`. */
  shake(fx: Effects, nowMs: number, reduced: boolean): void
  /** Whether the chunk's sprites exist now. */
  isLive(chunk: number): boolean
  /** Live chunks, and every field sprite made so far (the free list included). */
  counts(): { liveChunks: number; fieldSprites: number }
}

/** One container per chunk under `parent`; rows stay in order through zIndex = tile index. */
function chunkLayer(parent: Container): { groups: Container[]; sprites: Map<number, Sprite> } {
  const groups = Array.from({ length: CHUNK_COUNT }, () => {
    const g = new Container()
    g.sortableChildren = true
    g.visible = false
    return parent.addChild(g)
  })
  return { groups, sprites: new Map() }
}

export function createField(tables: Tables): FieldLayers {
  const plots = new Container()
  const crops = new Container()
  // Bottom to top: paving, soil, compost (stock.md rule 14.7: plot, compost, then crop).
  const paverLayer = chunkLayer(plots.addChild(new Container()))
  const plotLayer = chunkLayer(plots.addChild(new Container()))
  const compostLayer = chunkLayer(plots.addChild(new Container()))
  const cropLayer = chunkLayer(crops.addChild(new Container()))
  // Objects, chests, fence posts and gates never share a tile with a plot (rule 3.2a), so they are one layer.
  const thingLayer = chunkLayer(crops.addChild(new Container()))
  // A fence's arms n, e, s, w lie over its post (stock.md rule 14.5a).
  const armLayers = Array.from({ length: 4 }, () => chunkLayer(crops.addChild(new Container())))
  // Markers are their own layer above every crop sprite, so no crop is drawn over one.
  const markerLayer = chunkLayer(crops.addChild(new Container()))
  // The done tag of a machine, over the markers (pantry.md rule 12.5).
  const tagLayer = chunkLayer(crops.addChild(new Container()))
  const layers = [paverLayer, plotLayer, compostLayer, cropLayer, thingLayer, ...armLayers, markerLayer, tagLayer]
  const free: Sprite[] = []
  const live = new Uint8Array(CHUNK_COUNT)
  const codes = createFieldCodes()
  const things = createThingCodes()
  // What decides every generated object and the weed art; a change redraws the live chunks.
  let seen = ''
  let still = false
  let made = 0
  // Tiles a player claims or stands on: a gate there is drawn open.
  let trodden = new Set<number>()

  /** Shows `texture` for a tile in one layer, or gives the tile's sprite back when there is none. */
  function put(layer: ReturnType<typeof chunkLayer>, i: number, chunk: number, texture: Texture | undefined, x: number, y: number): void {
    let s = layer.sprites.get(i)
    if (texture === undefined) {
      if (!s) return
      s.removeFromParent()
      s.alpha = 1
      layer.sprites.delete(i)
      free.push(s)
      return
    }
    if (s) return setTexture(s, texture)
    s = free.pop()
    if (!s) {
      s = makeSprite(null, texture)
      made++
    }
    setTexture(s, texture)
    s.position.set(x, y)
    s.zIndex = i
    layer.groups[chunk].addChild(s)
    layer.sprites.set(i, s)
  }

  function cropTexture(code: number): Texture | undefined {
    if (code === CROP_NONE) return undefined
    if (code === CROP_WITHERED) return tables.withered
    return tables.crop[Math.floor((code - 1) / CROP_STAGE_COUNT)][(code - 1) % CROP_STAGE_COUNT]
  }

  function thingTexture(state: Readonly<FarmState>, i: number, tx: number, ty: number): Texture | undefined {
    if (chestAt(state, i)) return tables.chest
    const decor = decorAt(state, i)
    if (decor === 'railFence') return tables.railPost
    if (decor === 'fieldGate') return tables.gate[gateAxis(state, i)][trodden.has(i) ? 'open' : 'closed']
    const object = objectAt(state, i)
    return object ? tables.object[state.season][object.kind][(tx + ty) % OBJECT_VARIANTS] : undefined
  }

  function draw(state: Readonly<FarmState>, i: number): void {
    const tx = i % MAP_W
    const ty = Math.floor(i / MAP_W)
    const chunk = chunkOf(tx, ty)
    const on = live[chunk] === 1
    const pc = on ? codes.plots[i] : PLOT_NONE
    const decor = on ? decorAt(state, i) : null
    put(paverLayer, i, chunk, decor === 'paver' ? tables.paver : undefined, tileFootX(tx), tileFootY(ty))
    put(compostLayer, i, chunk, on ? tables.compost[codes.composts[i] - 1] : undefined, tileFootX(tx), tileFootY(ty))
    const arms = decor === 'railFence' ? fenceArms(state, i) : 0
    armLayers.forEach((layer, k) => put(layer, i, chunk, arms & (1 << k) ? tables.railArm[k] : undefined, tileFootX(tx), tileFootY(ty)))
    put(plotLayer, i, chunk, pc === PLOT_NONE ? undefined : pc === PLOT_WET ? tables.soilWet : tables.soilDry, tileFootX(tx), tileFootY(ty))
    put(cropLayer, i, chunk, on ? cropTexture(codes.crops[i]) : undefined, tileFootX(tx), tileFootY(ty))
    const machine = on ? machineAt(state, i) : null
    const look = machine ? machineLook(state, machine, still) : null
    let thing = on && !machine ? thingTexture(state, i, tx, ty) : undefined
    if (machine && look) thing = look.busy < 0 ? tables.machine[machine.kind].idle : tables.machine[machine.kind].busy[look.busy]
    put(thingLayer, i, chunk, thing, tileFootX(tx), tileFootY(ty))
    // A done product wears its rarity where a crop would.
    put(markerLayer, i, chunk, on ? tables.marker[(look ? look.rarity : codes.rarities[i]) - 1] : undefined, tileCentreX(tx), tileCentreY(ty))
    // Upper right corner of the tile: the centre of the 8 x 8 tag.
    put(tagLayer, i, chunk, look?.done ? tables.machineDone : undefined, tileCentreX(tx) + TILE_PX / 4, tileCentreY(ty) - TILE_PX / 4)
  }

  return {
    plots,
    crops,
    twinkle(nowMs, reduced) {
      for (const [tile, marker] of markerLayer.sprites) marker.alpha = twinkleAlpha(tile, nowMs, reduced)
    },
    shake(fx, nowMs, reduced) {
      for (const [tile, startMs] of fx.shakes) {
        const age = nowMs - startMs
        const over = age >= EFFECT_MS
        const s = thingLayer.sprites.get(tile)
        if (s) s.x = tileFootX(tile % MAP_W) + (over || reduced ? 0 : shakeOffset(age))
        if (over) fx.shakes.delete(tile)
      }
    },
    isLive: (chunk) => live[chunk] === 1,
    counts: () => ({ liveChunks: live.reduce((a, b) => a + b, 0), fieldSprites: made }),
    update(state, camera, reduced = false) {
      still = reduced
      const n = encodeField(state, codes)
      const dirty = encodeThings(state, things, reduced)
      const world = `${state.seed},${state.settings.overgrowth},${state.clearHome},${state.season}`
      const redraw = world !== seen
      seen = world
      if (DECOR_ON) {
        const now = playerTiles(state)
        for (const i of [...now, ...trodden]) if (now.has(i) !== trodden.has(i) && decorAt(state, i) === 'fieldGate') dirty.push(i)
        trodden = now
      }
      for (let c = 0; c < CHUNK_COUNT; c++) {
        const visible = chunkInView(c, camera)
        for (const layer of layers) layer.groups[c].visible = visible
        const next = chunkInView(c, camera, live[c] === 1 ? CHUNK_KEEP_TILES : 0) ? 1 : 0
        if (next === live[c] && !(redraw && next === 1)) continue
        live[c] = next
        const { x0, y0, x1, y1 } = chunkBounds(c)
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) draw(state, y * MAP_W + x)
      }
      for (let k = 0; k < n; k++) draw(state, codes.changed[k])
      for (const i of dirty) draw(state, i)
      return { world, tiles: dirty }
    },
  }
}
