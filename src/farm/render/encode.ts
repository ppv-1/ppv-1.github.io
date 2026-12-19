// Plot and crop diffing (ui.md rule 5.7). Pure: reads the state, writes only the caller's arrays.
import { MAP_H, MAP_W, RARITIES, cropStage, rarityOf } from '../engine/index.ts'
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

export function createFieldCodes(): { plots: Uint8Array; crops: Uint8Array; rarities: Uint8Array; changed: Uint16Array } {
  return {
    plots: new Uint8Array(FIELD_TILES).fill(CODE_UNKNOWN),
    crops: new Uint8Array(FIELD_TILES).fill(CODE_UNKNOWN),
    /** Index in RARITIES of the crop standing on the tile; 0 (common) for none. */
    rarities: new Uint8Array(FIELD_TILES).fill(CODE_UNKNOWN),
    changed: new Uint16Array(FIELD_TILES),
  }
}

/**
 * Updates the code arrays from the state and writes the indices of tiles whose plot, crop or rarity code changed to
 * `changed`. Returns how many. The first call after creation reports every tile.
 */
export function encodeField(
  state: Readonly<FarmState>,
  plots: Uint8Array,
  crops: Uint8Array,
  rarities: Uint8Array,
  changed: Uint16Array,
): number {
  let n = 0
  for (let i = 0; i < FIELD_TILES; i++) {
    const plot = state.plots[KEYS[i]]
    let pc = PLOT_NONE
    let cc = CROP_NONE
    let rc = 0
    if (plot) {
      pc = plot.watered ? PLOT_WET : PLOT_DRY
      const crop = plot.crop
      if (crop) {
        const k = CROP_INDEX[crop.kind]
        if (k !== undefined) {
          cc = crop.withered ? CROP_WITHERED : 1 + k * CROP_STAGE_COUNT + cropStage(crop)
          if (!crop.withered) rc = RARITIES.indexOf(rarityOf(crop))
        }
      }
    }
    if (plots[i] !== pc || crops[i] !== cc || rarities[i] !== rc) {
      plots[i] = pc
      crops[i] = cc
      rarities[i] = rc
      changed[n++] = i
    }
  }
  return n
}
