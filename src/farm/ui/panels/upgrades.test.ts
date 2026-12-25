import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { COUNTER_TILE } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState } from '../../engine/test-helpers.ts'
import { SPRITE_IDS } from '../../assets/ids.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { effectText, itemFrame, upgradedText, upgradedToast, upgradeRows } from './upgrades.ts'
import { UpgradesSection } from './UpgradesSection.tsx'

// The old section of `ShopPanel`, which only shows with every shop switch off; `clearing-on.test.ts` and `shop-tabs.test.ts` cover the six lines of the release.
vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<object>()), CLEARING_TOOLS_ON: false }))

function shopFarm(gold: number, hour = 10) {
  const state = makeState({ clockMs: clockMsAt(hour, 0) })
  addPlayer(state, 'p1', { name: 'Ada', tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, facing: 'up' })
  state.gold = gold
  return state
}

describe('upgradeRows (almanac.md rules 4.2 and 9.2)', () => {
  it('lists the three tools and the sluice with the next level and its price', () => {
    expect(upgradeRows(shopFarm(450), 'p1')).toEqual([
      { line: 'hoe', name: 'Hoe', frame: 'item.hoe', level: 1, effect: 'Next: 3 tiles wide, at most 8 energy', price: 300, materials: [], disabledReason: null, disabledText: null },
      { line: 'wateringCan', name: 'Watering can', frame: 'item.wateringCan', level: 1, effect: 'Next: 3 tiles wide, at most 4 energy', price: 500, materials: [], disabledReason: 'notEnoughGold', disabledText: REJECT_MESSAGES.notEnoughGold },
      { line: 'basket', name: 'Harvest basket', frame: 'icon.basket.1', level: 1, effect: 'Next: 3 tiles wide, at most 2 energy', price: 400, materials: [], disabledReason: null, disabledText: null },
      { line: 'sluice', name: 'Sluice', frame: 'icon.sluice.1', level: 1, effect: 'Next: water runs 28 tiles', price: 800, materials: [], disabledReason: 'notEnoughGold', disabledText: REJECT_MESSAGES.notEnoughGold },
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

describe('UpgradesSection', () => {
  const html = (state: ReturnType<typeof shopFarm>) => renderToStaticMarkup(createElement(UpgradesSection, { rows: upgradeRows(state, 'p1'), onUpgrade: () => {} }))

  it('has a heading, each level, a reason for a disabled button and the sluice', () => {
    const text = html(shopFarm(450))
    expect(text).toContain('Upgrades</h3>')
    expect(text.match(/aria-disabled="true"/g)).toHaveLength(2)
    expect(text).toContain(REJECT_MESSAGES.notEnoughGold)
    expect(text).toContain('Sluice')
    expect(text).toContain('water runs 28 tiles')
  })

  it('says "Best there is" at level 3 in place of a price, and keeps the button so focus stays', () => {
    const state = shopFarm(9999)
    state.upgrades.hoe = 3
    const text = html(state)
    expect(text).toContain('Best there is')
    expect(text.match(/<button/g)).toHaveLength(4)
    expect(text).not.toContain(REJECT_MESSAGES.maxLevel)
  })

  it('leaves the closed shop to the hours line', () => {
    const text = html(shopFarm(9999, 7))
    expect(text).not.toContain(REJECT_MESSAGES.shopClosed)
    expect(text.match(/aria-disabled="true"/g)).toHaveLength(4)
  })
})

describe('itemFrame', () => {
  it('gives the art of the farm level for tools only, and every frame exists', () => {
    const upgrades = { hoe: 2, wateringCan: 3, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1 } as const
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
