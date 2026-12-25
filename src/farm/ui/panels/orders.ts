// Text and numbers of the order board (specs/farm/almanac.md rules 3 and 9.1, pantry.md rules 7.13 and 8). Pure.
import { currentBoard, deliverStacks, ITEM_NAMES } from '../../engine/index.ts'
import type { FarmState, Order, OrderDoneEvent, OrderIndex } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { aboveCommonText } from './rarity-text.ts'
import type { StockPoint } from './stock-points.ts'

export interface OrderCard {
  index: OrderIndex
  /** "Deliver 7 Dewbulbs". */ goal: string
  /** "3 of 7". */ progressText: string
  /** 0..100, rounded down: a full bar means done. */ percent: number
  reward: number
  done: boolean
  /** Atlas frame of the card's icon. */ icon: string
  /** What the bag can deliver now, at most what is left; null when the card has no Deliver button. */ deliverable: number | null
  /** "with 1 epic": what one press takes above common (almanac.md rule 15.8); "" when all are common. */ deliverNote: string
  /** In the index: "2/6" or "Done". */ countText: string
  /** On the open order: a bold word and a short text each. */ facts: StockPoint[]
  /** "Deliver 4", or disabled with "None in your bag"; null when there is nothing to press. */ button: { text: string; disabled: boolean } | null
}

function goalText(order: Order): string {
  if (order.kind === 'tend') return `Tend animals ${timesText(order.amount)}`
  if (order.kind === 'make') return `Make ${goodsText(order.amount)} in machines`
  const verb = { deliver: 'Deliver', harvest: 'Harvest', bigDay: 'Ship', collect: 'Collect', catch: 'Catch' }[order.kind]
  return `${verb} ${amountText(order)}`
}

const timesText = (n: number): string => `${n} ${n === 1 ? 'time' : 'times'}`
const goodsText = (n: number): string => `${n} ${n === 1 ? 'good' : 'goods'}`

/** "7 Dewbulbs", "15 crops", "250 gold in one day", "animals tended 15 times", "15 animal products", "8 fish", "6 goods made in machines". */
function amountText(order: Order): string {
  switch (order.kind) {
    case 'deliver':
      return `${order.amount} ${ITEM_NAMES[order.crop]}s`
    case 'harvest':
      return `${order.amount} crops`
    case 'bigDay':
      return `${order.amount} gold in one day`
    case 'tend':
      return `animals tended ${timesText(order.amount)}`
    case 'collect':
      return `${order.amount} animal ${order.amount === 1 ? 'product' : 'products'}`
    case 'catch':
      return `${order.amount} fish`
    case 'make':
      return `${goodsText(order.amount)} made in machines`
  }
}

function iconOf(order: Order): string {
  if (order.kind === 'deliver') return `item.${order.crop}`
  return { harvest: 'icon.basket.1', bigDay: 'icon.gold', tend: 'mark.tend', collect: 'item.quibbinEgg', catch: 'item.siltwink', make: 'item.dewbulbCordial' }[order.kind]
}

const COUNTS: Readonly<Record<Exclude<Order['kind'], 'deliver'>, string>> = {
  harvest: 'each crop harvested',
  bigDay: 'the best day',
  tend: 'each animal tended',
  collect: 'each product collected',
  catch: 'each fish landed',
  make: 'each product taken out of a machine',
}

function factsOf(order: Order, deliverable: number | null): StockPoint[] {
  const pays = { word: 'Pays', text: `${order.reward} gold` }
  if (order.kind !== 'deliver') return [pays, { word: 'Counts', text: COUNTS[order.kind] }]
  return [pays, ...(deliverable === null ? [] : [{ word: 'In your bag', text: String(deliverable) }, { word: 'If unfinished', text: 'The bin price is paid back.' }])]
}

/** The sends of one press of Deliver: one `deliver` per slot used (rule 9.1b), lowest rarity first (rule 15.8), or [] when nothing can be delivered. */
export function deliverActions(state: FarmState, me: string, index: OrderIndex): Extract<LocalAction, { type: 'deliver' }>[] {
  return deliverStacks(state, me, index).map(({ slot, count }) => ({ type: 'deliver', order: index, slot, count }))
}

/** The orders of the season in board order, five to eight, or [] on a farm without orders. */
export function orderCards(state: FarmState, me: string): OrderCard[] {
  return currentBoard(state).map((order, i) => {
    const index = i as OrderIndex
    const progress = state.orders.progress[i] ?? 0
    const done = progress >= order.amount
    const count = `${progress} of ${order.amount}`
    const stacks = done || order.kind !== 'deliver' ? [] : deliverStacks(state, me, index)
    const deliverable = done || order.kind !== 'deliver' ? null : stacks.reduce((n, stack) => n + stack.count, 0)
    return {
      index,
      goal: goalText(order),
      progressText: order.kind === 'bigDay' ? `Best day: ${count}` : count,
      percent: Math.floor((progress * 100) / order.amount),
      reward: order.reward,
      done,
      icon: iconOf(order),
      deliverable,
      deliverNote: aboveCommonText(stacks),
      countText: done ? 'Done' : `${progress}/${order.amount}`,
      facts: factsOf(order, deliverable),
      button: deliverable === null ? null : { text: deliverable === 0 ? 'None in your bag' : `Deliver ${deliverable}`, disabled: deliverable === 0 },
    }
  })
}

/** Pantry.md rule 7.13c: the place in `cards` of the order that is open at first. */
export function openOrder(cards: readonly OrderCard[]): number {
  const ready = cards.findIndex((card) => card.deliverable !== null && card.deliverable > 0)
  return Math.max(0, ready >= 0 ? ready : cards.findIndex((card) => !card.done))
}

/** Today counts: "7 days left" on day 1 of 7, "Last day" on day 7. */
export function daysLeftText(state: FarmState): string {
  const left = state.settings.seasonDays - state.day + 1
  return left <= 1 ? 'Last day' : `${left} days left`
}

/** The notice of almanac.md rule 7.3. `board` is the one the order hung on; pass [] when it is gone, and the order is not named. */
export function orderDoneText(board: readonly Order[], event: Pick<OrderDoneEvent, 'order' | 'reward' | 'ribbon'>): string {
  const order = board[event.order]
  return `Order done${order === undefined ? '' : `: ${amountText(order)}`}. ${event.reward} gold${event.ribbon ? ' and the season ribbon' : ''}.`
}
