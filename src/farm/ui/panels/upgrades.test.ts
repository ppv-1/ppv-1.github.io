import { describe, expect, it } from 'vitest'
import { COUNTER_TILE } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState } from '../../engine/test-helpers.ts'
import { SPRITE_IDS } from '../../assets/ids.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { effectText, itemFrame, upgradedText, upgradedToast, upgradeRows } from './upgrades.ts'

function shopFarm(gold: number, hour = 10) {
  const state = makeState({ clockMs: clockMsAt(hour, 0) })
  addPlayer(state, 'p1', { name: 'Ada', tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, facing: 'up' })
  state.gold = gold
  return state
}

describe('upgradeRows (almanac.md rules 4.2 and 9.2)', () => {
  it('lists the five tools, the sluice, the energy limit and the rod with the next level and its price', () => {
    expect(upgradeRows(shopFarm(450), 'p1')).toEqual([
      { line: 'hoe', name: 'Hoe', frame: 'item.hoe', level: 1, effect: 'Next: 3 tiles wide, at most 8 energy', price: 300, materials: [], disabledReason: null, disabledText: null },
      { line: 'wateringCan', name: 'Watering can', frame: 'item.wateringCan', level: 1, effect: 'Next: 3 tiles wide, at most 4 energy', price: 500, materials: [], disabledReason: 'notEnoughGold', disabledText: REJECT_MESSAGES.notEnoughGold },
      { line: 'basket', name: 'Harvest basket', frame: 'icon.basket.1', level: 1, effect: 'Next: 3 tiles wide, at most 2 energy', price: 400, materials: [], disabledReason: null, disabledText: null },
      { line: 'sluice', name: 'Sluice', frame: 'icon.sluice.1', level: 1, effect: 'Next: water runs 28 tiles', price: 800, materials: [], disabledReason: 'notEnoughGold', disabledText: REJECT_MESSAGES.notEnoughGold },
      { line: 'tanglehook', name: 'Tanglehook', frame: 'item.tanglehook', level: 1, effect: 'Next: 3 tiles wide and clears stumps, at most 4 energy', price: 250, materials: [{ material: 'wood', need: 10, have: 0, short: true, text: '10 wood (you have 0)' }, { material: 'fibre', need: 10, have: 0, short: true, text: '10 fibre (you have 0)' }], disabledReason: 'notEnoughItems', disabledText: 'You need more materials.' },
      { line: 'rubblemaul', name: 'Rubblemaul', frame: 'item.rubblemaul', level: 1, effect: 'Next: 3 tiles wide and clears boulders, at most 4 energy', price: 250, materials: [{ material: 'wood', need: 10, have: 0, short: true, text: '10 wood (you have 0)' }, { material: 'stone', need: 10, have: 0, short: true, text: '10 stone (you have 0)' }], disabledReason: 'notEnoughItems', disabledText: 'You need more materials.' },
      { line: 'energy', name: 'Energy limit', frame: 'icon.energy', level: 1, effect: 'Next: you wake with 150 energy', price: 1000, materials: [], disabledReason: 'notEnoughGold', disabledText: REJECT_MESSAGES.notEnoughGold },
      { line: 'withyRod', name: 'Withy rod', frame: 'item.withyRod', level: 1, effect: 'Next: scarce fish get 2 times the chance, on every rod of the farm', price: 800, materials: [], disabledReason: 'notEnoughGold', disabledText: REJECT_MESSAGES.notEnoughGold },
    ])
  })

  it('shows the art and price of the level, and at level 3 what the tool does now', () => {
    const state = shopFarm(9999)
    state.upgrades.hoe = 2
    state.upgrades.basket = 3
    const [hoe, , basket] = upgradeRows(state, 'p1')
    expect(hoe).toMatchObject({ frame: 'item.hoe.2', level: 2, effect: 'Next: 5 tiles wide, at most 10 energy', price: 1500 })
    expect(basket).toMatchObject({ frame: 'icon.basket.3', level: 3, effect: 'Now: 5 tiles wide, at most 3 energy', price: null, disabledReason: 'maxLevel' })
  })

  it('level 1 works one tile', () => {
    expect(effectText('hoe', 1)).toBe('1 tile, 4 energy')
  })
})

describe('itemFrame', () => {
  it('gives the art of the farm level for tools only, and every frame exists', () => {
    const upgrades = { hoe: 2, wateringCan: 3, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 } as const
    expect([itemFrame('hoe', upgrades), itemFrame('wateringCan', upgrades), itemFrame('dewbulb', upgrades)]).toEqual(['item.hoe.2', 'item.wateringCan.3', 'item.dewbulb'])
    expect(itemFrame('hoe', { ...upgrades, hoe: 1 })).toBe('item.hoe')
    for (const id of ['item.hoe.2', 'item.hoe.3', 'item.wateringCan.2', 'item.wateringCan.3', 'icon.basket.1', 'icon.basket.2', 'icon.basket.3']) expect(SPRITE_IDS).toContain(id)
  })
})

describe('upgrade notices (almanac.md rule 7.3)', () => {
  const event = { line: 'wateringCan', level: 2, cost: 500 } as const
  it('names the buyer to the others and not to the buyer', () => {
    expect(upgradedToast(event, 'Ada')).toBe('Ada upgraded the watering can to level 2 for 500 gold.')
    expect(upgradedText(event)).toBe('Upgraded the watering can to level 2 for 500 gold.')
  })
})
