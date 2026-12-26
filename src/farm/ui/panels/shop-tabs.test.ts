import { describe, expect, it, vi } from 'vitest'
import type * as constants from '../../engine/constants.ts'
import { COUNTER_TILE } from '../../engine/index.ts'
import type { WorldSettings } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, setSlot } from '../../engine/test-helpers.ts'
import { SPRITE_IDS } from '../../assets/ids.ts'
import { pickGood, SHOP_TABS, shopTabs, stepTab, stepTile } from './shop-tabs.ts'
import type { Quantities, ShopTab, ShopTabId } from './shop-tabs.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  CLEARING_TOOLS_ON: true,
  STORAGE_ON: true,
}))

function farm(gold: number, overgrowth: WorldSettings['overgrowth'] = 'light') {
  const state = makeState({ clockMs: clockMsAt(10, 0), gold, settings: { overgrowth } })
  addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, facing: 'up' })
  setSlot(state, 'p1', 10, { item: 'wood', count: 4 })
  setSlot(state, 'p1', 11, { item: 'fibre', count: 25 })
  setSlot(state, 'p1', 12, { item: 'fibre', count: 15 })
  return state
}
const goodOf = (state: ReturnType<typeof farm>, tab: ShopTabId, id: string, quantities: Quantities = {}) => {
  const good = shopTabs(state, 'p1', quantities).find((t) => t.id === tab)?.goods.find((g) => g.id === id)
  if (good === undefined) throw new Error(`${tab} ${id}`)
  return good
}

describe('shopTabs (CL-AC-56)', () => {
  it('has the six tabs in order with their goods, and every picture exists', () => {
    const tabs = shopTabs(farm(412), 'p1', {})
    expect(tabs.map((t) => [t.label, t.goods.map((g) => g.name)])).toEqual([
      ['Seeds', ['Dewbulb seeds', 'Sunpod seeds', 'Clay channel']],
      ['Packs', ['Pack of 3 seeds', 'Pack of 5 seeds', 'Pack of 10 seeds']],
      ['Storage', ['Storage chest']],
      // stock.md rule 15.1 and pantry.md rule 7.5.
      ['Stock', ['Pen', 'Quibbin', 'Fennock', 'Lumbrel', 'Feed mix', 'Veilpear sapling', 'Rustquince sapling', 'Frostmedlar sapling', 'Rich compost', 'Quick compost', 'Rail fence', 'Field gate', 'Paving slab']],
      ['Pond and pantry', ['Withy rod', 'Pulp press', 'Sun rack', 'Paddle churn', 'Ember box']],
      ['Upgrades', ['Hoe', 'Watering can', 'Harvest basket', 'Sluice', 'Tanglehook', 'Rubblemaul', 'Energy limit', 'Withy rod']],
    ])
    const goods = tabs.flatMap((t) => t.goods)
    expect(new Set(goods.map((g) => g.id)).size).toBe(goods.length)
    for (const good of goods) expect(SPRITE_IDS).toContain(good.frame)
    for (const { label } of SHOP_TABS) expect(label.length).toBeLessThanOrEqual(16)
  })

  it('takes tabs of later updates before Upgrades and leaves out one without goods', () => {
    const extra: ShopTab = { id: 'packs', label: 'Later', rows: (state, me, q) => SHOP_TABS[0]?.rows(state, me, q) ?? [] }
    const tabs = shopTabs(farm(1), 'p1', {}, [...SHOP_TABS.slice(0, 3), extra, { ...extra, label: 'Empty', rows: () => [] }, ...SHOP_TABS.slice(3)])
    expect(tabs.map((t) => t.label)).toEqual(['Seeds', 'Packs', 'Storage', 'Later', 'Stock', 'Pond and pantry', 'Upgrades'])
  })

  it('a seed: the tile has the price of one, the ticket the whole quantity', () => {
    expect(goodOf(farm(412), 'seeds', 'dewbulbSeed', { dewbulbSeed: 3 })).toMatchObject({
      priceText: '20 gold', line: '20 gold each', quantity: 3, total: 60, button: 'Buy 3 for 60', goldShort: false, action: { type: 'buy', item: 'dewbulbSeed', count: 3 },
    })
  })

  it('the chest: materials with what the bag holds, for one and for all, and the reason', () => {
    const chest = goodOf(farm(412), 'storage', 'chest', { chest: 2 })
    expect(chest.tileMaterials.map((m) => [m.text, m.short])).toEqual([['10 wood (you have 4)', true], ['5 fibre (you have 40)', false]])
    expect(chest.materials.map((m) => m.text)).toEqual(['20 wood (you have 4)', '10 fibre (you have 40)'])
    expect(chest).toMatchObject({ disabledReason: 'notEnoughItems', disabledText: 'You need more materials.' })
    const open = goodOf(farm(412, 'off'), 'storage', 'chest')
    expect(open).toMatchObject({ tileMaterials: [], materials: [], disabledReason: null })
  })

  it('an upgrade: the level, the strips, the materials and the button', () => {
    const state = farm(200)
    const hook = goodOf(state, 'upgrades', 'upgrade.tanglehook')
    expect(hook).toMatchObject({
      priceText: 'Level 1, 250 gold', goldShort: true, line: 'Level 1, going to 2', facts: 'Next: 3 tiles wide and clears stumps, at most 4 energy.',
      widths: { now: 1, next: 3, nextLabel: 'level 2' }, quantity: null, button: 'Upgrade for 250', action: { type: 'upgrade', line: 'tanglehook', level: 2 },
    })
    expect(hook.tileMaterials.map((m) => m.text)).toEqual(['10 wood (you have 4)', '10 fibre (you have 40)'])
    expect(goodOf(state, 'upgrades', 'upgrade.sluice').widths).toBeNull()
    expect(goodOf(state, 'upgrades', 'upgrade.hoe').tileMaterials).toEqual([])
    state.upgrades.tanglehook = 3
    expect(goodOf(state, 'upgrades', 'upgrade.tanglehook')).toMatchObject({
      priceText: 'Level 3, the last', line: 'Level 3, the last', goldShort: false, widths: { now: 5, next: null }, total: null, materials: [], button: 'Best there is', action: null, frame: 'item.tanglehook.3',
    })
  })

  it('a pack sends its size and has no quantity', () => {
    expect(goodOf(farm(412), 'packs', 'pack.5')).toMatchObject({ item: null, quantity: null, button: 'Buy for 250', action: { type: 'buyPack', size: 5 } })
  })
})

