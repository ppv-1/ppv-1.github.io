// The books of the Ledger update with every switch on (specs/farm/ledger.md rule 8), read from their markup. Keys, focus and sizes are checked
// in a browser; the texts have tests beside their models.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FarmState, YearEnd } from '../../engine/index.ts'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { bookPages } from './book.ts'
import { LedgerBook } from './LedgerBook.tsx'
import { PausePanel } from './PausePanel.tsx'
import type { DaySummary } from './summarize.ts'
import { SummaryPanel } from './SummaryPanel.tsx'
import { YearEndPanel } from './YearEndPanel.tsx'

vi.mock('../../engine/constants.ts', async (original) => {
  const real = await original<Record<string, unknown>>()
  return { ...real, ...Object.fromEntries(Object.keys(real).filter((name) => name.endsWith('_ON')).map((name) => [name, true])) }
})

const noop = (): void => undefined
const ME = 'me'
const text = (html: string): string => html.replace(/<[^>]*>/g, '|').replace(/\|[\s|]*/g, '|')

function farm(over: Partial<FarmState> = {}): FarmState {
  const state = { ...makeState({ year: 2 }), ...over }
  addPlayer(state, ME, { name: 'Ada' })
  return state
}

function book(state: FarmState, chapter: string, kind: 'house' | 'coat' = 'house'): string {
  const page = bookPages().findIndex((p) => p.chapter === chapter)
  return renderToStaticMarkup(createElement(LedgerBook, { state, me: ME, place: { page, kind }, onPlace: noop, onSend: noop, onClose: noop }))
}

describe('the ledger (rule 8.1)', () => {
  it('is a dialog with seven tabs, one of them open, focused first and the last in the Tab order', () => {
    const html = book(farm(), 'skills')
    expect(html).toContain('aria-label="Farm ledger"')
    const tabs = html.match(/<button[^>]*role="tab"[^>]*>/g) ?? []
    expect(tabs).toHaveLength(7)
    expect(tabs.filter((tab) => tab.includes('aria-selected="true"') && tab.includes('tabindex="0"') && tab.includes('data-autofocus'))).toHaveLength(1)
    expect(html.indexOf('Skill lines')).toBeLessThan(html.indexOf('>Close<'))
    expect(html.indexOf('>Close<')).toBeLessThan(html.indexOf('role="tablist"'))
  })

  it('the lists of the left pages are one Tab stop', () => {
    for (const [chapter, css, rows] of [['skills', 'pnl-skill', 4], ['crops', 'pnl-log-row', 16]] as const) {
      const found = book(farm(), chapter).match(new RegExp(`<button[^>]*class="${css}[ "][^>]*>`, 'g')) ?? []
      expect(found).toHaveLength(rows)
      expect(found.filter((row) => row.includes('tabindex="0"'))).toHaveLength(1)
    }
  })
})

