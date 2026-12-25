import { describe, expect, it } from 'vitest'
import {
  INVENTORY_SLOTS,
  MAX_STACK,
  STARTER_SEED,
  STARTER_SEED_COUNT,
  TOOL_STACK,
} from './constants.ts'
import { zeroTally } from './common.ts'
import {
  addItems,
  canAdd,
  emptyInventory,
  maxStackOf,
  moveStack,
  removeFromSlot,
  selectedItem,
  sortSlots,
  starterRecord,
} from './inventory.ts'
import { addPlayer, emptySlots, makeState, slotsWith, starterSlots } from './test-helpers.ts'

describe('inventory (rule 12)', () => {
  it('maxStackOf is TOOL_STACK for tools and MAX_STACK otherwise', () => {
    expect(maxStackOf('hoe')).toBe(TOOL_STACK)
    expect(maxStackOf('wateringCan')).toBe(TOOL_STACK)
    expect(maxStackOf('dewbulbSeed')).toBe(MAX_STACK)
    expect(maxStackOf('sunpod')).toBe(MAX_STACK)
  })

  it('emptyInventory gives INVENTORY_SLOTS nulls, a new array each call', () => {
    const a = emptyInventory()
    expect(a).toEqual(emptySlots())
    expect(a.length).toBe(INVENTORY_SLOTS)
    expect(emptyInventory()).not.toBe(a)
  })

  it('rule 12.2 starterRecord is the starter kit', () => {
    const r = starterRecord('p1', 'Ann', 150)
    expect(r).toEqual({ id: 'p1', name: 'Ann', inventory: starterSlots(), selectedSlot: 0, energy: 150, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' })
    expect(r.inventory[2]).toEqual({ item: STARTER_SEED, count: STARTER_SEED_COUNT })
    expect(starterRecord('p2', 'B', 100).inventory).not.toBe(r.inventory)
  })

  it('G-AC-36 adding fills same-item stacks first, then empty slots in order', () => {
    const inv = slotsWith({ 0: { item: 'hoe', count: 1 }, 3: { item: 'dewbulb', count: 95 }, 5: { item: 'dewbulb', count: 98 } })
    expect(addItems(inv, 'dewbulb', 10)).toBe(true)
    expect(inv[3]).toEqual({ item: 'dewbulb', count: 99 })
    expect(inv[5]).toEqual({ item: 'dewbulb', count: 99 })
    expect(inv[1]).toEqual({ item: 'dewbulb', count: 5 })
    expect(inv[2]).toBeNull()
  })

  it('G-AC-36 adding splits at 99 across empty slots', () => {
    const inv = emptyInventory()
    expect(addItems(inv, 'sunpodSeed', 250)).toBe(true)
    expect(inv.slice(0, 4)).toEqual([
      { item: 'sunpodSeed', count: 99 },
      { item: 'sunpodSeed', count: 99 },
      { item: 'sunpodSeed', count: 52 },
      null,
    ])
  })

  it('G-AC-36 tools never stack', () => {
    const inv = slotsWith({ 0: { item: 'hoe', count: 1 } })
    expect(addItems(inv, 'hoe', 2)).toBe(true)
    expect(inv[0]).toEqual({ item: 'hoe', count: 1 })
    expect(inv[1]).toEqual({ item: 'hoe', count: 1 })
    expect(inv[2]).toEqual({ item: 'hoe', count: 1 })
  })

  it('G-AC-36 when not all fit nothing changes', () => {
    const inv = emptySlots()
    for (let i = 0; i < INVENTORY_SLOTS; i++) inv[i] = { item: 'snowknot', count: 99 }
    inv[7] = { item: 'dewbulb', count: 97 }
    const before = JSON.stringify(inv)
    expect(canAdd(inv, 'dewbulb', 2)).toBe(true)
    expect(canAdd(inv, 'dewbulb', 3)).toBe(false)
    expect(addItems(inv, 'dewbulb', 3)).toBe(false)
    expect(JSON.stringify(inv)).toBe(before)
    expect(canAdd(inv, 'hoe', 1)).toBe(false)
    expect(addItems(inv, 'dewbulb', 2)).toBe(true)
    expect(inv[7]).toEqual({ item: 'dewbulb', count: 99 })
  })

  it('canAdd counts free slots and room in same-item stacks', () => {
    const inv = starterSlots()
    expect(canAdd(inv, 'dewbulbSeed', 90 + 21 * 99)).toBe(true)
    expect(canAdd(inv, 'dewbulbSeed', 90 + 21 * 99 + 1)).toBe(false)
    expect(canAdd(inv, 'wateringCan', 21)).toBe(true)
    expect(canAdd(inv, 'wateringCan', 22)).toBe(false)
  })

  it('addItems never replaces the array', () => {
    const inv = emptyInventory()
    const ref = inv
    addItems(inv, 'dewbulb', 1)
    expect(inv).toBe(ref)
    expect(inv.length).toBe(INVENTORY_SLOTS)
  })

  it('removeFromSlot lowers the count and nulls the slot at 0', () => {
    const inv = slotsWith({ 2: { item: 'dewbulbSeed', count: 9 } })
    removeFromSlot(inv, 2, 4)
    expect(inv[2]).toEqual({ item: 'dewbulbSeed', count: 5 })
    removeFromSlot(inv, 2, 5)
    expect(inv[2]).toBeNull()
  })

  it('G-AC-37 moveStack to an empty slot moves the stack', () => {
    const inv = slotsWith({ 2: { item: 'dewbulbSeed', count: 9 } })
    moveStack(inv, 2, 10)
    expect(inv[2]).toBeNull()
    expect(inv[10]).toEqual({ item: 'dewbulbSeed', count: 9 })
  })

  it('G-AC-37 same item merges to 99 and leaves the rest', () => {
    const inv = slotsWith({ 1: { item: 'dewbulb', count: 60 }, 4: { item: 'dewbulb', count: 50 } })
    moveStack(inv, 1, 4)
    expect(inv[4]).toEqual({ item: 'dewbulb', count: 99 })
    expect(inv[1]).toEqual({ item: 'dewbulb', count: 11 })
    const all = slotsWith({ 1: { item: 'dewbulb', count: 30 }, 4: { item: 'dewbulb', count: 50 } })
    moveStack(all, 1, 4)
    expect(all[4]).toEqual({ item: 'dewbulb', count: 80 })
    expect(all[1]).toBeNull()
  })

  it('G-AC-37 a full target stack of the same item leaves both unchanged', () => {
    const inv = slotsWith({ 1: { item: 'dewbulb', count: 5 }, 4: { item: 'dewbulb', count: 99 } })
    moveStack(inv, 1, 4)
    expect(inv[4]).toEqual({ item: 'dewbulb', count: 99 })
    expect(inv[1]).toEqual({ item: 'dewbulb', count: 5 })
  })

  it('G-AC-37 different items swap; two hoes swap', () => {
    const inv = slotsWith({ 0: { item: 'hoe', count: 1 }, 2: { item: 'dewbulbSeed', count: 9 } })
    moveStack(inv, 0, 2)
    expect(inv[0]).toEqual({ item: 'dewbulbSeed', count: 9 })
    expect(inv[2]).toEqual({ item: 'hoe', count: 1 })
    const hoes = slotsWith({ 0: { item: 'hoe', count: 1 }, 5: { item: 'hoe', count: 1 } })
    const a = hoes[0]
    const b = hoes[5]
    moveStack(hoes, 0, 5)
    expect(hoes[0]).toBe(b)
    expect(hoes[5]).toBe(a)
    expect(hoes[0]).toEqual({ item: 'hoe', count: 1 })
    expect(hoes[5]).toEqual({ item: 'hoe', count: 1 })
  })

  it('selectedItem returns a copy of the selected hotbar stack, or null', () => {
    const s = makeState()
    const p = addPlayer(s, 'p1')
    expect(selectedItem(s, 'p1')).toEqual({ item: 'hoe', count: 1 })
    p.selectedSlot = 2
    const copy = selectedItem(s, 'p1')
    expect(copy).toEqual({ item: STARTER_SEED, count: STARTER_SEED_COUNT })
    expect(copy).not.toBe(p.inventory[2])
    if (copy !== null) copy.count = 1
    expect(p.inventory[2]?.count).toBe(STARTER_SEED_COUNT)
    p.selectedSlot = 5
    expect(selectedItem(s, 'p1')).toBeNull()
    expect(selectedItem(s, 'nobody')).toBeNull()
  })

  it('clearing.md rule 7.1 sortSlots merges, then orders by item and rarity, highest first; slots before `first` stay', () => {
    const inv = slotsWith({
      0: { item: 'wood', count: 5 },
      2: { item: 'wood', count: 70 },
      4: { item: 'dewbulb', count: 2 },
      5: { item: 'dewbulb', count: 1, rarity: 'mythic' },
      6: { item: 'wood', count: 70 },
      7: { item: 'hoe', count: 1 },
      9: { item: 'dewbulb', count: 4, rarity: 'rare' },
      23: { item: 'dewbulb', count: 97 },
    })
    sortSlots(inv, 2)
    expect(inv).toEqual(
      slotsWith({
        0: { item: 'wood', count: 5 },
        2: { item: 'hoe', count: 1 },
        3: { item: 'dewbulb', count: 1, rarity: 'mythic' },
        4: { item: 'dewbulb', count: 4, rarity: 'rare' },
        5: { item: 'dewbulb', count: 99 },
        6: { item: 'wood', count: 99 },
        7: { item: 'wood', count: 41 },
      }),
    )
  })
})
