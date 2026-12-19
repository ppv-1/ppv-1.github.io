// What the pack crops do to the tiles around them (specs/farm/almanac.md rule 17.6). The zestroot is in actions.ts.
// Depends on: constants, clock (nextDate), common, crops, map (tilesAround), rarity.
import { nextDate } from './clock.ts'
import { SHOP_CROP_IDS, sortedPlotIndices } from './common.ts'
import { CHARM_LUCK } from './constants.ts'
import { cropDef, growCrop, growsIn, isGrowing, isRipe } from './crops.ts'
import { tilesAround } from './map.ts'
import { rarityOf, settingsLuck, withRarity } from './rarity.ts'
import type { CropEffect, CropState, FarmState, Season } from './types.ts'

function cropOn(state: FarmState, tile: number): CropState | null {
  return state.plots[String(tile)]?.crop ?? null
}

/**
 * Rules 17.6a, 17.6d and 17.11: the tiles the crop on `tile` helps now: a growing mistcup its own and the 8 around it, a
 * growing and watered charmwort the 8 around it (none with `rarity` off, where it has no effect); else []. Reads only.
 */
export function auraTiles(state: FarmState, tile: number): number[] {
  const crop = cropOn(state, tile)
  if (crop === null || !isGrowing(crop)) return []
  const { effect } = cropDef(crop.kind)
  if (effect === 'waters') return [tile, ...tilesAround(tile)]
  if (effect === 'luck' && state.plots[String(tile)]?.watered === true && settingsLuck(state.settings) > 0) return tilesAround(tile)
  return []
}

/** Every tile that some crop with this effect helps now. Reads only. */
export function helpedTiles(state: FarmState, effect: CropEffect): Set<number> {
  return new Set(
    sortedPlotIndices(state).flatMap((tile) => {
      const crop = cropOn(state, tile)
      return crop !== null && cropDef(crop.kind).effect === effect ? auraTiles(state, tile) : []
    }),
  )
}

/**
 * Rule 17.6e: the ripe echopod on `tile` becomes a ripe crop of the dearest live shop crop around it that grows in `season`
 * (a tie: the lowest tile), at least `rare` unless the farm has no rarity. Without such a neighbour nothing changes.
 */
function copyNeighbour(state: FarmState, tile: number, season: Season): void {
  const plot = state.plots[String(tile)]
  if (plot === undefined || plot.crop === null) return
  let best: CropState | null = null
  for (const t of tilesAround(tile)) {
    const crop = cropOn(state, t)
    if (crop === null || crop.withered || !growsIn(crop.kind, season)) continue
    if (!(SHOP_CROP_IDS as readonly string[]).includes(crop.kind)) continue
    if (best === null || cropDef(crop.kind).sellPrice > cropDef(best.kind).sellPrice) best = crop
  }
  if (best === null) return
  const own = rarityOf(plot.crop)
  const rarity = own === 'common' && settingsLuck(state.settings) > 0 ? 'rare' : own
  plot.crop = withRarity({ kind: best.kind, days: cropDef(best.kind).growthDays, withered: false }, rarity)
}

/**
 * Grows the live crops on `tiles` (ascending) by `days`, with CHARM_LUCK on the `charmed` ones; then each echopod that
 * became ripe copies, judged by the season of the next morning. Call it before the date advances. MUTATES `state`.
 */
export function growTiles(state: FarmState, tiles: readonly number[], days: number, charmed?: ReadonlySet<number>): void {
  const echopods: number[] = []
  for (const tile of tiles) {
    const crop = cropOn(state, tile)
    if (crop === null || !isGrowing(crop)) continue
    growCrop(state, tile, crop, days, charmed?.has(tile) === true ? CHARM_LUCK : 1)
    if (isRipe(crop) && cropDef(crop.kind).effect === 'copies') echopods.push(tile)
  }
  const { season } = nextDate(state, state.settings)
  for (const tile of echopods) copyNeighbour(state, tile, season)
}
