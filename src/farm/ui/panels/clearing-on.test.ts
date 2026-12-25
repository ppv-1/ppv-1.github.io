// The panels' texts with the clearing switches on; the other tests of this folder cover them off.
import { describe, expect, it, vi } from 'vitest'
import type * as constants from '../../engine/constants.ts'
import { BIN_TILE, cachesOf, DEFAULT_SETTINGS, tileOfIndex } from '../../engine/index.ts'
import { addPlayer, fillInventory, makeState, setSlot, slotsWith } from '../../engine/test-helpers.ts'
import { clearingNotice, toolsWaiting } from '../messages.ts'
import { controlRows } from './control-rows.ts'
import { applyPreset, choiceRows, DEFAULT_CHOICE, overgrowthChoices, setChoice, settingFacts } from './farm-settings.ts'
import { guideClearingRows, guideSections, guideWildRows } from './guide.ts'
import { sortBag } from './inventory-pick.ts'
import { shipAll } from './rows.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
}))

const OFF = { ...DEFAULT_SETTINGS, overgrowth: 'off' } as const

describe('How to play (clearing.md rule 10.10)', () => {
  const text = (title: string, settings = DEFAULT_SETTINGS) => guideSections(settings).find((s) => s.title === title)?.text.join(' ') ?? ''

  it('has the four sections, with numbers from the constants', () => {
    expect(guideSections(DEFAULT_SETTINGS).map((s) => s.title)).toEqual(expect.arrayContaining(['Clearing land', 'Wild seeds', 'Storage', 'The map']))
    expect(text('Clearing land')).toContain('Each hit costs 2 energy')
    expect(text('Wild seeds')).toContain('Look for low mounds outside the home field. The best are far from the house, behind stumps and boulders.')
    expect(text('Wild seeds')).toContain('The shop never sells these seeds.')
    expect(text('Storage')).toContain('for 100 gold, 10 wood and 5 fibre. Select it')
    expect(text('The map')).toContain('with M.')
    expect(text('Upgrades')).toContain('Tanglehook: level 2 is 3 tiles wide and clears stumps, at most 4 energy, for 250 gold, 10 wood and 10 fibre.')
    expect(guideSections(DEFAULT_SETTINGS).flatMap((s) => s.text).join(' ')).not.toMatch(/[!\u2014]|undefined/)
  })

  it('speaks of gold only, and of mounds only, on a farm with Overgrowth off', () => {
    expect(text('Storage', OFF)).toContain('for 100 gold. Select it')
    expect(text('Upgrades', OFF)).not.toContain('wood')
    expect(text('Clearing land', OFF)).not.toMatch(/wood|come back in the night/)
    expect(guideClearingRows(OFF).map((r) => r.name)).toEqual(['Seed mound'])
  })

  it('builds both tables from the constants', () => {
    expect(guideClearingRows(DEFAULT_SETTINGS)).toHaveLength(6)
    expect(guideClearingRows(DEFAULT_SETTINGS)[3]).toEqual({ name: 'Stump', hits: 5, tool: 'Tanglehook', level: 2, gives: '4 wood' })
    expect(guideWildRows()[3]).toEqual({ item: 'hushcap', name: 'Hushcap', season: 'Winter', ripeIn: '3 days', sellPrice: 100 })
  })
})

describe('world settings (rule 10.7)', () => {
  it('has Overgrowth as three pictures on the ticket and not as a row', () => {
    expect(overgrowthChoices(DEFAULT_CHOICE)).toEqual([
      { value: 'off', label: 'Off', text: 'Open land. Only seed mounds to find.', checked: false },
      { value: 'light', label: 'Light', text: 'A clean home field, and new land to clear.', checked: true },
      { value: 'wild', label: 'Wild', text: 'Thick growth, and weeds return faster.', checked: false },
    ])
    expect(choiceRows(DEFAULT_CHOICE, true).map((r) => r.key)).not.toContain('overgrowth')
    expect(overgrowthChoices(setChoice(DEFAULT_CHOICE, 'overgrowth', 'off'))?.[0]?.checked).toBe(true)
    expect(applyPreset(DEFAULT_CHOICE, 'challenge').settings.overgrowth).toBe('wild')
    expect(settingFacts(DEFAULT_SETTINGS).at(-1)).toEqual({ label: 'Overgrowth', value: 'Light' })
  })
})

