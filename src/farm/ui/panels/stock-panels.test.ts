// The sheets of the Stock update with every switch on (specs/farm/stock.md rule 15), read from their markup. Keys and focus are checked in a
// browser by `playtest/farm-pens.mjs`.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../engine/index.ts'
import type { FarmState, WorldSettings } from '../../engine/index.ts'
import { addPlayer, clockMsAt, makeState, slotsWith } from '../../engine/test-helpers.ts'
import { BoardPanel } from './BoardPanel.tsx'
import { GuidePanel } from './GuidePanel.tsx'
import { LiftSheet } from './LiftSheet.tsx'
import type { OrderCard } from './orders.ts'
import { shopTabs } from './shop-tabs.ts'
import type { ShopTabView } from './shop-tabs.ts'
import { SummaryPanel } from './SummaryPanel.tsx'
import type { DaySummary } from './summarize.ts'
import { SuppliesPanel } from './SuppliesPanel.tsx'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
  // The cards of the old board show only without the Pantry orders; `pantry-panels.test.ts` covers the index of the release.
  PANTRY_ORDERS_ON: false,
}))

const noop = (): void => undefined
const ME = 'me'

function farm(): FarmState {
  const state = makeState({ gold: 640, clockMs: clockMsAt(12, 0) })
  addPlayer(state, ME, { tile: { x: 14, y: 4 }, inventory: slotsWith({ 0: { item: 'hoe', count: 1 }, 9: { item: 'wood', count: 31 }, 10: { item: 'stone', count: 26 } }) })
  return state
}

const stockTab = (state: FarmState): ShopTabView => shopTabs(state, ME, {}).find((tab) => tab.id === 'stock')!
const shop = (tabs: readonly ShopTabView[]): string =>
  renderToStaticMarkup(
    createElement(SuppliesPanel, { tabs, hoursText: '', gold: 640, result: null, packLeft: '', opened: null, reducedMotion: true, onOpened: noop, onQuantity: noop, onAct: noop, onPick: noop, onClose: noop }),
  )
const text = (html: string): string => html.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|')

