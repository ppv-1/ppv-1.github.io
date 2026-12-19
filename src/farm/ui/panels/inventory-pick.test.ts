import { describe, expect, it } from 'vitest'
import { addPlayer, makeState, setSlot } from '../../engine/test-helpers.ts'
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
  it('lists 24 slots with names, counts and the selected flag', () => {
    const state = makeState()
    addPlayer(state, 'p1', { selectedSlot: 1 })
    const views = inventorySlots(state, 'p1')
    expect(views).toHaveLength(24)
    expect(views[1]).toMatchObject({ item: 'wateringCan', name: 'Watering can', countText: '', selected: true })
    expect(views[2]).toMatchObject({ item: 'dewbulbSeed', count: 9, countText: '9', selected: false })
    expect(views[8]).toEqual({ slot: 8, item: null, rarity: 'common', frame: '', name: '', count: 0, countText: '', selected: false, facts: null })
    setSlot(state, 'p1', 3, { item: 'dewbulb', count: 2, rarity: 'epic' })
    const rare = inventorySlots(state, 'p1')[3]
    expect(rare).toMatchObject({ rarity: 'epic', name: 'Epic Dewbulb' })
    expect(rare?.facts).toContain('Sells for 100 gold.')
    expect(views[2]?.facts).toBe('Ripe in 3 days. Spring. Sells for 50 gold.')
    expect(views[0]?.facts).toBeNull()
    state.upgrades.wateringCan = 3
    expect(inventorySlots(state, 'p1')[1]?.frame).toBe('item.wateringCan.3')
    expect(inventorySlots(makeState(), 'p1').every((v) => v.item === null)).toBe(true)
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