describe('bag and bin (rule 7)', () => {
  it('sorts while awake', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    expect(sortBag(state, 'p1')).toEqual({ disabledText: null })
    addPlayer(state, 'p1', { asleep: true })
    expect(sortBag(state, 'p1')?.disabledText).toBe('You are asleep. Get up first.')
  })

  it('ships every produce slot, lowest first, or says why not', () => {
    const state = makeState()
    const bag = slotsWith({ 0: { item: 'hoe', count: 1 }, 9: { item: 'dewbulb', count: 2 }, 5: { item: 'sunpod', count: 7, rarity: 'rare' }, 6: { item: 'wood', count: 7 } })
    addPlayer(state, 'p1', { tile: { x: BIN_TILE.x, y: BIN_TILE.y + 1 }, inventory: bag })
    expect(shipAll(state, 'p1')).toEqual({ actions: [{ type: 'ship', slot: 5, count: 7 }, { type: 'ship', slot: 9, count: 2 }], disabledText: null })
    addPlayer(state, 'p1', { inventory: bag })
    expect(shipAll(state, 'p1')?.disabledText).toBe('Stand next to the bin to ship.')
    addPlayer(state, 'p1')
    expect(shipAll(state, 'p1')).toEqual({ actions: [], disabledText: 'You have no produce to ship.' })
  })
})

describe('notices', () => {
  it('names the finder of a seed mound to the others, and nothing else gets a notice (rule 16.9)', () => {
    const state = makeState()
    addPlayer(state, 'p1', { name: 'Wren' })
    addPlayer(state, 'p2')
    const hit = (i: number, left = 0) => {
      const { x, y } = tileOfIndex(cachesOf(1)[i]?.tile ?? 0)
      return { type: 'objectHit', t: 0, playerId: 'p1', tx: x, ty: y, kind: 'cache', left } as const
    }
    // clearing.md rule 16.5: the fourth cache holds 2 larkspindle seeds, the first 1 emberquill seed.
    expect(clearingNotice(hit(3), state, 'p1')).toBe('You found 2 Larkspindle seeds.')
    expect(clearingNotice(hit(3), state, 'p2')).toBe('Wren found 2 Larkspindle seeds.')
    expect(clearingNotice(hit(0), state, 'p1')).toBe('You found 1 Emberquill seed.')
    expect(clearingNotice(hit(3, 1), state, 'p1')).toBeNull()
    expect(clearingNotice({ ...hit(3), kind: 'weed' }, state, 'p1')).toBeNull()
    expect(clearingNotice({ type: 'chestPlaced', t: 0, playerId: 'p1', tx: 1, ty: 1 }, state, 'p1')).toBeNull()
  })

  it('tells of tools that wait for a free slot (rule 4.3b)', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    fillInventory(state, 'p1', { item: 'dewbulb', count: 1 })
    expect(toolsWaiting(state, 'p1')).toBe(true)
    setSlot(state, 'p1', 8, { item: 'tanglehook', count: 1 })
    expect(toolsWaiting(state, 'p1')).toBe(true)
    setSlot(state, 'p1', 9, { item: 'rubblemaul', count: 1 })
    expect(toolsWaiting(state, 'p1')).toBe(false)
    expect(toolsWaiting(state, 'nobody')).toBe(false)
  })

  it('lists the map key and the chest in Controls', () => {
    expect(controlRows().find((r) => r.label === 'Open the farm map')?.keys).toEqual([['M']])
    expect(controlRows().some((r) => r.label.includes('orders, chest'))).toBe(true)
  })
})
