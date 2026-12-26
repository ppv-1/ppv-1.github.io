// Objects, seed mounds and chests as targets (clearing.md rules 6.8d, 10.1 and 10.4), with the feature switches on.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addPlayer, emptySlots, makeState, setCrop, setSlot } from '../engine/test-helpers.ts'
import * as chest from '../engine/chest.ts'
import { MAP_W } from '../engine/index.ts'
import type { FarmState, FieldObject, ItemId, TileXY } from '../engine/index.ts'
import { mouseClick } from './input/mouse.ts'
import { contextAction, interactResult, objectTarget, reachTiles, useReason } from './target.ts'

vi.mock('../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
}))
afterEach(() => vi.restoreAllMocks())

const HERE: TileXY = { x: 10, y: 9 }
const BELOW: TileXY = { x: 10, y: 10 }
const key = (t: TileXY): string => String(t.y * MAP_W + t.x)

function farm(item: ItemId, tile: TileXY = HERE): FarmState {
  const state = makeState()
  addPlayer(state, 'p', { tile, facing: 'down' })
  setSlot(state, 'p', 0, { item, count: 1 })
  return state
}
function put(state: FarmState, tile: TileXY, object: FieldObject): void {
  state.objects[key(tile)] = object
}

describe('objectTarget (clearing.md rule 10.1)', () => {
  it('names what is missing for the item in hand', () => {
    const cases: [ItemId, FieldObject['kind'], ReturnType<typeof objectTarget>][] = [
      ['tanglehook', 'weed', { kind: 'weed', hp: 1, needs: null }],
      ['tanglehook', 'cache', { kind: 'cache', hp: 1, needs: null }],
      ['hoe', 'cache', { kind: 'cache', hp: 1, needs: { tool: 'tanglehook', level: null } }],
      ['tanglehook', 'rock', { kind: 'rock', hp: 1, needs: { tool: 'rubblemaul', level: null } }],
      ['tanglehook', 'stump', { kind: 'stump', hp: 1, needs: { tool: 'tanglehook', level: 2 } }],
      ['hoe', 'boulder', { kind: 'boulder', hp: 1, needs: { tool: 'rubblemaul', level: 2 } }],
    ]
    for (const [item, kind, want] of cases) {
      const state = farm(item)
      put(state, BELOW, { kind, hp: 1 })
      expect(objectTarget(state, 'p', BELOW)).toEqual(want)
    }
  })

  it('drops the level once the farm has it, and gives null for a bare tile or no target', () => {
    const state = farm('hoe')
    put(state, BELOW, { kind: 'stump', hp: 5 })
    state.upgrades.tanglehook = 2
    expect(objectTarget(state, 'p', BELOW)?.needs).toEqual({ tool: 'tanglehook', level: null })
    state.objects[key(BELOW)] = null
    expect(objectTarget(state, 'p', BELOW)).toBeNull()
    expect(objectTarget(state, 'p', null)).toBeNull()
  })
})

describe('chests as targets (clearing.md rule 10.4)', () => {
  const chestOn = (state: FarmState, ...tiles: TileXY[]) => tiles.forEach((t) => (state.chests[key(t)] = emptySlots()))

  it('the chest on the target opens, by key and by right click', () => {
    const state = farm('hoe')
    chestOn(state, { x: 9, y: 8 }, BELOW)
    const open = { kind: 'open', overlay: 'chest', tile: BELOW }
    expect(contextAction(state, 'p', BELOW)).toBe('chest')
    expect(interactResult(state, 'p', BELOW)).toEqual(open)
    expect(mouseClick(state, 'p', BELOW, 2)).toEqual(open)
  })

  it('else the one in reach with the lowest tile index opens; one out of reach does not', () => {
    const state = farm('hoe')
    chestOn(state, { x: 11, y: 10 }, { x: 11, y: 8 }, { x: 9, y: 9 }, { x: 1, y: 1 })
    expect(interactResult(state, 'p', BELOW)).toEqual({ kind: 'open', overlay: 'chest', tile: { x: 11, y: 8 } })
    state.chests = {}
    chestOn(state, { x: 12, y: 9 })
    expect(contextAction(state, 'p', BELOW)).toBe('none')
  })

  it('comes after a ripe crop on the target and after every station in reach', () => {
    const state = farm('hoe')
    chestOn(state, { x: 9, y: 9 })
    setCrop(state, BELOW.x, BELOW.y, { kind: 'dewbulb', days: 3 })
    expect(contextAction(state, 'p', BELOW)).toBe('harvest')
    const byBoard = farm('hoe', { x: 16, y: 5 })
    chestOn(byBoard, { x: 15, y: 6 })
    expect(contextAction(byBoard, 'p', { x: 16, y: 6 })).toBe('orders')
    expect(contextAction(byBoard, 'p', { x: 15, y: 6 })).toBe('chest')
  })
})

describe('a chest in hand never walks the map on every frame (clearing.md rule 6.8d)', () => {
  it('the highlight is the target without a check', () => {
    const check = vi.spyOn(chest, 'checkPlaceChest')
    expect(reachTiles(farm('chest'), 'p', BELOW)).toEqual([BELOW])
    expect(check).not.toHaveBeenCalled()
  })

  it('useReason asks again only when the target, the item or something placed changes', () => {
    const check = vi.spyOn(chest, 'checkPlaceChest').mockReturnValue('cutsOff')
    const state = farm('chest')
    for (let i = 0; i < 5; i++) {
      state.time += 10
      expect(useReason(state, 'p', BELOW)).toBe('cutsOff')
    }
    expect(check).toHaveBeenCalledTimes(1)
    useReason(state, 'p', { x: 11, y: 10 })
    expect(check).toHaveBeenCalledTimes(2)
    check.mockReturnValue(null)
    state.chests[key({ x: 30, y: 20 })] = emptySlots()
    expect(useReason(state, 'p', { x: 11, y: 10 })).toBeNull()
    setSlot(state, 'p', 0, { item: 'hoe', count: 1 })
    expect(useReason(state, 'p', { x: 11, y: 10 })).toBeNull()
    expect(check).toHaveBeenCalledTimes(3)
  })
})
