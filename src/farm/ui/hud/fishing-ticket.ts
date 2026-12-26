// The ticket above the hotbar (specs/farm/pantry.md rule 7.12): the fishing game while it runs, then what came of it. Pure, but for the writer that
// sets the size of the rings each frame without React, as the clock writer does.
import { sellPrice } from '../../engine/index.ts'
import { DEFAULT_BINDINGS, keyLabel } from '../input/bindings.ts'
import { itemIcon } from '../panels/pantry-text.ts'
import type { Icon } from '../panels/pantry-text.ts'
import { stackName, withArticle } from '../panels/rarity-text.ts'
import { hitWindow, RIPPLE_MS, RIPPLES, turnAt } from '../session/fishing.ts'
import type { FishingGame, RippleMark } from '../session/fishing.ts'

/** CSS px: the ring at its touch, what it is wider a second before, and its limit. */
const RING_TOUCH_PX = 17
const RING_SPEED_PX = 34
const RING_MAX_PX = 48

const USE_KEY = keyLabel(DEFAULT_BINDINGS.use[0] ?? '')

export interface TicketField {
  place: number
  /** The ripple whose turn it is: its number box is straw. */ turn: boolean
  /** 'open': the number stands in the box; 'hit': a tick; 'miss': empty and dashed. */ mark: RippleMark
  /** The still band of the hit window. */ band: boolean
  /** Its circle is on the ticket; the writer sets the size. */ ring: boolean
  /** Atlas frame of the float or the lamp. */ art: string
  /** The word "Now" stands in the field. */ now: boolean
}

export interface TicketGame {
  kind: 'game'
  calm: boolean
  /** "1 of 3". */ count: string
  press: string
  key: string
  /** "as the ring meets the float". */ how: string
  /** For the live region; the same for the whole game. */ live: string
  fields: TicketField[]
}

export interface TicketStub {
  kind: 'stub'
  icon: Icon | null
  name: string
  text: string
  marks: RippleMark[]
  /** "Sells for 18 gold", "No fish". */ price: string
  live: string
}

export type Ticket = TicketGame | TicketStub

/** The ripple the count names: the first one also before its turn, the last one also after it. */
const countAt = (sinceBiteMs: number): number => Math.min(Math.max(turnAt(sinceBiteMs), 1), RIPPLES)

function fieldOf({ marks, sinceBiteMs, calm }: FishingGame, index: number): TicketField {
  const place = index + 1
  const mark = marks[index] ?? 'open'
  const lit = calm && mark === 'open' && Math.abs(sinceBiteMs - place * RIPPLE_MS) <= hitWindow(calm)
  const started = sinceBiteMs >= index * RIPPLE_MS
  return {
    place,
    turn: place === countAt(sinceBiteMs),
    mark,
    band: !calm && mark !== 'miss',
    ring: !calm && mark !== 'miss' && started,
    art: calm ? `fish.lamp.${lit ? 1 : 0}` : `fish.float.${mark === 'hit' ? 1 : 0}`,
    now: lit,
  }
}

function stubOf({ caught, hits, marks }: FishingGame): TicketStub {
  const shared = { kind: 'stub' as const, marks: [...marks] }
  const fish = caught?.fish ?? null
  if (caught === null || fish === null) {
    const [name, text] = ['It got away.', 'Cast again, or walk on.']
    return { ...shared, icon: null, name, text, price: 'No fish', live: `${name} ${text}` }
  }
  const { rarity } = caught
  const clean = hits === RIPPLES
  const text = `You caught ${withArticle(fish, rarity)}.`
  const name = clean ? 'Clean catch!' : stackName(fish, rarity)
  return { ...shared, icon: itemIcon(fish, rarity), name, text, price: `Sells for ${sellPrice(fish, rarity) ?? 0} gold`, live: `${name}${clean ? '' : '.'} ${text}` }
}

/** Null while there is nothing to show: from the cast to the bite the hint line speaks. */
export function fishingTicket(game: FishingGame | null): Ticket | null {
  if (game === null || game.phase === 'wait') return null
  if (game.phase === 'result') return stubOf(game)
  const how = game.calm ? 'when a lamp says Now' : 'as the ring meets the float'
  return {
    kind: 'game',
    calm: game.calm,
    count: `${countAt(game.sinceBiteMs)} of ${RIPPLES}`,
    press: 'Press',
    key: USE_KEY,
    how,
    live: `Press ${USE_KEY} ${how}: 1 of ${RIPPLES}`,
    fields: game.marks.map((_, i) => fieldOf(game, i)),
  }
}

/** True when both would draw the same, so React can keep the old one. */
export function sameTicket(a: Ticket | null, b: Ticket | null): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/** Rule 7.12c: the radius of each ring in CSS px, null where none is drawn. */
export function ringRadii(game: FishingGame | null): (number | null)[] {
  if (game === null || game.calm || game.phase === 'wait' || game.phase === 'result') return []
  return game.marks.map((mark, i) => {
    if (!fieldOf(game, i).ring) return null
    const left = mark === 'hit' ? 0 : Math.max(0, (i + 1) * RIPPLE_MS - game.sinceBiteMs) / RIPPLE_MS
    return Math.min(RING_MAX_PX, RING_TOUCH_PX + RING_SPEED_PX * left)
  })
}

/** What the writer needs of an SVG circle. */
export interface RingNode {
  setAttribute(name: string, value: string): void
}

export interface RingWriter {
  /** Called by the frame loop. */ write(radii: readonly (number | null)[]): void
  /** The circles by field, or null on unmount. The last radii are applied at once. */ attach(nodes: readonly (RingNode | null)[] | null): void
}

export function createRingWriter(): RingWriter {
  let nodes: readonly (RingNode | null)[] | null = null
  let radii: readonly (number | null)[] = []
  const flush = (): void => radii.forEach((radius, i) => {
    if (radius !== null) nodes?.[i]?.setAttribute('r', radius.toFixed(1))
  })
  return {
    write(next) {
      radii = next
      flush()
    },
    attach(next) {
      nodes = next
      flush()
    },
  }
}
