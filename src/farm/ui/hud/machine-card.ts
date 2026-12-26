// The card beside the machine the player faces (specs/farm/pantry.md rule 7.2): its words, the question before a busy one is lifted, and where it stands. Pure.
import {
  canUseItem,
  DAY_LENGTH_MINUTES,
  DAY_START_MINUTE,
  farmMinute,
  HOURS_PER_DAY,
  inReach,
  isStepping,
  ITEM_NAMES,
  MACHINES,
  machineAt,
  machineMinutes,
  machineState,
  MINUTES_PER_HOUR,
  productOf,
  rarityOf,
  selectedItem,
  tileIndex,
  validateIntent,
} from '../../engine/index.ts'
import type { FarmState, Machine, MachineId, Player, ProductId, RawId, Rarity, RejectReason, TileXY } from '../../engine/index.ts'
import { artPos, TILE_PX } from '../camera.ts'
import type { CameraView } from '../camera.ts'
import { DEFAULT_BINDINGS, keyLabel } from '../input/bindings.ts'
import { itemIcon, MACHINE_WORDS, staysText, takesText } from '../panels/pantry-text.ts'
import type { Icon } from '../panels/pantry-text.ts'
import { stackName } from '../panels/rarity-text.ts'

const USE_KEY = keyLabel(DEFAULT_BINDINGS.use[0] ?? '')
const INTERACT_KEY = keyLabel(DEFAULT_BINDINGS.interact[0] ?? '')
const DAY_MINUTES = HOURS_PER_DAY * MINUTES_PER_HOUR
const PERCENT = 100

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** Where things are on the screen, in CSS px from the upper left corner of the canvas. */
export interface CardAnchor {
  view: { width: number; height: number }
  tile: Rect
  farmer: Rect
  /** CSS px of one art px. */ artPx: number
}

export interface MachineCard {
  name: string
  /** The raw item, how far it is in percent, and the product; null without a load to show. */ run: { from: Icon; to: Icon; percent: number } | null
  /** Null: plain text. */ key: string | null
  text: string
  /** Draw the text with the warning mark. */ warn: boolean
  /** One sentence for the hint line's live region. */ live: string
  /** The two buttons when the card asks. */ question: { leave: string; lift: string } | null
  /** Set by the frame loop; null until then. */ anchor: CardAnchor | null
}

