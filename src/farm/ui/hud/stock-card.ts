// The card about the pen the player faces (specs/farm/stock.md rule 15.4): its words and numbers, and where it stands. Pure.
import { fixtureAt, HAPPY_LUCK, HAPPY_MAX, ITEM_NAMES, SPECIES, tileIndex, TROUGH_MAX } from '../../engine/index.ts'
import type { Animal, FarmState, Pen, SpeciesDef, TileXY } from '../../engine/index.ts'
import { rarityFrame, rarityWord } from '../panels/rarity-text.ts'

export interface StockNext {
  kind: 'ready' | 'tended' | 'toTend'
  /** "Ready", "Epic", "Tended", "To tend". */ text: string
  /** Atlas frame. */ frame: string
  /** The rarity marker over the product, or null. */ marker: string | null
}

export interface StockRow {
  /** 1..3, in the order they moved in; the first number of the tend hint. */ place: number
  /** Atlas frame. */ frame: string
  word: string
  /** 0..100, also the length of the bar in percent. */ happiness: number
  next: StockNext
}

export interface StockTrough {
  /** Of TROUGH_CELLS. */ filled: number
  /** "Trough 6 of 15, 2 nights". */ text: string
  /** Not every animal can eat tonight. */ warn: boolean
}

export interface StockCard {
  name: string
  rows: StockRow[]
  trough: StockTrough | null
  likes: string | null
  /** The one line of an empty pen, or null. */ empty: string | null
}

const HAPPY_WORDS = ['Content', 'Happy', 'Thriving'] as const
export const UNHAPPY_WORD = 'Restless'

/** Where the word changes, on the bar. */
export const HAPPY_NOTCHES: readonly number[] = HAPPY_LUCK.map(({ from }) => from).filter((from) => from < HAPPY_MAX)
export const TROUGH_CELLS = TROUGH_MAX
export const TROUGH_GROUP = 3

/** Stock.md rule 4.5. */
export function happyWord(happiness: number): string {
  return HAPPY_WORDS[HAPPY_LUCK.filter(({ from }) => happiness >= from).length - 1] ?? UNHAPPY_WORD
}

/** "snowknot, brindlehusk". */
export function likesText({ eats }: SpeciesDef): string {
  return eats.map((crop) => ITEM_NAMES[crop].toLowerCase()).join(', ')
}

function nextOf({ product, tended }: Animal, species: SpeciesDef): StockNext {
  if (product !== null) {
    return { kind: 'ready', text: product === 'common' ? 'Ready' : rarityWord(product), frame: `item.${species.product}`, marker: rarityFrame(product) }
  }
  return tended ? { kind: 'tended', text: 'Tended', frame: 'icon.tick', marker: null } : { kind: 'toTend', text: 'To tend', frame: 'mark.tend', marker: null }
}

function troughOf({ trough, animals }: Pen, { servings }: SpeciesDef): StockTrough {
  const fed = Math.floor(trough / servings)
  const nights = Math.floor(fed / animals.length)
  const what = nights === 0 ? `feeds ${fed} of ${animals.length} tonight` : `${nights} ${nights === 1 ? 'night' : 'nights'}`
  return { filled: trough, text: `Trough ${trough} of ${TROUGH_MAX}, ${what}`, warn: nights === 0 }
}

/** Null when `target` is no pen tile, while asleep and under an open overlay. */
export function stockCard(state: FarmState, me: string, target: TileXY | null, overlayOpen: boolean): StockCard | null {
  if (target === null || overlayOpen || state.players[me]?.asleep !== false) return null
  const fixture = fixtureAt(state, tileIndex(target.x, target.y))
  if (fixture?.kind !== 'pen') return null
  const { pen } = fixture
  if (pen.species === null) return { name: 'Empty pen', rows: [], trough: null, likes: null, empty: 'Move in an animal from the shop.' }
  const species = SPECIES[pen.species]
  return {
    name: `${species.name} pen`,
    rows: pen.animals.map((animal, i) => ({
      place: i + 1,
      frame: `animal.${species.id}.0`,
      word: happyWord(animal.happiness),
      happiness: animal.happiness,
      next: nextOf(animal, species),
    })),
    trough: troughOf(pen, species),
    likes: `Likes ${likesText(species)}`,
    empty: null,
  }
}

/** CSS px of viewport width from which the card has its wide form. */
export const STOCK_CARD_MIN_WIDE = 900
/** `margin` is to the right and bottom edge. */
export const STOCK_CARD = { wide: { width: 308, margin: 16 }, narrow: { width: 206, margin: 8 } } as const
/** Free px between the card and the hotbar or the action line. */
export const STOCK_CARD_GAP = 8
/** Width of the action line under STOCK_CARD_MIN_WIDE. */
export const ACTION_LINE_MAX_NARROW = 352

/**
 * Rule 15.4f to h, in CSS px. `hotbarRight` is the right edge of the in-hand card or hotbar, whichever reaches further; `actionTop` the top of the
 * action line's place. Without room beside the hotbar the card stands above the action line.
 */
export function stockCardPlace(
  view: { width: number; height: number },
  hotbarRight: number,
  actionTop: number,
): { width: number; right: number; bottom: number; raised: boolean } {
  const { width, margin } = view.width >= STOCK_CARD_MIN_WIDE ? STOCK_CARD.wide : STOCK_CARD.narrow
  const raised = view.width - margin - width - hotbarRight < STOCK_CARD_GAP
  return { width, right: margin, bottom: raised ? view.height - actionTop + STOCK_CARD_GAP : margin, raised }
}