describe('keys and picks (rule 10.6g, h)', () => {
  const tabs = shopTabs(farm(412), 'p1', {})

  it('a tab key moves and wraps, Home and End go to the ends, other keys are left alone', () => {
    expect(['ArrowRight', 'ArrowLeft', 'Home', 'End', 'ArrowDown'].map((key) => stepTab(tabs, 'seeds', key))).toEqual(['packs', 'upgrades', 'seeds', 'upgrades', null])
    expect(stepTab(tabs, 'upgrades', 'ArrowRight')).toBe('seeds')
    expect(stepTab(tabs, 'upgrades', 'ArrowLeft')).toBe('pantry')
  })

  it('arrows move over the tiles by row and column and stop at the edges', () => {
    expect((['left', 'right', 'up', 'down'] as const).map((d) => stepTile(6, 1, d))).toEqual([0, 2, 1, 4])
    expect(stepTile(6, 2, 'right')).toBe(2)
    expect(stepTile(6, 3, 'left')).toBe(3)
    expect(stepTile(4, 1, 'down')).toBe(1)
    expect(stepTile(1, 0, 'right')).toBe(0)
  })

  it('keeps the picked tile, and falls back to the first', () => {
    expect(pickGood(tabs, 'upgrades', 'upgrade.sluice')?.good.name).toBe('Sluice')
    expect(pickGood(tabs, 'packs', 'upgrade.sluice')?.good.id).toBe('pack.3')
    expect(pickGood(tabs, 'packs', null)?.tab.id).toBe('packs')
    expect(pickGood([], 'packs', null)).toBeNull()
  })
})
