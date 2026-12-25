// Plot and crop diffing (ui.md rule 5.7). Pure: reads the state, writes only the caller's arrays.
import { MAP_H, MAP_W, RARITIES, cropStage, rarityOf } from '../engine/index.ts'
import type { FarmState, ObjectKind } from '../engine/index.ts'
import { CROP_LIST, CROP_STAGE_COUNT } from './sprites.ts'

export const FIELD_TILES = MAP_W * MAP_H
export const PLOT_NONE = 0
export const PLOT_DRY = 1
export const PLOT_WET = 2
export const CROP_NONE = 0
export const CROP_WITHERED = 1 + CROP_LIST.length * CROP_STAGE_COUNT
const KEYS: readonly string[] = Array.from({ length: FIELD_TILES }, (_, i) => String(i))
const CROP_INDEX: Readonly<Record<string, number>> = Object.fromEntries(CROP_LIST.map((c, i) => [c, i]))

export interface FieldCodes {
  plots: Uint8Array
  crops: Uint8Array
  /** Index in RARITIES of the crop standing on the tile; 0 (common) for none. */
  rarities: Uint8Array
  changed: Uint16Array
  /** Tiles that held a plot at the last call. */
  used: Set<number>
  /** False until the first call, which reports every tile. */
  primed: boolean
}

export function createFieldCodes(): FieldCodes {
  return {
    plots: new Uint8Array(FIELD_TILES),
    crops: new Uint8Array(FIELD_TILES),
    rarities: new Uint8Array(FIELD_TILES),
    changed: new Uint16Array(FIELD_TILES),
    used: new Set(),
    primed: false,
  }
}

/**
 * Updates the codes from the state and writes the indices of tiles whose plot, crop or rarity code changed to
 * `codes.changed`, ascending. Returns how many. The first call after creation reports every tile. Later calls visit
 * only the plots and the tiles that held one before, never the whole map.
 */
export function encodeField(state: Readonly<FarmState>, codes: FieldCodes): number {
  const { plots, crops, rarities, changed, used } = codes
  let n = 0
  const write = (i: number, pc: number, cc: number, rc: number): void => {
    if (plots[i] === pc && crops[i] === cc && rarities[i] === rc) return
    plots[i] = pc
    crops[i] = cc
    rarities[i] = rc
    changed[n++] = i
  }
  for (const i of used) {
    if (state.plots[KEYS[i]]) continue
    used.delete(i)
    write(i, PLOT_NONE, CROP_NONE, 0)
  }
  for (const key in state.plots) {
    const i = Number(key)
    const plot = state.plots[key]
    if (KEYS[i] !== key || !plot) continue
    let cc = CROP_NONE
    let rc = 0
    const crop = plot.crop
    if (crop) {
      const k = CROP_INDEX[crop.kind]
      if (k !== undefined) {
        cc = crop.withered ? CROP_WITHERED : 1 + k * CROP_STAGE_COUNT + cropStage(crop)
        if (!crop.withered) rc = RARITIES.indexOf(rarityOf(crop))
      }
    }
    used.add(i)
    write(i, plot.watered ? PLOT_WET : PLOT_DRY, cc, rc)
  }
  if (!codes.primed) {
    codes.primed = true
    for (let i = 0; i < FIELD_TILES; i++) changed[i] = i
    return FIELD_TILES
  }
  changed.subarray(0, n).sort()
  return n
}

export interface ThingCodes {
  /** Object marks seen at the last call: null is a cleared tile. */
  marks: Map<string, ObjectKind | null>
  chests: Set<string>
}

export function createThingCodes(): ThingCodes {
  return { marks: new Map(), chests: new Set() }
}

/**
 * The tiles whose object mark or chest differs from the last call (clearing.md rule 2.4): walks only `state.objects`,
 * `state.chests` and what they held before. A mark that vanished (a refused prediction) counts.
 */
export function encodeThings(state: Readonly<FarmState>, codes: ThingCodes): number[] {
  const { marks, chests } = codes
  const changed: number[] = []
  for (const key in state.objects) {
    const kind = state.objects[key]?.kind ?? null
    if (marks.get(key) === kind) continue
    marks.set(key, kind)
    changed.push(Number(key))
  }
  for (const key of marks.keys()) {
    if (Object.hasOwn(state.objects, key)) continue
    marks.delete(key)
    changed.push(Number(key))
  }
  for (const key in state.chests) {
    if (chests.has(key)) continue
    chests.add(key)
    changed.push(Number(key))
  }
  for (const key of chests) {
    if (Object.hasOwn(state.chests, key)) continue
    chests.delete(key)
    changed.push(Number(key))
  }
  return changed
}