describe('the Stock tab (rule 15.1)', () => {
  it('has an index of three sections as one tab stop, and the rows of the first one', () => {
    const html = shop([stockTab(farm())])
    const index = html.slice(html.indexOf('aria-label="Sections"'), html.indexOf('pnl-section"'))
    const sections = index.match(/<button[^>]*role="tab"[^>]*>[^<]*/g) ?? []
    expect(sections.map((button) => button.replace(/^.*>/, ''))).toEqual(['Animals', 'Orchard', 'Yard'])
    expect(sections.filter((button) => button.includes('tabindex="0"'))).toHaveLength(1)
    const rows = html.slice(html.indexOf('pnl-rows')).match(/<button[^>]*class="pnl-tile[^>]*>/g) ?? []
    expect(rows).toHaveLength(5)
    expect(rows.filter((row) => row.includes('tabindex="0"'))).toHaveLength(1)
    expect(rows[0]).toContain('data-autofocus')
  })

  it('a row has the price, the limit and the materials; the ticket has the points and the reason', () => {
    const html = shop([stockTab(farm())])
    const at = html.indexOf('pnl-ticket')
    expect(text(html.slice(0, at))).toContain('|Pen|0 of 4 placed|400 gold each|40 wood (you have 31)|20 stone (you have 26)|')
    const ticket = html.slice(at)
    expect(ticket).toContain('<dt>Holds</dt><dd>3 animals of one kind</dd>')
    expect(ticket).toContain('You need more materials.')
    expect(ticket).toMatch(/aria-disabled="true"[^>]*>Buy for 400</)
  })

  it('the Orchard says its limit once in the heading, with the reason under it', () => {
    const tab = stockTab(farm())
    const orchard = tab.sections.find((section) => section.id === 'orchard')!
    const full = { ...orchard, placed: '24 of 24 placed', limitText: 'The farm has all of these it can hold.' }
    const html = shop([{ ...tab, sections: [full], goods: orchard.goods }])
    const shelf = text(html.slice(0, html.indexOf('pnl-ticket')))
    expect(shelf).toContain('|Orchard|24 of 24 placed|The farm has all of these it can hold.|Veilpear sapling|300 gold each|')
    expect(shelf.match(/24 of 24/g)).toHaveLength(1)
  })
})

describe('board, summary and the hoe', () => {
  it('a sixth order is a card like the others', () => {
    const card: OrderCard = { index: 5, goal: 'Tend animals 15 times', progressText: '6 of 15', percent: 40, reward: 75, done: false, icon: 'mark.tend', deliverable: null, deliverNote: '', countText: '6/15', facts: [{ word: 'Pays', text: '75 gold' }], button: null }
    const cards = [0, 1, 2, 3, 4].map((index) => ({ ...card, index: index as OrderCard['index'] }))
    const html = renderToStaticMarkup(createElement(BoardPanel, { cards: [...cards, card], daysLeft: '4 days left', ribbons: farm().ribbons, result: null, onDeliver: noop, onClose: noop }))
    expect(html.match(/<li [^>]*pnl-order"/g)).toHaveLength(6)
    expect(text(html)).toContain('|Tend animals 15 times|Pays |75| gold|6 of 15|')
  })

  it('the hungry line is the first line of the summary', () => {
    const summary: DaySummary = {
      hungryText: '2 animals went hungry. Fill the trough.', lines: [], total: 0, machinesText: null, orderLines: [], recap: null, seasonRecap: null, paidBack: 0, forced: true, passedOut: [],
      dateLabel: 'Spring 3, year 1', seasonNote: null, lastDayNote: null, weatherNote: null, witheredCount: 0, day: 3, buttonText: 'Start Spring 3', goalLines: [], skillUps: [], yearEnd: null,
    }
    const state = farm()
    const html = renderToStaticMarkup(createElement(SummaryPanel, { summary, ripeNote: null, state, onStart: noop }))
    expect(text(html)).toMatch(/^\|The day is over\|2 animals went hungry\. Fill the trough\.\|It got too late/)
    expect(renderToStaticMarkup(createElement(SummaryPanel, { summary: { ...summary, hungryText: null }, ripeNote: null, state, onStart: noop }))).not.toContain('hungry')
  })

  it('the hoe asks with the loss, the act and a way out', () => {
    const html = renderToStaticMarkup(createElement(LiftSheet, { prompt: { title: 'Crate the Quibbin?', text: 'Its happiness is lost.', button: 'Crate the Quibbin' }, onLift: noop, onClose: noop }))
    expect(text(html)).toBe('|Crate the Quibbin?|Close|Its happiness is lost.|Crate the Quibbin|Leave it|')
    // The first focus is the safe answer, and the only one marked.
    expect(html.match(/<button[^>]*data-autofocus[^>]*>[^<]*/g)?.map((tag) => tag.replace(/^.*>/, ''))).toEqual(['Leave it'])
  })
})

describe('How to play (rule 15.10)', () => {
  const guide = (settings: WorldSettings): string => renderToStaticMarkup(createElement(GuidePanel, { settings, tips: { done: [], hidden: false } as never, onTips: noop, onClose: noop }))

  it('has the tables of animals, happiness and trees under their sections', () => {
    const html = guide(DEFAULT_SETTINGS)
    const order = ['>Animals</h3>', 'aria-label="Animals"', 'aria-label="Happiness"', '>Orchard</h3>', 'aria-label="Orchard trees"', '>Compost</h3>', '>Fences and gates</h3>'].map((part) => html.indexOf(part))
    expect(order[0]).toBeGreaterThan(0)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(html).toContain('Luck for its product')
  })

  it('is a list of topics to open; the first two stand open (ui.md rule 17.1)', () => {
    const topics = guide(DEFAULT_SETTINGS).match(/<details[^>]*><summary><h3>[^<]*/g) ?? []
    expect(topics.length).toBeGreaterThan(20)
    expect(topics.filter((topic) => topic.includes(' open=')).map((topic) => topic.replace(/^.*>/, ''))).toEqual(['Goal', 'The daily loop'])
  })

  it('leaves the luck column out with rarity off', () => {
    const html = guide({ ...DEFAULT_SETTINGS, rarity: 'off' })
    expect(html).toContain('aria-label="Happiness"')
    expect(html).not.toContain('Luck for its product')
  })
})
