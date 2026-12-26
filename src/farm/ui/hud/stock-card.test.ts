import { describe, expect, it, vi } from 'vitest'
import { REJECT_MESSAGES } from '../messages.ts'
import { animal, BELOW, HERE, ME, penFarm } from '../session/test-stock.ts'
import { hudSnapshot, sameSnapshot } from './snapshot.ts'
import { happyWord, HAPPY_NOTCHES, stockCard, stockCardPlace } from './stock-card.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
}))

describe('stockCard (SK-AC-43)', () => {
  it('has a row for each animal, with its word, number and next step', () => {
    const state = penFarm('quibbin', [animal({ happiness: 78, product: 'common' }), animal({ happiness: 100, tended: true, product: 'epic' }), animal({ happiness: 29 })], 6)
    expect(stockCard(state, ME, BELOW, false)).toEqual({
      name: 'Quibbin pen',
      rows: [
        { place: 1, frame: 'animal.quibbin.0', word: 'Happy', happiness: 78, next: { kind: 'ready', text: 'Ready', frame: 'item.quibbinEgg', marker: null } },
        { place: 2, frame: 'animal.quibbin.0', word: 'Thriving', happiness: 100, next: { kind: 'ready', text: 'Epic', frame: 'item.quibbinEgg', marker: 'rarity.epic' } },
        { place: 3, frame: 'animal.quibbin.0', word: 'Restless', happiness: 29, next: { kind: 'toTend', text: 'To tend', frame: 'mark.tend', marker: null } },
      ],
      trough: { filled: 6, text: 'Trough 6 of 15, 2 nights', warn: false },
      likes: 'Likes snowknot, brindlehusk',
      empty: null,
    })
    state.pen.animals = [animal({ tended: true })]
    expect(stockCard(state, ME, BELOW, false)?.rows[0]?.next).toEqual({ kind: 'tended', text: 'Tended', frame: 'icon.tick', marker: null })
  })

  it('changes the word at 30, 70 and 100', () => {
    expect([0, 29, 30, 69, 70, 99, 100].map(happyWord)).toEqual(['Restless', 'Restless', 'Content', 'Content', 'Happy', 'Happy', 'Thriving'])
    expect(HAPPY_NOTCHES).toEqual([30, 70])
  })

  it('counts the nights of the trough and warns when tonight is short', () => {
    const trough = (servings: number, count: number) => stockCard(penFarm('fennock', Array.from({ length: count }, () => animal()), servings), ME, BELOW, false)?.trough
    expect(trough(5, 3)).toEqual({ filled: 5, text: 'Trough 5 of 15, feeds 2 of 3 tonight', warn: true })
    expect(trough(0, 1)).toEqual({ filled: 0, text: 'Trough 0 of 15, feeds 0 of 1 tonight', warn: true })
    expect(trough(3, 1)?.text).toBe('Trough 3 of 15, 1 night')
    expect(trough(15, 3)?.text).toBe('Trough 15 of 15, 2 nights')
  })

  it('has one line for an empty pen', () => {
    expect(stockCard(penFarm(null, [], 4), ME, BELOW, false)).toEqual({ name: 'Empty pen', rows: [], trough: null, likes: null, empty: 'Move in an animal from the shop.' })
  })

  it('shows on all 9 tiles, and never off the pen, under an overlay or asleep', () => {
    const state = penFarm('quibbin', [animal()])
    for (let i = 0; i < 9; i++) expect(stockCard(state, ME, { x: 9 + (i % 3), y: 10 + Math.floor(i / 3) }, false)).not.toBeNull()
    expect(stockCard(state, ME, HERE, false)).toBeNull()
    expect(stockCard(state, ME, null, false)).toBeNull()
    expect(stockCard(state, ME, BELOW, true)).toBeNull()
    Object.assign(state.players[ME] ?? {}, { asleep: true })
    expect(stockCard(state, ME, BELOW, false)).toBeNull()
  })

  it('is part of the snapshot, which changes with it', () => {
    const state = penFarm('quibbin', [animal()], 1)
    const shot = (overlay = false) => hudSnapshot(state, ME, BELOW, 'tend', REJECT_MESSAGES, false, overlay)
    const before = shot()
    expect(before.stock?.name).toBe('Quibbin pen')
    expect(sameSnapshot(before, shot())).toBe(true)
    expect(shot(true).stock).toBeNull()
    state.pen.trough = 2
    expect(sameSnapshot(before, shot())).toBe(false)
  })
})

describe('stockCardPlace (rules 15.4f to h)', () => {
  it('stands in the corner when there is room beside the hotbar', () => {
    expect(stockCardPlace({ width: 1280, height: 720 }, 948, 600)).toEqual({ width: 308, right: 16, bottom: 16, raised: false })
    expect(stockCardPlace({ width: 800, height: 700 }, 578, 580)).toEqual({ width: 206, right: 8, bottom: 8, raised: false })
  })

  it('rises above the action line when it would come closer than 8 px', () => {
    expect(stockCardPlace({ width: 1280, height: 720 }, 949, 600)).toEqual({ width: 308, right: 16, bottom: 128, raised: true })
    expect(stockCardPlace({ width: 1000, height: 720 }, 800, 600)).toMatchObject({ width: 308, raised: true })
    expect(stockCardPlace({ width: 700, height: 700 }, 530, 580)).toEqual({ width: 206, right: 8, bottom: 128, raised: true })
  })
})
