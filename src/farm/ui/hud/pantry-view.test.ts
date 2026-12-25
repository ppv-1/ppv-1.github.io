// The fishing ticket, its stub and the machine card, read from their markup (specs/farm/pantry.md rules 7.2 and 7.12). Rings that move, the place
// of the card, keys and focus need a real browser.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { addPlayer, makeState } from '../../engine/test-helpers.ts'
import { REJECT_MESSAGES } from '../messages.ts'
import type { FishingGame } from '../session/fishing.ts'
import { createClockWriter } from './clock-writer.ts'
import { fishingTicket } from './fishing-ticket.ts'
import { Hud } from './Hud.tsx'
import type { HudProps } from './Hud.tsx'
import type { MachineCard } from './machine-card.ts'
import { hudSnapshot } from './snapshot.ts'
import type { HudSnapshot } from './snapshot.ts'

const noop = (): void => undefined

function hud(props: Partial<HudProps>, fields: Partial<HudSnapshot> = {}): string {
  const state = makeState()
  addPlayer(state, 'me')
  const snapshot = { ...hudSnapshot(state, 'me', null, 'none', REJECT_MESSAGES, false), ...fields }
  return renderToStaticMarkup(createElement(Hud, { snapshot, clock: createClockWriter(), toast: null, onSelectSlot: noop, ...props }))
}

const game = (over: Partial<FishingGame> = {}): FishingGame => ({ phase: 'play', sinceBiteMs: 2000, marks: ['hit', 'open', 'open'], hits: 1, calm: false, caught: null, ...over })
const ticketOf = (over?: Partial<FishingGame>, props: Partial<HudProps> = {}): string => hud({ ticket: fishingTicket(game(over)), ...props })
const count = (html: string, part: string): number => html.split(part).length - 1
const LINE = /<div class="tw-card hud-action([^"]*)" aria-live="polite">(.*?)<\/div>/

describe('fishing ticket (rule 7.12)', () => {
  it('shows a tick, the straw box of the ring whose turn it is, and a number', () => {
    const html = ticketOf()
    expect(html.match(/hud-mark hud-mark-[a-z -]+/g)).toEqual(['hud-mark hud-mark-hit', 'hud-mark hud-mark-open hud-mark-turn', 'hud-mark hud-mark-open'])
    expect(html).toContain('2 of 3')
    // Ring 3 sets off at the touch of ring 2.
    expect(count(html, 'class="hud-ring"') + count(html, 'hud-ring-met"')).toBe(3)
    expect(count(html, 'hud-ring-met"')).toBe(1)
  })

  it('a miss takes ring and band away and leaves an empty box', () => {
    const html = ticketOf({ marks: ['miss', 'hit', 'open'], sinceBiteMs: 2400 })
    expect(html).toContain('hud-mark-miss"></span>')
    expect(count(html, 'hud-band')).toBe(2)
  })

  it('with reduced motion there is no ring and one word', () => {
    const html = ticketOf({ calm: true, marks: ['hit', 'open', 'open'], sinceBiteMs: 1800 })
    expect(html).not.toMatch(/hud-ring|hud-band/)
    expect(count(html, '>Now</b>')).toBe(1)
    expect(html).toContain('when a lamp says Now')
  })

  it('takes the place of the hint line, which goes on speaking', () => {
    const [, classes, words] = LINE.exec(ticketOf()) ?? []
    expect(classes).toBe(' hud-action-spoken hud-action-out')
    expect(words).toContain('Press Space as the ring meets the float: 1 of 3')
    // A toast is still seen.
    expect(LINE.exec(ticketOf({}, { toast: 'Ada caught an epic Wickfin.' }))?.[1]).toBe('')
  })

  it('is hidden under an overlay and has nothing to focus', () => {
    expect(ticketOf({}, { overlayOpen: true })).not.toContain('hud-ticket')
    const html = ticketOf()
    expect(html.slice(html.indexOf('hud-ticket'), html.indexOf('hud-strip'))).not.toMatch(/<button|tabindex/)
  })

  it('ends as a stub with the catch, or without a picture', () => {
    const caught = ticketOf({ phase: 'result', marks: ['hit', 'hit', 'miss'], hits: 2, caught: { fish: 'siltwink', rarity: 'rare' } })
    expect(caught).toContain('Rare Siltwink</b><span>You caught a rare Siltwink.')
    expect(caught).toContain('Sells for 18 gold')
    const away = ticketOf({ phase: 'result', marks: ['miss', 'miss', 'miss'], hits: 0, caught: { fish: null, rarity: 'common' } })
    const stub = away.slice(away.indexOf('hud-stub'), away.indexOf('hud-strip'))
    expect(stub).toContain('No fish')
    expect(stub).not.toContain('pnl-icon')
  })
})

describe('machine card (rule 7.2)', () => {
  const card = (over: Partial<MachineCard> = {}): MachineCard => ({
    name: 'Pulp press',
    run: { from: { frame: 'item.dewbulb', marker: null }, to: { frame: 'item.dewbulbCordial', marker: null }, percent: 46 },
    key: null,
    text: 'Ready at 14:20',
    warn: false,
    live: 'Pulp press: Ready at 14:20',
    question: null,
    anchor: { view: { width: 1280, height: 720 }, tile: { left: 600, top: 300, width: 48, height: 48 }, farmer: { left: 600, top: 350, width: 48, height: 72 }, artPx: 3 },
    ...over,
  })
  const shown = (over?: Partial<MachineCard>, props: Partial<HudProps> = {}): string => {
    const machine = card(over)
    return hud(props, { machine, hint: machine.live })
  }
  const part = (html: string): string => html.slice(html.indexOf('hud-machine"'))

  it('has the name, the run with its bar, and the text, and takes no focus', () => {
    const html = part(shown())
    expect(html).toContain('Pulp press</b>')
    expect(html).toContain('width:46%')
    expect(html).toContain('Ready at 14:20')
    expect(html).not.toMatch(/<button|role="dialog"/)
    expect(LINE.exec(shown())?.[1]).toBe(' hud-action-spoken')
  })

  it('draws a key as a cap and a full bag as a warning', () => {
    expect(part(shown({ run: null, key: 'E', text: 'Take' }))).toMatch(/<kbd class="tw-kbd">E<\/kbd> <span>Take/)
    expect(part(shown({ warn: true, text: 'Your bag is full. The cordial stays here.' }))).toContain('hud-machine-text tw-warn')
  })

  it('waits for its place, and hides under an overlay unless it asks', () => {
    expect(shown({ anchor: null })).not.toContain('hud-machine"')
    expect(shown({}, { overlayOpen: true })).not.toContain('hud-machine"')
    const asks = part(shown({ run: null, question: { leave: 'Leave it', lift: 'Lift it' } }, { overlayOpen: true }))
    expect(asks).toContain('role="dialog"')
    expect(asks.match(/<button[^>]*>[^<]*/g)?.map((tag) => tag.replace(/^.*>/, ''))).toEqual(['Leave it', 'Lift it'])
  })
})