describe('the log (rule 8.3)', () => {
  it('a booked entry has its frame, count and price, the others the dashed one', () => {
    const html = book(farm({ log: [{ item: 'dewbulb', count: 96 }, { item: 'dewbulb', rarity: 'epic', count: 6 }] }), 'crops')
    expect(html.match(/pnl-ring"/g)).toHaveLength(2)
    expect(html.match(/pnl-ring-empty"/g)).toHaveLength(3)
    expect(text(html)).toMatch(/\|Common\|96\|50 gold each\|Rare\|none yet\|Epic\|6\|/)
  })

  it('a blank keeps its name to itself', () => {
    const html = book(farm(), 'crops')
    expect(html).not.toContain('Dewbulb')
    expect(html).toContain('pnl-mount-blank')
  })
})

describe('the Year chapter (rule 8.4)', () => {
  it('has twenty places, six radios with the locked ones marked, and a refused button with its reason', () => {
    const html = book(farm({ stamps: 7 }), 'year')
    expect(html.slice(html.indexOf('<ol'), html.indexOf('</ol>')).match(/<li/g)).toHaveLength(20)
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? []
    expect(radios).toHaveLength(6)
    expect(radios.filter((radio) => radio.includes('aria-disabled="true"'))).toHaveLength(3)
    // 7 stamps opened 2, 3, 5 and 7; what is still locked has its own look.
    expect(html.match(/pnl-stamp-opens/g)).toHaveLength(4)
    expect(html.match(/pnl-stamp-locked/g)).toHaveLength(6)
    expect(html).toMatch(/The house has this colour now\.<\/span><button[^>]*aria-disabled="true"[^>]*>Paint the house</)
  })

  it('My coat takes the same place', () => {
    const html = book(farm({ stamps: 7 }), 'year', 'coat')
    expect(html).toContain('Wear this coat')
    expect(html).not.toContain('Paint the house')
  })

  it('a farm with orders off has neither stamps nor pickers (LG-AC-41)', () => {
    const state = farm()
    const html = book({ ...state, settings: { ...state.settings, orders: 'off' } }, 'year')
    expect(text(html)).toContain('|No goals on this farm.|')
    expect(text(html)).toContain('|Close|This farm plays without season orders, so it earns no stamps, house colours or coats.|')
    expect(html).not.toMatch(/type="radio"|<ol/)
  })
})

describe('the books that open by themselves (rules 8.6 and 8.7)', () => {
  const summary: DaySummary = {
    hungryText: '2 animals went hungry. Fill the trough.', lines: [], total: 0, machinesText: null, orderLines: [], recap: null, seasonRecap: null, paidBack: 0, forced: false, passedOut: [],
    dateLabel: 'Spring 3, year 1', seasonNote: null, lastDayNote: null, weatherNote: null, witheredCount: 0, day: 3, buttonText: 'Start Spring 3', goalLines: [], skillUps: [], yearEnd: null,
  }
  const night = (over: Partial<DaySummary>): string => renderToStaticMarkup(createElement(SummaryPanel, { summary: { ...summary, ...over }, ripeNote: null, state: farm(), onStart: noop }))

  it('the summary has today\'s lines on the left, what is new on the right and the button last', () => {
    expect(text(night({}))).toBe('|The day is over|2 animals went hungry. Fill the trough.|Shipped|Nothing was shipped today.|Earned|0 gold|Written down tonight|Nothing new tonight.|Next morning: |Spring 3, year 1|Start Spring 3|')
    expect(night({})).not.toMatch(/role="tab"|>Close</)
  })

  it('a level gained shows its planted row', () => {
    const html = night({ skillUps: [{ line: 'workshop', level: 2 }] })
    expect(text(html)).toContain('|Workshop is now level 2|')
    expect(html).toContain('pnl-beds')
  })

  it('the year goals finished that night stand first on the right (rule 8.6)', () => {
    expect(text(night({ goalLines: ['Year goal done: ship 12 Flarecurls.'], skillUps: [{ line: 'workshop', level: 2 }] }))).toContain('|Written down tonight|Year goal done: ship 12 Flarecurls.|Workshop is now level 2|')
    expect(text(night({ goalLines: ['Year goal done: ship 12 Flarecurls.'] }))).not.toContain('Nothing new tonight.')
  })

  it('the year recap ends with its button', () => {
    const state = farm({ stamps: 1 })
    const end: YearEnd = { year: 1, size: 1, progress: [0, 0, 0, 0, 25_000], tallies: [] }
    const html = renderToStaticMarkup(createElement(YearEndPanel, { end, state, coop: false, onStart: noop }))
    expect(text(html)).toContain('|Year 1 is over|')
    expect(html.match(/pnl-goal-done/g)).toHaveLength(1)
    // The skills stand on the left, so four players' standings fit on the right.
    expect(text(html)).toMatch(/\|Field\|Level 0 of 5\|.*\|The year in numbers\|/)
    expect(text(html)).toMatch(/\|Start Spring 1\|$/)
  })
})

it('the pause sheet offers the ledger only when it can open', () => {
  const props = { mode: 'solo', save: { text: '', warn: false }, settings: farm().settings, onResume: noop, onControls: noop, onGuide: noop, onQuit: noop, onClose: noop } as const
  expect(renderToStaticMarkup(createElement(PausePanel, props))).not.toContain('Farm ledger')
  expect(text(renderToStaticMarkup(createElement(PausePanel, { ...props, onLedger: noop })))).toContain('|How to play|Farm ledger|Controls|')
})
