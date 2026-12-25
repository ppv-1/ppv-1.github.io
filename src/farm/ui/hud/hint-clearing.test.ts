import { describe, expect, it, vi } from 'vitest'
import type * as constants from '../../engine/constants.ts'
import { tileIndex } from '../../engine/index.ts'
import type { FieldObject, ItemId } from '../../engine/index.ts'
import { addPlayer, emptySlots, makeState, setEnergy, setSlot } from '../../engine/test-helpers.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { contextAction } from '../target.ts'
import { hintFor } from './hint.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
}))

const SOIL = { x: 4, y: 6 } // below spawn 0
const KEY = String(tileIndex(SOIL.x, SOIL.y))

function farm(item: ItemId, object: FieldObject | null = null) {
  const state = makeState()
  addPlayer(state, 'p1')
  setSlot(state, 'p1', 0, { item, count: 1 })
  state.objects[KEY] = object
  return state
}
const hint = (state: ReturnType<typeof farm>, target = SOIL) => hintFor(state, 'p1', target, contextAction(state, 'p1', target), REJECT_MESSAGES)

describe('hintFor with objects and chests (clearing.md rule 10.1)', () => {
  it('says what a hit does', () => {
    expect(hint(farm('tanglehook', { kind: 'weed', hp: 1 }))).toBe('Space: Clear weed')
    expect(hint(farm('rubblemaul', { kind: 'rock', hp: 2 }))).toBe('Space: Hit rock (2 left)')
    expect(hint(farm('tanglehook', { kind: 'cache', hp: 3 }))).toBe('Space: Hit seed mound (3 left)')
  })

  it('names the tool an object needs, and its level while the farm lacks it', () => {
    expect(hint(farm('hoe', { kind: 'rock', hp: 1 }))).toBe('Rock: needs the Rubblemaul')
    expect(hint(farm('tanglehook', { kind: 'stump', hp: 5 }))).toBe('Stump: needs the Tanglehook at level 2')
    expect(hint(farm('hoe', { kind: 'cache', hp: 3 }))).toBe('Seed mound: needs the Tanglehook')
    const strong = farm('hoe', { kind: 'stump', hp: 5 })
    strong.upgrades.tanglehook = 2
    expect(hint(strong)).toBe('Stump: needs the Tanglehook')
  })

  it('gives the refusal of the right tool', () => {
    const state = farm('rubblemaul', { kind: 'rock', hp: 2 })
    setEnergy(state, 'p1', 1)
    expect(hint(state)).toBe(REJECT_MESSAGES.noEnergy)
  })

  it('places, opens and lifts a chest', () => {
    const state = farm('chest')
    expect(hint(state)).toBe('Space: Place chest')
    state.chests[KEY] = emptySlots()
    expect(hint(state)).toBe('E: Open chest')
    setSlot(state, 'p1', 0, { item: 'hoe', count: 1 })
    expect(hint(state)).toBe('Space: Lift chest')
    state.chests[KEY] = [{ item: 'wood', count: 1 }, ...emptySlots().slice(1)]
    expect(hint(state)).toBe('E: Open chest')
  })

  it('a chest on a path asks for soil', () => {
    const state = farm('chest')
    expect(hintFor(state, 'p1', { x: 4, y: 5 }, 'none', REJECT_MESSAGES)).toBe('A chest needs free soil.')
  })
})
