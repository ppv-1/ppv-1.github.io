// Plot and crop diffing (ui.md rule 5.7). Pure: reads the state, writes only the caller's arrays.
import { MAP_H, MAP_W, cropStage } from '../engine/index.ts'
import type { FarmState } from '../engine/index.ts'
import { CROP_LIST, CROP_STAGE_COUNT } from './sprites.ts'

export const FIELD_TILES = MAP_W * MAP_H
export const PLOT_NONE = 0
export const PLOT_DRY = 1
export const PLOT_WET = 2
export const CROP_NONE = 0
export const CROP_WITHERED = 1 + CROP_LIST.length * CROP_STAGE_COUNT
/** Never a real code: marks a cache slot that has to be redrawn. */
export const CODE_UNKNOWN = 255

const KEYS: readonly string[] = Array.from({ length: FIELD_TILES }, (_, i) => String(i))
const CROP_INDEX: Readonly<Record<string, number>> = Object.fromEntries(CROP_LIST.map((c, i) => [c, i]))

export function createFieldCodes(): { plots: Uint8Array; crops: Uint8Array; changed: Uint16Array } {
  return {
    plots: new Uint8Array(FIELD_TILES).fill(CODE_UNKNOWN),
    crops: new Uint8Array(FIELD_TILES).fill(CODE_UNKNOWN),
    changed: new Uint16Array(FIELD_TILES),
  }
}

/** Forget the cache so the next encode reports every tile. */
export function forgetField(codes: { plots: Uint8Array; crops: Uint8Array }): void {
  codes.plots.fill(CODE_UNKNOWN)
  codes.crops.fill(CODE_UNKNOWN)
}

/**
 * Updates the code arrays from the state and writes the indices of tiles whose plot or crop code changed to
 * `changed`. Returns how many. The first call after creation or `forgetField` reports every tile.
 */
export function encodeField(
  state: Readonly<FarmState>,
  plots: Uint8Array,
  crops: Uint8Array,
  changed: Uint16Array,
): number {
  let n = 0
  for (let i = 0; i < FIELD_TILES; i++) {
    const plot = state.plots[KEYS[i]]
    let pc = PLOT_NONE
    let cc = CROP_NONE
    if (plot) {
      pc = plot.watered ? PLOT_WET : PLOT_DRY
      const crop = plot.crop
      if (crop) {
        const k = CROP_INDEX[crop.kind]
        if (k !== undefined) cc = crop.withered ? CROP_WITHERED : 1 + k * CROP_STAGE_COUNT + cropStage(crop)
      }
    }
    if (plots[i] !== pc || crops[i] !== cc) {
      plots[i] = pc
      crops[i] = cc
      changed[n++] = i
    }
  }
  return n
}
