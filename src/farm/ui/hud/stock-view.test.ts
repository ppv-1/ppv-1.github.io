// The stock card and the two-key action line, read from their markup (specs/farm/stock.md rules 15.3 and 15.4). Its place needs a real layout
// and is checked in a browser by `playtest/farm-pens.mjs`.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import { createClockWriter } from './clock-writer.ts'
import { Hud } from './Hud.tsx'
import type { HudProps } from './Hud.tsx'
import { hudSnapshot } from './snapshot.ts'
import type { HudSnapshot } from './snapshot.ts'
import type { StockCard } from './stock-card.ts'

const noop = (): void => undefined

function hud(fields: Partial<HudSnapshot>, props: Partial<HudProps> = {}): string {
  const state = makeState()
  addPlayer(state, 'me')
  const snapshot = { ...hudSnapshot(state, 'me', null, 'none', REJECT_MESSAGES, false), ...fields }
  return renderToStaticMarkup(createElement(Hud, { snapshot, clock: createClockWriter(), toast: null, onSelectSlot: noop, ...props }))
}

const PEN: StockCard = {
  name: 'Fennock pen',
  rows: [
    { place: 1, frame: 'animal.fennock.0', word: 'Happy', happiness: 78, next: { kind: 'ready', text: 'Rare', frame: 'item.fennockFloss', marker: 'rarity.rare' } },
    { place: 2, frame: 'animal.fennock.0', word: 'Content', happiness: 58, next: { kind: 'tended', text: 'Tended', frame: 'icon.tick', marker: null } },
    { place: 3, frame: 'animal.fennock.0', word: 'Restless', happiness: 22, next: { kind: 'toTend', text: 'To tend', frame: 'mark.tend', marker: null } },
  ],
  trough: { filled: 5, text: 'Trough 5 of 15, feeds 2 of 3 tonight', warn: true },
  likes: 'Likes dewbulb, snowknot',
  empty: null,
}

describe('stock card', () => {
  it('lists the animals in order, then the trough, then what they like', () => {
    const html = hud({ stock: PEN })
    const order = ['Fennock pen</span>', '<b>Happy</b> <span class="tw-num">78', 'Rare', '<b>Content</b>', 'Tended', '<b>Restless</b>', 'To tend', 'Trough 5 of 15', 'Likes dewbulb'].map((text) => html.indexOf(text))
    expect(order[0]).toBeGreaterThan(0)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('fills one cell for each serving and warns in words', () => {
    const html = hud({ stock: PEN })
    const cells = html.slice(html.indexOf('hud-stock-cells')).match(/<i[ >][^/]*<\/i>|<i><\/i>/g) ?? []
    expect(cells).toHaveLength(15)
    expect(cells.filter((cell) => cell.includes('hud-cell-on'))).toHaveLength(5)
    expect(html).toContain('<span class="tw-warn tw-num">Trough 5 of 15, feeds 2 of 3 tonight</span>')
  })

  it('has nothing to focus', () => {
    const html = hud({ stock: PEN })
    expect(html.slice(html.indexOf('hud-stock"'))).not.toMatch(/<button|tabindex/)
  })

  it('says one thing about an empty pen', () => {
    const html = hud({ stock: { name: 'Empty pen', rows: [], trough: null, likes: null, empty: 'Move in an animal from the shop.' } })
    expect(html).toContain('<p>Move in an animal from the shop.</p></div>')
    expect(html).not.toContain('hud-stock-trough')
  })

  it('is gone without a pen and under an overlay', () => {
    expect(hud({ stock: null })).not.toContain('hud-stock')
    expect(hud({ stock: PEN }, { overlayOpen: true })).not.toContain('hud-stock')
  })
})

describe('action line', () => {
  const keys = (html: string): string[] => (html.match(/<kbd[^>]*>[^<]*/g) ?? []).map((kbd) => kbd.replace(/^.*>/, ''))

  it('shows E, then Space, when both work', () => {
    const html = hud({ hint: 'E: Tend the Quibbin (2 of 3)', hintSecond: 'Space: Add 8 feed mix' })
    expect(keys(html)).toEqual(['E', 'Space'])
    expect(html).toContain('Add 8 feed mix')
  })

  it('shows one key without a second, and the note of a plot as plain text', () => {
    const html = hud({ hint: 'Dewbulb: watered, 2 days to ripe', hintSecond: '', hintNote: 'Rich compost' })
    expect(keys(html)).toEqual([])
    expect(html).toContain('hud-action-note">Rich compost<')
    expect(keys(hud({ hint: 'E: Collect' }))).toEqual(['E'])
  })

  it('gives its place to a toast', () => {
    const html = hud({ hint: 'E: Collect', hintSecond: 'Space: Add 8 feed mix' }, { toast: 'The trough is full.' })
    expect(keys(html)).toEqual([])
    expect(html).toContain('The trough is full.')
  })
})
