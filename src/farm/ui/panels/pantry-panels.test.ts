// The sheets of the Pond and pantry update with every switch on (specs/farm/pantry.md rule 7), read from their markup. Keys, focus and sizes
// are checked in a browser.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../engine/index.ts'
import type { FarmState } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, slotsWith } from '../../engine/test-helpers.ts'
import { BoardPanel } from './BoardPanel.tsx'
import { GuidePanel } from './GuidePanel.tsx'
import type { OrderCard } from './orders.ts'
import { RecapSection } from './RecapSection.tsx'
import { shopTabs } from './shop-tabs.ts'
import { SuppliesPanel } from './SuppliesPanel.tsx'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  FISHING_ON: true,
  MACHINES_ON: true,
  PANTRY_ORDERS_ON: true,
}))

const noop = (): void => undefined
const ME = 'me'
const text = (html: string): string => html.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|')

function farm(): FarmState {
  const state = makeState({ gold: 2480, clockMs: clockMsAt(12, 0) })
  addPlayer(state, ME, { tile: { x: 14, y: 4 }, inventory: slotsWith({ 8: { item: 'wood', count: 64 }, 9: { item: 'stone', count: 24 } }) })
  for (let i = 0; i < 4; i++) state.machines[String(1000 + i)] = { kind: 'sunRack', load: null }
  return state
}

function shop(state: FarmState): string {
  const tabs = shopTabs(state, ME, {}).filter((tab) => tab.id === 'pantry')
  return renderToStaticMarkup(
    createElement(SuppliesPanel, { tabs, hoursText: 'Open from 09:00 to 18:00.', gold: state.gold, result: null, packLeft: '', opened: null, reducedMotion: true, onOpened: noop, onQuantity: noop, onAct: noop, onPick: noop, onClose: noop }),
  )
}

describe('the Pond and pantry tab (rule 7.5)', () => {
  it('has one index of five rows as one tab stop, with the rod open', () => {
    const html = shop(farm())
    const shelf = text(html.slice(0, html.indexOf('pnl-ticket')))
    expect(shelf).toContain('|Fishing|Withy rod|400 gold each|Machines|Pulp press|0 of 4 placed|1200 gold each|30 wood (you have 64)|10 stone (you have 24)|Sun rack|4 of 4 placed|1500 gold each|The farm has all it can use.|')
    const rows = html.match(/<button[^>]*pnl-tile[^>]*>/g) ?? []
    expect(rows).toHaveLength(5)
    expect(rows.filter((row) => row.includes('tabindex="0"'))).toHaveLength(1)
    const ticket = html.slice(html.indexOf('pnl-ticket'))
    expect(ticket).toContain('<dt>Catches</dt><dd>Fish in any pond</dd>')
    expect(ticket).toMatch(/aria-disabled="false"[^>]*>Buy for 400</)
    // The price block of the Stock tab, not a fact.
    expect(ticket).toContain('pnl-ticket-cost')
    expect(ticket).not.toContain('Costs')
  })

  it('says once that the shop is closed', () => {
    const state = farm()
    state.clockMs = clockMsAt(20, 0)
    expect(shop(state).match(/closed|Open from/gi)).toHaveLength(1)
  })
})

describe('the board as an index and an open order (rule 7.13)', () => {
  const card = (index: number, over: Partial<OrderCard> = {}): OrderCard => ({
    index: index as OrderCard['index'], goal: `Order ${index}`, progressText: '2 of 6', percent: 33, reward: 90, done: false, icon: 'icon.gold', deliverable: null, deliverNote: '',
    countText: '2/6', facts: [{ word: 'Pays', text: '90 gold' }], button: null, ...over,
  })
  const board = (cards: OrderCard[]): string => renderToStaticMarkup(createElement(BoardPanel, { cards, daysLeft: '5 days left', ribbons: farm().ribbons, result: null, onDeliver: noop, onClose: noop }))

  it('opens the first order that can be delivered, with its button', () => {
    const html = board([card(0, { done: true, countText: 'Done' }), card(1), card(2, { deliverable: 4, deliverNote: 'with 1 epic', button: { text: 'Deliver 4', disabled: false } }), ...[3, 4, 5, 6, 7].map((i) => card(i))])
    const rows = html.match(/<button[^>]*pnl-index-row[^>]*>/g) ?? []
    expect(rows).toHaveLength(8)
    expect(rows.findIndex((row) => row.includes('data-autofocus'))).toBe(2)
    expect(rows.filter((row) => row.includes('tabindex="0"'))).toHaveLength(1)
    expect(html).toContain('pnl-order-done">Done')
    expect(text(html)).toContain('|Order 2|2 of 6|Pays|90 gold|Deliver 4, with 1 epic|')
  })

  it('stamps a finished order and refuses an empty bag', () => {
    expect(board([card(0, { done: true })])).toContain('pnl-stamp">Done')
    expect(board([card(0, { deliverable: 0, button: { text: 'None in your bag', disabled: true } })])).toMatch(/aria-disabled="true"[^>]*>None in your bag</)
  })
})

describe('recap and How to play', () => {
  it('the recap is a table with three columns (rule 7.7b)', () => {
    const recap = { allEqual: false, lines: [{ playerId: 'a', name: 'Bram', earned: 352, title: 'top' as const, note: 'Made 62 % of the goods' }, { playerId: 'b', name: 'Ada', earned: 0, title: null, note: 'Took the day off' }] }
    expect(text(renderToStaticMarkup(createElement(RecapSection, { heading: 'Spring recap', recap })))).toBe(
      '|Spring recap|Best at|Earned|Bram | Top earner|Made 62 % of the goods|352 gold|Ada |Took the day off|0 gold|',
    )
  })

  it('has the tables of hits, fish and machines under their sections', () => {
    const html = renderToStaticMarkup(createElement(GuidePanel, { settings: DEFAULT_SETTINGS, tips: { done: [], hidden: false } as never, onTips: noop, onClose: noop }))
    const order = ['>Fishing</h3>', 'aria-label="Good presses"', 'aria-label="Fish"', 'Moonladle', '>Machines</h3>', 'aria-label="Machines"', 'Smoked Siltwink'].map((part) => html.indexOf(part))
    expect(order[0]).toBeGreaterThan(0)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })
})
