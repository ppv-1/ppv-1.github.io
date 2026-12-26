// Farms with machines, and a farmer at a pond, for the unit tests of the interface. Tests only.
import { HOME_W, isWalkable, MAP_H, tileAt } from '../../engine/index.ts'
import type { FarmState, ItemId, MachineId, MachineLoad, TileXY } from '../../engine/index.ts'
import { addPlayer, makeState, setSlot } from '../../engine/test-helpers.ts'
import { BELOW, keyOf, ME, stockFarm } from './test-stock.ts'

export { BELOW, HERE, keyOf, ME } from './test-stock.ts'

/** The farmer of `stockFarm` with a machine on the faced tile. `load` is done at 06:00 plus `readyAt` minutes of the first day. */
export function machineFarm(kind: MachineId, load: MachineLoad | null = null, item: ItemId = 'wateringCan', count = 1): FarmState {
  const state = stockFarm(item, count)
  state.machines[keyOf(BELOW)] = { kind, load }
  return state
}

/** A walkable tile of the home field with water under it. */
function shore(): TileXY {
  for (let y = 0; y < MAP_H - 1; y++) {
    for (let x = 0; x < HOME_W; x++) {
      const terrain = tileAt(x, y)
      if (terrain !== null && isWalkable(terrain) && tileAt(x, y + 1) === 'water') return { x, y }
    }
  }
  throw new Error('no shore')
}
export const SHORE: TileXY = shore()
export const WATER: TileXY = { x: SHORE.x, y: SHORE.y + 1 }

/** The farmer stands at the home pond, looks at the water and holds the rod. */
export function pondFarm(item: ItemId = 'withyRod'): FarmState {
  const state = makeState({ settings: { overgrowth: 'off' } })
  addPlayer(state, ME, { tile: SHORE, facing: 'down' })
  setSlot(state, ME, 0, { item, count: 1 })
  return state
}
