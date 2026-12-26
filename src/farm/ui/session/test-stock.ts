// Farms with pens and trees for the unit tests of the interface. Tests only.
import { MAP_W } from '../../engine/index.ts'
import type { Animal, FarmState, ItemId, Pen, SpeciesId, TileXY } from '../../engine/index.ts'
import { addPlayer, makeState, setSlot } from '../../engine/test-helpers.ts'

export const ME = 'p'
/** The farmer stands here and looks down. */
export const HERE: TileXY = { x: 10, y: 9 }
/** The faced tile: the middle of a pen's upper side. */
export const BELOW: TileXY = { x: 10, y: 10 }
export const PEN_KEY = '969' // (9,10)

export const keyOf = ({ x, y }: TileXY): string => String(y * MAP_W + x)

export function stockFarm(item: ItemId = 'wateringCan', count = 1): FarmState {
  const state = makeState({ settings: { overgrowth: 'off' } })
  addPlayer(state, ME, { tile: HERE, facing: 'down' })
  setSlot(state, ME, 0, { item, count })
  return state
}

export const animal = (over: Partial<Animal> = {}): Animal => ({ happiness: 50, tended: false, product: null, ...over })

/** A pen on (9,10), so BELOW is one of its tiles. */
export function penFarm(species: SpeciesId | null, animals: Animal[], trough = 0, item: ItemId = 'wateringCan', count = 1): FarmState & { pen: Pen } {
  const pen: Pen = { species, animals, trough }
  const state = stockFarm(item, count)
  state.pens[PEN_KEY] = pen
  return Object.assign(state, { pen })
}