/** "at 14:20", "tomorrow at 08:00", "by morning" for what is done between the end of today and 06:00. */
export function readyText(state: FarmState, readyAt: number): string {
  const now = farmMinute(state)
  const inDay = readyAt - Math.floor(now / DAY_MINUTES) * DAY_MINUTES
  if (inDay >= DAY_LENGTH_MINUTES && inDay <= DAY_MINUTES) return 'by morning'
  const minute = (DAY_START_MINUTE + inDay) % DAY_MINUTES
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${inDay > DAY_MINUTES ? 'tomorrow ' : ''}at ${two(Math.floor(minute / MINUTES_PER_HOUR))}:${two(minute % MINUTES_PER_HOUR)}`
}

function card(name: string, key: string | null, text: string, over: Partial<MachineCard> = {}): MachineCard {
  return { name, run: null, key, text, warn: false, live: `${name}: ${key === null ? '' : `${key}: `}${text}`, question: null, anchor: null, ...over }
}

function runOf(raw: RawId, product: ProductId, rarity: Rarity, percent: number): MachineCard['run'] {
  return { from: itemIcon(raw, rarity), to: itemIcon(product, rarity), percent }
}

/** Whole per cent of the kind's minutes that have passed. */
function percentOf(state: FarmState, kind: MachineId, readyAt: number): number {
  // shortcut: a load put in before tonight's level counts with the new time, so its bar may jump a few percent; `readyAt` stays right.
  const minutes = machineMinutes(state, kind)
  return Math.min(PERCENT, Math.max(0, Math.floor(((minutes - (readyAt - farmMinute(state))) * PERCENT) / minutes)))
}

function describe(state: FarmState, me: string, tile: TileXY, { kind, load }: Machine, messages: Readonly<Record<RejectReason, string>>): MachineCard {
  const { name } = MACHINES[kind]
  const stack = selectedItem(state, me)
  const product = load === null ? null : productOf(kind, load.item)
  if (load !== null && product !== null && machineState(state, { kind, load }) === 'done') {
    const title = stackName(product, rarityOf(load))
    const refused = validateIntent(state, { type: 'harvest', t: state.time, playerId: me, tx: tile.x, ty: tile.y })
    return refused === 'inventoryFull' ? card(title, null, staysText(kind, product), { warn: true }) : card(title, INTERACT_KEY, 'Take')
  }
  const run = load === null || product === null ? null : runOf(load.item, product, rarityOf(load), percentOf(state, kind, load.readyAt))
  if (stack?.item === 'hoe') {
    const refused = canUseItem(state, me, tile.x, tile.y)
    return refused === null ? card(name, USE_KEY, 'Lift', { run }) : card(name, null, messages[refused], { run, warn: true })
  }
  if (load !== null) return card(name, null, `Ready ${readyText(state, load.readyAt)}`, { run })
  const makes = stack === null ? null : productOf(kind, stack.item)
  if (stack === null || makes === null) return card(name, null, `Takes ${takesText(kind)}`)
  const ready = readyText(state, farmMinute(state) + machineMinutes(state, kind))
  // `productOf` answers for raw items only.
  return card(name, USE_KEY, `${MACHINE_WORDS[kind].verb} 1, ready ${ready}`, { run: runOf(stack.item as RawId, makes, rarityOf(stack), 0) })
}

/** The card for the target; null when it is no machine in reach, between two tiles, while asleep or fishing, and under an open overlay. */
export function machineCard(
  state: FarmState,
  me: string,
  target: TileXY | null,
  overlayOpen: boolean,
  messages: Readonly<Record<RejectReason, string>>,
): MachineCard | null {
  const player = state.players[me]
  if (target === null || overlayOpen || player === undefined || player.asleep || player.line !== null || isStepping(player)) return null
  const machine = inReach(state, me, target.x, target.y) ? machineAt(state, tileIndex(target.x, target.y)) : null
  return machine === null ? null : describe(state, me, target, machine, messages)
}

/** Rule 7.2e: null when there is nothing to ask, also when the engine would refuse: then the refusal must show. */
export function machineQuestion(state: FarmState, me: string, tile: TileXY | null): MachineCard | null {
  if (tile === null || selectedItem(state, me)?.item !== 'hoe') return null
  const machine = machineAt(state, tileIndex(tile.x, tile.y))
  if (machine === null || machine.load === null || machineState(state, machine) !== 'busy' || canUseItem(state, me, tile.x, tile.y) !== null) return null
  const name = `Lift the busy ${MACHINE_WORDS[machine.kind].short}?`
  const text = `The ${ITEM_NAMES[machine.load.item]} comes too. Only time is lost.`
  return card(name, null, text, { live: `${name} ${text}`, question: { leave: 'Leave it', lift: 'Lift it' } })
}

/** Free px between the card and the window's edge. */
export const CARD_MARGIN_PX = 12
/** Free px between the card and the machine's tile. */
export const CARD_GAP_PX = 8
/** Above the machine the card stands this many art px higher still. */
const CARD_LIFT_ART_PX = 8
/** CSS px; narrow under STOCK_CARD_MIN_WIDE of window width, as for the stock card. */
export const MACHINE_CARD_WIDTH = { wide: { min: 184, max: 244 }, narrow: { min: 168, max: 212 } } as const
/** The player's picture, from the middle of its lower edge. */
const FARMER_ART = { width: 16, height: 24 } as const

/** `perCssPx` is the number of canvas px in one CSS px. */
export function cardAnchor(camera: CameraView, perCssPx: number, tile: TileXY, player: Pick<Player, 'x' | 'y'>): CardAnchor {
  const artPx = camera.zoom / perCssPx
  const rect = (x: number, y: number, width: number, height: number): Rect => ({
    left: x * artPx - camera.offsetX / perCssPx,
    top: y * artPx - camera.offsetY / perCssPx,
    width: width * artPx,
    height: height * artPx,
  })
  return {
    view: { width: camera.widthPx / perCssPx, height: camera.heightPx / perCssPx },
    tile: rect(tile.x * TILE_PX, tile.y * TILE_PX, TILE_PX, TILE_PX),
    farmer: rect(artPos(player.x) - FARMER_ART.width / 2, artPos(player.y) - FARMER_ART.height, FARMER_ART.width, FARMER_ART.height),
    artPx,
  }
}

export type CardSide = 'above' | 'below' | 'right' | 'left'

export interface CardPlace {
  side: CardSide
  left: number
  top: number
  /** The middle of the tail, from the card's left edge above and below, from its top edge at the sides. */ tail: number
}

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(value, high))

const meets = (a: Rect, b: Rect): boolean => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

/** Rule 7.2c: the first of above, below, right and left that fits, else right. `avoid` is the status strip and the hotbar. */
export function placeCard({ width, height }: { width: number; height: number }, anchor: CardAnchor, avoid: readonly Rect[]): CardPlace {
  const { view, tile, farmer, artPx } = anchor
  const middle = { x: tile.left + tile.width / 2, y: tile.top + tile.height / 2 }
  const x = (left: number): number => clamp(left, CARD_MARGIN_PX, view.width - CARD_MARGIN_PX - width)
  const y = (top: number): number => clamp(top, CARD_MARGIN_PX, view.height - CARD_MARGIN_PX - height)
  const centred = x(middle.x - width / 2)
  const place = (side: CardSide, left: number, top: number): CardPlace => ({ side, left, top, tail: side === 'above' || side === 'below' ? middle.x - left : middle.y - top })
  /** Beside the machine, moved up or down into the window and off the strip and the hotbar. */
  const beside = (side: CardSide, left: number): CardPlace => {
    let top = y(middle.y - height / 2)
    for (const rect of avoid) {
      if (meets({ left, top, width, height }, rect)) top = rect.top < view.height / 2 ? rect.top + rect.height + CARD_GAP_PX : rect.top - CARD_GAP_PX - height
    }
    return place(side, left, top)
  }
  // The head of a farmer beside the machine is higher than the usual gap.
  const lowerEdge = tile.top - CARD_LIFT_ART_PX * artPx - CARD_GAP_PX
  const roof = farmer.top + farmer.height > tile.top ? Math.min(lowerEdge, farmer.top) : lowerEdge
  const right = beside('right', tile.left + tile.width + CARD_GAP_PX)
  const places = [
    place('above', centred, roof - height),
    place('below', centred, tile.top + tile.height + CARD_GAP_PX),
    right,
    beside('left', tile.left - CARD_GAP_PX - width),
  ]
  const fits = ({ left, top }: CardPlace): boolean =>
    x(left) === left && y(top) === top && ![farmer, ...avoid].some((rect) => meets({ left, top, width, height }, rect))
  return places.find(fits) ?? { ...right, left: x(right.left) }
}
