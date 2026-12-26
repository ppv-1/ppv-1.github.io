// Pens, trees and what the hoe asks (stock.md rules 1.6, 15.2, 15.3, 15.5 and 15.13), with the stock switches on.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as chest from '../engine/chest.ts'
import { setCrop, setEnergy, setSlot } from '../engine/test-helpers.ts'
import { resolveCommand } from './input/dispatch.ts'
import { mouseClick } from './input/mouse.ts'
import { refusalText, rejectText, REJECT_MESSAGES } from './messages.ts'
import { liftPrompt } from './panels/lift-prompt.ts'
import { contextAction, interactResult, reachTiles, refusedTiles, useReason } from './target.ts'
import { animal, BELOW, HERE, keyOf, ME, penFarm, stockFarm } from './session/test-stock.ts'

vi.mock('../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
}))
afterEach(() => vi.restoreAllMocks())

describe('interact on pens and trees (SK-AC-31)', () => {
  it('collects, then tends, then does nothing', () => {
    const state = penFarm('quibbin', [animal({ product: 'rare' }), animal()])
    expect(interactResult(state, ME, BELOW)).toEqual({ kind: 'send', action: { type: 'harvest', tx: 10, ty: 10 } })
    state.pen.animals[0] = animal()
    expect(interactResult(state, ME, BELOW)).toEqual({ kind: 'send', action: { type: 'tend', tx: 10, ty: 10 } })
    state.pen.animals = [animal({ tended: true }), animal({ tended: true })]
    expect(interactResult(state, ME, BELOW)).toEqual({ kind: 'none' })
    expect(contextAction(penFarm(null, []), ME, BELOW)).toBe('none')
  })

  it('collects from a ripe tree only', () => {
    const state = stockFarm()
    state.trees[keyOf(BELOW)] = { kind: 'veilpear', days: 9 }
    expect(contextAction(state, ME, BELOW)).toBe('none')
    state.trees[keyOf(BELOW)] = { kind: 'veilpear', days: 10 }
    expect(contextAction(state, ME, BELOW)).toBe('collect')
  })
})

describe('highlights for a pen in hand (rule 15.2)', () => {
  it('marks all 9 tiles, as reach or as refused', () => {
    const state = stockFarm('pen')
    expect(reachTiles(state, ME, BELOW)).toHaveLength(9)
    expect(reachTiles(state, ME, BELOW)).toContainEqual({ x: 11, y: 12 })
    expect(refusedTiles(state, ME, BELOW)).toEqual([])
    setCrop(state, 11, 12, { kind: 'dewbulb', days: 1 })
    expect(reachTiles(state, ME, BELOW)).toEqual([])
    expect(refusedTiles(state, ME, BELOW)).toHaveLength(9)
    expect(refusedTiles(stockFarm('hoe'), ME, BELOW)).toEqual([])
    expect(refusedTiles(state, ME, null)).toEqual([])
  })

  it('asks cutsOff once while nothing changes, and again after a change', () => {
    const walk = vi.spyOn(chest, 'cutsOff')
    const state = stockFarm('railFence', 9)
    for (let i = 0; i < 5; i++) {
      expect(useReason(state, ME, BELOW)).toBeNull()
      expect(reachTiles(state, ME, BELOW)).toEqual([BELOW])
    }
    expect(walk).toHaveBeenCalledTimes(1)
    state.decor[keyOf({ x: 20, y: 12 })] = 'railFence'
    useReason(state, ME, BELOW)
    expect(walk).toHaveBeenCalledTimes(2)
  })
})

