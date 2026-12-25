// The sheets of the Clearing update with every switch on (specs/farm/clearing.md rules 9 and 10), read from their markup. What needs a real focus
// (keys, picking, the Tab trap) is checked in a browser by `playtest/farm-storage.mjs`.
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { MAP_W } from '../../engine/index.ts'
import type { FarmState } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, slotsWith } from '../../engine/test-helpers.ts'
import { ChestPanel } from './ChestPanel.tsx'
import { GuidePanel } from './GuidePanel.tsx'
import { inventorySlots, sortBag } from './inventory-pick.ts'
import { InventoryPanel } from './InventoryPanel.tsx'
import { MapPanel } from './MapPanel.tsx'
import { shipAll, shipRows } from './rows.ts'
import { SettingsSheet } from './SettingsSheet.tsx'
import { ShippingPanel } from './ShippingPanel.tsx'
import { shopTabs } from './shop-tabs.ts'
import type { ShopTabId, ShopTabView } from './shop-tabs.ts'
import { SuppliesPanel } from './SuppliesPanel.tsx'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof import('../../engine/constants.ts')>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
}))

const noop = (): void => undefined
const ME = 'me'
const CHEST = { x: 8, y: 6 }
const COUNTER = { x: 14, y: 4 }

function farm(chest: Record<number, { item: 'wood'; count: number }> = {}): FarmState {
  const state = makeState({ gold: 412, clockMs: clockMsAt(12, 0) })
  addPlayer(state, ME, { tile: COUNTER, inventory: slotsWith({ 0: { item: 'hoe', count: 1 }, 2: { item: 'dewbulb', count: 40 }, 9: { item: 'wood', count: 4 } }) })
  state.chests[String(CHEST.y * MAP_W + CHEST.x)] = slotsWith(chest)
  return state
}

const chestSheet = (state: FarmState): string => renderToStaticMarkup(createElement(ChestPanel, { state, me: ME, tile: CHEST, answer: null, onSend: noop, onClose: noop }))
const shop = (tabs: readonly ShopTabView[]): string =>
  renderToStaticMarkup(
    createElement(SuppliesPanel, { tabs, hoursText: 'Closed. Open 09:00 to 18:00', gold: 412, result: null, packLeft: 'Left in this bag: 1 Mistcup.', opened: null, reducedMotion: true, onOpened: noop, onQuantity: noop, onAct: noop, onPick: noop, onClose: noop }),
  )
/** The opening tag of the element that takes the focus. */
const focused = (html: string): string => /<[^>]*data-autofocus[^>]*>/.exec(html)?.[0] ?? ''

