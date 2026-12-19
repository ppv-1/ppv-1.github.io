import { describe, expect, it } from 'vitest'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { PICK_START, inventorySlots, pickReduce, stepFocus } from './inventory-pick.ts'

describe('pickReduce (FU-AC-33)', () => {
  it('pick then another slot emits one moveItem and clears the pick', () => {
    const first = pickReduce(PICK_START, { type: 'pick', slot: 2 })
    expect(first).toEqual({ state: { picked: 2 }, move: null })
    const second = pickReduce(first.state, { type: 'pick', slot: 9 })
    expect(second).toEqual({ state: { picked: null }, move: { from: 2, to: 9 } })
  })

  it('the same slot or cancel emits nothing', () => {
    const first = pickReduce(PICK_START, { type: 'pick', slot: 4 })
    expect(pickReduce(first.state, { type: 'pick', slot: 4 })).toEqual({ state: { picked: null }, move: null })
    expect(pickReduce(first.state, { type: 'cancel' })).toEqual({ state: { picked: null }, move: null })
    expect(pickReduce(PICK_START, { type: 'cancel' })).toEqual({ state: { picked: null }, move: null })
  })
})

describe('inventorySlots', () => {
  it('lists 24 slots with names, counts, hotbar, selected and picked flags', () => {
    const state = makeState()
    addPlayer(state, 'p1', { selectedSlot: 1 })
    const views = inventorySlots(state, 'p1', { picked: 2 })
    expect(views).toHaveLength(24)
    expect(views[1]).toMatchObject({ item: 'wateringCan', name: 'Watering can', countText: '', hotbar: true, selected: true, picked: false })
    expect(views[2]).toMatchObject({ item: 'dewbulbSeed', count: 9, countText: '9', picked: true, selected: false })
    expect(views[8]).toEqual({ slot: 8, item: null, name: '', count: 0, countText: '', hotbar: false, selected: false, picked: false })
    expect(inventorySlots(makeState(), 'p1', PICK_START).every((v) => v.item === null)).toBe(true)
  })
})

describe('stepFocus', () => {
  it('moves across the 8 x 3 grid and stops at the edges', () => {
    expect(stepFocus(0, 'left')).toBe(0)
    expect(stepFocus(0, 'right')).toBe(1)
    expect(stepFocus(7, 'right')).toBe(7)
    expect(stepFocus(8, 'left')).toBe(8)
    expect(stepFocus(3, 'up')).toBe(3)
    expect(stepFocus(3, 'down')).toBe(11)
    expect(stepFocus(19, 'down')).toBe(19)
    expect(stepFocus(23, 'right')).toBe(23)
    expect(stepFocus(23, 'up')).toBe(15)
  })
})