describe('the hoe on a fixture (rule 15.5)', () => {
  const lifts = (state: ReturnType<typeof stockFarm>) => {
    const byKey = resolveCommand(state, ME, { kind: 'use' }, null)
    expect(mouseClick(state, ME, BELOW, 0)).toEqual(byKey)
    return byKey
  }
  const sends = { kind: 'send', action: { type: 'useItem', tx: 10, ty: 10 } }
  const asks = { kind: 'open', overlay: 'lift', tile: BELOW }

  it('asks in exactly three cases', () => {
    expect(lifts(penFarm('quibbin', [animal()], 0, 'hoe'))).toEqual(asks)
    expect(lifts(penFarm(null, [], 4, 'hoe'))).toEqual(asks)
    const tree = stockFarm('hoe')
    tree.trees[keyOf(BELOW)] = { kind: 'veilpear', days: 1 }
    expect(lifts(tree)).toEqual(asks)

    expect(lifts(penFarm(null, [], 0, 'hoe'))).toEqual(sends)
    tree.trees[keyOf(BELOW)] = { kind: 'veilpear', days: 0 }
    expect(lifts(tree)).toEqual(sends)
    const fence = stockFarm('hoe')
    fence.decor[keyOf(BELOW)] = 'railFence'
    expect(lifts(fence)).toEqual(sends)
    expect(lifts(stockFarm('hoe'))).toEqual(sends)
    expect(lifts(penFarm('quibbin', [animal()], 0, 'feedMix'))).toEqual(sends)
  })

  it('does not ask when the engine would refuse', () => {
    expect(lifts(penFarm('quibbin', [animal({ product: 'common' })], 0, 'hoe'))).toEqual(sends)
    expect(lifts(penFarm('quibbin', [animal({ tended: true })], 0, 'hoe'))).toEqual(sends)
    const tired = penFarm('quibbin', [animal()], 0, 'hoe')
    setEnergy(tired, ME, 0)
    expect(lifts(tired)).toEqual(sends)
  })

  it('names what is lost', () => {
    expect(liftPrompt(penFarm('quibbin', [animal()], 0, 'hoe'), ME, BELOW)).toEqual({ title: 'Crate the Quibbin?', text: 'Happiness is lost.', button: 'Crate the Quibbin' })
    expect(liftPrompt(penFarm(null, [], 4, 'hoe'), ME, BELOW)).toEqual({ title: 'Lift pen?', text: 'Feed in the trough is lost.', button: 'Lift pen' })
    const tree = stockFarm('hoe')
    tree.trees[keyOf(BELOW)] = { kind: 'veilpear', days: 9 }
    expect(liftPrompt(tree, ME, BELOW)).toEqual({ title: 'Dig up Veilpear?', text: 'It starts again as a sapling.', button: 'Dig up Veilpear' })
    expect(liftPrompt(tree, ME, null)).toBeNull()
  })
})

describe('messages (rule 15.13)', () => {
  it('speak of the pen or tree on the target', () => {
    const pen = penFarm('quibbin', [animal({ product: 'rare' })], 0, 'dewbulb')
    expect(refusalText({ intent: 'useItem', reason: 'wrongItem' }, pen, ME, BELOW)).toBe('That does not belong in this pen.')
    expect(refusalText({ intent: 'deliver', reason: 'wrongItem' }, pen, ME, HERE)).toBe(REJECT_MESSAGES.wrongItem)
    setSlot(pen, ME, 0, { item: 'hoe', count: 1 })
    expect(refusalText({ intent: 'useItem', reason: 'occupied' }, pen, ME, BELOW)).toBe('Collect what is waiting first.')
    expect(refusalText({ intent: 'useItem', reason: 'occupied' }, pen, ME, null)).toBe(REJECT_MESSAGES.occupied)
    // Also with a product: collecting it would not free a tended animal today.
    for (const product of [null, 'rare'] as const) {
      const text = refusalText({ intent: 'useItem', reason: 'occupied' }, penFarm('quibbin', [animal({ tended: true, product })], 0, 'hoe'), ME, BELOW)
      expect(text).toBe('Tended today. It can be crated tomorrow.')
      expect(text.length).toBeLessThanOrEqual(60)
    }
    const tree = stockFarm('hoe')
    tree.trees[keyOf(BELOW)] = { kind: 'veilpear', days: 10 }
    expect(refusalText({ intent: 'useItem', reason: 'occupied' }, tree, ME, BELOW)).toBe('Pick the fruit first.')
  })

  it('name the item that cannot stand there, and the gate', () => {
    expect(rejectText('cannotPlace', 'pen')).toBe('A pen needs 3 by 3 tiles of free soil.')
    expect(rejectText('cannotPlace', 'fennockCrate')).toBe('An animal needs a pen to move into.')
    expect(rejectText('cannotPlace', 'veilpearSapling')).toBe('A sapling needs free soil.')
    expect(rejectText('cannotPlace', 'paver')).toBe('A paving slab needs free soil.')
    expect(rejectText('notUsable', 'feedMix')).toBe('Feed goes into the trough of a pen.')
    expect(REJECT_MESSAGES.cutsOff).toBe('That would close off part of the farm. Leave a gap or gate.')
  })
})
