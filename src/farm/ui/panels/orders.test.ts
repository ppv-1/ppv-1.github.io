import { describe, expect, it } from 'vitest'
import { advance, currentBoard, TICK_MS } from '../../engine/index.ts'
import { addPlayer, eventsOfType, makeState, setSlot } from '../../engine/test-helpers.ts'
import { daysLeftText, deliverActions, orderCards, orderDoneText } from './orders.ts'

/** Spring of seed 1: 5 sunpod, 7 dewbulb, 10 dewbulb, 15 harvests, 250 gold (almanac.md rule 3.10). */
function farm(progress = [0, 0, 0, 0, 0]) {
  const state = makeState()
  addPlayer(state, 'p1', { tile: { x: 16, y: 5 }, facing: 'up' })
  state.orders.progress = progress
  return state
}

describe('orderCards (almanac.md rule 9.1)', () => {
  it('gives goal, progress, reward and icon of the five orders', () => {
    const cards = orderCards(farm([0, 3, 0, 4, 120]), 'p1')
    expect(cards.map((c) => c.goal)).toEqual(['Deliver 5 Sunpods', 'Deliver 7 Dewbulbs', 'Deliver 10 Dewbulbs', 'Harvest 15 crops', 'Ship 250 gold in one day'])
    expect(cards.map((c) => c.progressText)).toEqual(['0 of 5', '3 of 7', '0 of 10', '4 of 15', 'Best day: 120 of 250'])
    expect(cards.map((c) => c.reward)).toEqual([225, 525, 875, 150, 100])
    expect(cards.map((c) => c.deliverable)).toEqual([0, 0, 0, null, null])
    expect(cards[1]).toMatchObject({ icon: 'item.dewbulb', done: false, percent: 42 })
  })

  it('offers what the bag holds, at most what is left, and nothing on a finished order', () => {
    const state = farm([0, 3, 10, 0, 0])
    setSlot(state, 'p1', 3, { item: 'dewbulb', count: 2 })
    expect(orderCards(state, 'p1')[1]?.deliverable).toBe(2)
    setSlot(state, 'p1', 5, { item: 'dewbulb', count: 9 })
    expect(orderCards(state, 'p1')[1]?.deliverable).toBe(4)
    expect(orderCards(state, 'p1')[2]).toMatchObject({ done: true, deliverable: null, percent: 100 })
  })

  it('is empty when orders are off', () => {
    const state = makeState({ settings: { orders: 'off' } })
    addPlayer(state, 'p1')
    expect(orderCards(state, 'p1')).toEqual([])
  })
})

describe('deliverActions (almanac.md rule 9.1b)', () => {
  it('sends one deliver per slot used, and the engine accepts them all', () => {
    const state = farm()
    setSlot(state, 'p1', 3, { item: 'dewbulb', count: 2 })
    setSlot(state, 'p1', 5, { item: 'dewbulb', count: 99 })
    setSlot(state, 'p1', 6, { item: 'dewbulb', count: 5 })
    const actions = deliverActions(state, 'p1', 1)
    expect(actions).toEqual([
      { type: 'deliver', order: 1, slot: 3, count: 2 },
      { type: 'deliver', order: 1, slot: 5, count: 5 },
    ])
    const events = advance(state, actions.map((a) => ({ ...a, t: state.time, playerId: 'p1' })), state.time + TICK_MS)
    expect(eventsOfType(events, 'rejected')).toEqual([])
    expect(state.orders.progress[1]).toBe(7)
    expect(deliverActions(state, 'p1', 1)).toEqual([])
    expect(deliverActions(state, 'p1', 3)).toEqual([])
  })
})

describe('rarity on the board (almanac.md rule 15.8)', () => {
  it('delivers the lowest rarity first and says what it takes above common', () => {
    const state = farm()
    setSlot(state, 'p1', 3, { item: 'dewbulb', count: 1, rarity: 'epic' })
    setSlot(state, 'p1', 4, { item: 'dewbulb', count: 6 })
    setSlot(state, 'p1', 5, { item: 'dewbulb', count: 1, rarity: 'rare' })
    expect(deliverActions(state, 'p1', 1)).toEqual([
      { type: 'deliver', order: 1, slot: 4, count: 6 },
      { type: 'deliver', order: 1, slot: 5, count: 1 },
    ])
    expect(orderCards(state, 'p1')[1]).toMatchObject({ deliverable: 7, deliverNote: 'with 1 rare' })
    setSlot(state, 'p1', 4, { item: 'dewbulb', count: 5 })
    expect(orderCards(state, 'p1')[1]).toMatchObject({ deliverable: 7, deliverNote: 'with 1 epic, 1 rare' })
  })

  it('has no note for common stacks', () => {
    const state = farm()
    setSlot(state, 'p1', 3, { item: 'dewbulb', count: 2 })
    expect(orderCards(state, 'p1')[1]?.deliverNote).toBe('')
  })
})

describe('board texts', () => {
  it('counts today in the days left', () => {
    expect(daysLeftText(makeState({ day: 1 }))).toBe('7 days left')
    expect(daysLeftText(makeState({ day: 6 }))).toBe('2 days left')
    expect(daysLeftText(makeState({ day: 7 }))).toBe('Last day')
    expect(daysLeftText(makeState({ day: 7, settings: { seasonDays: 14 } }))).toBe('8 days left')
  })

  it('announces a finished order as almanac.md rule 7.3 words it', () => {
    const board = currentBoard(farm())
    const event = { order: 1 as const, reward: 525, ribbon: false }
    expect(orderDoneText(board, event)).toBe('Order done: 7 Dewbulbs. 525 gold.')
    expect(orderDoneText(board, { ...event, ribbon: true })).toBe('Order done: 7 Dewbulbs. 525 gold and the season ribbon.')
    expect(orderDoneText(board, { order: 3, reward: 150, ribbon: false })).toBe('Order done: 15 crops. 150 gold.')
    expect(orderDoneText(board, { order: 4, reward: 100, ribbon: false })).toBe('Order done: 250 gold in one day. 100 gold.')
  })

  it('does not name the order without its board', () => {
    expect(orderDoneText([], { order: 1, reward: 525, ribbon: false })).toBe('Order done. 525 gold.')
  })
})