describe('ChestPanel (rule 10.4)', () => {
  it('stacks the chest, the move bar and the bag, with 24 slots each', () => {
    const html = chestSheet(farm({ 3: { item: 'wood', count: 5 } }))
    const order = ['<h3>Chest</h3>', '1 of 24 slots used', 'Pick a stack to move it.', '<h3>Bag</h3>', 'Tools stay with you.'].map((text) => html.indexOf(text))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order[0]).toBeGreaterThan(0)
    expect(html.match(/class="pnl-slot/g)).toHaveLength(48)
  })

  it('opens on the first stack of the chest, else on the first one in the bag that can be stored', () => {
    expect(focused(chestSheet(farm({ 3: { item: 'wood', count: 5 } })))).toContain('aria-label="Slot 4: Wood, 5"')
    expect(focused(chestSheet(farm()))).toContain('aria-label="Slot 3: Dewbulb, 40"')
  })

  it('has one tab stop in each tray and locks the tools', () => {
    const html = chestSheet(farm())
    expect(html.match(/<button[^>]*class="pnl-slot[^>]*tabindex="0"/g)).toHaveLength(2)
    expect(html).toMatch(/aria-label="Slot 1: Hoe, in hand"[^>]*aria-disabled="true"/)
  })
})

describe('SuppliesPanel (rule 10.6)', () => {
  it('is called Farm supplies and has the four tabs as one tab stop', () => {
    const html = shop(shopTabs(farm(), ME, {}))
    expect(html).toContain('>Farm supplies</h2>')
    const tabs = html.match(/<button[^>]*role="tab"[^>]*>[^<]*/g) ?? []
    expect(tabs.map((tab) => tab.replace(/^.*>/, ''))).toEqual(['Seeds', 'Packs', 'Storage', 'Upgrades'])
    expect(tabs.filter((tab) => tab.includes('tabindex="0"'))).toHaveLength(1)
    expect(tabs[0]).toContain('aria-selected="true"')
    expect(focused(html)).toContain('pnl-tile tw-selected')
  })

  it('shows what is missing of a price, on the tile and on the ticket', () => {
    const storage = shopTabs(farm(), ME, { chest: 2 }).filter((tab) => tab.id === 'storage')
    const html = shop(storage)
    expect(html).toContain('<span class="tw-warn pnl-short">10 wood (you have 4)</span>')
    expect(html).toContain('<span class="tw-warn pnl-short">20 wood (you have 4)</span>')
    expect(html).toContain('You need more materials.')
    expect(html).toMatch(/aria-disabled="true"[^>]*>Buy 2 for 200</)
  })

  it('says once that the shop is closed', () => {
    const state = farm()
    state.clockMs = clockMsAt(20, 0)
    const html = shop(shopTabs(state, ME, {}))
    expect(html.match(/Closed\. Open/g)).toHaveLength(1)
    expect(html).not.toContain('The shop is open from')
  })

  it('takes a fifth and a sixth tab without a change of the cards', () => {
    const tabs = shopTabs(farm(), ME, {})
    const goods = tabs[0]?.goods ?? []
    const more = (['stock', 'pond'] as unknown as ShopTabId[]).map((id) => ({ id, label: id, goods }))
    const cards = (html: string): string[] => html.match(/class="(pnl-cards|tw-sheet pnl-card)[^"]*"/g) ?? []
    const html = shop([...tabs.slice(0, 3), ...more, ...tabs.slice(3)])
    expect(html.match(/role="tab"/g)).toHaveLength(6)
    expect(cards(html)).toEqual(cards(shop(tabs)))
  })
})

describe('SettingsSheet with Overgrowth (rule 10.7)', () => {
  const html = renderToStaticMarkup(createElement(SettingsSheet, { createLabel: 'Create farm', busyLabel: 'Creating farm', withRecap: false, onCreate: () => Promise.resolve(null), onClose: noop }))

  it('opens on Preset, not on the create button', () => {
    expect(focused(html)).toContain('value="standard"')
  })

  it('has the three pictures as one group on the ticket, above the warning and the buttons', () => {
    const ticket = html.slice(html.indexOf('pnl-ticket'))
    const radios = ticket.match(/<input type="radio"[^>]*>/g) ?? []
    expect(new Set(radios.map((radio) => /name="([^"]*)"/.exec(radio)?.[1])).size).toBe(1)
    expect(radios.map((radio) => /value="([^"]*)"/.exec(radio)?.[1])).toEqual(['off', 'light', 'wild'])
    expect(radios.map((radio) => radio.includes('checked'))).toEqual([false, true, false])
    const order = ['A clean home field, and new land to clear.', 'These cannot be changed later.', 'Create farm', 'Cancel'].map((text) => ticket.indexOf(text))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })
})

describe('MapPanel (rule 9)', () => {
  it('has the map, a legend entry for each kind, and the count of seed mounds; Close is the only control', () => {
    const state = farm()
    const html = renderToStaticMarkup(createElement(MapPanel, { getState: () => state, me: ME, onClose: noop }))
    expect(html).toContain('width="192" height="128"')
    expect(html.match(/<li>/g)).toHaveLength(20)
    expect(html).toContain('0 of 14 seed mounds found.')
    expect(html.match(/<button/g)).toHaveLength(1)
  })
})

describe('bag, bin and How to play', () => {
  it('the bag has a Sort button', () => {
    const state = farm()
    expect(renderToStaticMarkup(createElement(InventoryPanel, { slots: inventorySlots(state, ME), sort: sortBag(state, ME), onMove: noop, onClose: noop }))).toContain('>Sort</button>')
  })

  it('the bin has Ship all produce, refused with a reason when there is none', () => {
    const state = farm()
    const bin = (): string => renderToStaticMarkup(createElement(ShippingPanel, { data: shipRows(state, ME), result: null, all: shipAll(state, ME), onShip: noop, onClose: noop }))
    state.players[ME]!.inventory[2] = null
    expect(bin()).toMatch(/aria-disabled="true">Ship all produce<\/button><span class="tw-warn">You have no produce to ship\./)
  })

  it('How to play has the tables of objects and wild crops', () => {
    const html = renderToStaticMarkup(createElement(GuidePanel, { tips: { done: [], hidden: false } as never, onTips: noop, onClose: noop }))
    expect(html).toContain('aria-label="What clears what"')
    expect(html).toContain('aria-label="Wild crops"')
  })
})

describe('a picked slot and a picked tile (rule 10.5)', () => {
  it('get their straw back after the rules that set paper', () => {
    const css = readFileSync(new URL('./panels.css', import.meta.url), 'utf8')
    expect(css).toMatch(/\.pnl-slot\.tw-selected,\s*\.pnl-tile\.tw-selected \{\s*background: var\(--tw-straw\);/)
  })
})
