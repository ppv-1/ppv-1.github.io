import { describe, expect, it, vi } from 'vitest'
import type * as constants from '../../engine/constants.ts'
import { advance, tileIndex } from '../../engine/index.ts'
import type { FarmState } from '../../engine/index.ts'
import { addPlayer, emptySlots, makeState, setSlot, slotsWith } from '../../engine/test-helpers.ts'
import { ANSWER_MS, BAG_NOTE, CHEST_START, chestReduce, chestView, openingFocus, stepTray } from './chest-sheet.ts'
import type { ChestAction, ChestStep, ChestUi } from './chest-sheet.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<typeof constants>()), STORAGE_ON: true }))

const TILE = { x: 4, y: 6 } // below spawn 0
const KEY = String(tileIndex(TILE.x, TILE.y))

function farm(): FarmState {
  const state = makeState()
  addPlayer(state, 'p1', { inventory: slotsWith({ 0: { item: 'hoe', count: 1 }, 9: { item: 'fibre', count: 40 }, 10: { item: 'dewbulb', count: 2, rarity: 'epic' } }) })
  state.chests[KEY] = emptySlots()
  return state
}
function run(state: FarmState, ui: ChestUi, ...actions: ChestAction[]): ChestStep {
  return actions.reduce<ChestStep>((step, action) => chestReduce(step.ui, action, state, 'p1', TILE), { ui, focus: null, send: null, close: false })
}
const PICK = { type: 'pick', side: 'bag', slot: 9 } as const
const PRESS = { type: 'press', nowMs: 1000 } as const
const SYNC = { type: 'sync', nowMs: 1100, running: true } as const

describe('chestReduce (clearing.md rule 10.4)', () => {
  it('a pick takes the whole stack and puts focus on the button; a press stores it and focus comes back', () => {
    const state = farm()
    const picked = run(state, CHEST_START, PICK)
    expect(picked.focus).toBe('button')
    expect(chestView(state, 'p1', TILE, picked.ui)?.bar).toEqual({
      text: null,
      picked: { frame: 'item.fibre', name: 'Fibre', rarity: 'common', where: '40 in your bag', max: 40, quantity: 40, button: 'Store 40' },
    })
    const pressed = run(state, picked.ui, PRESS)
    expect(pressed.send).toEqual({ type: 'store', to: 'chest', tx: 4, ty: 6, slot: 9, item: 'fibre', count: 40 })
    expect(run(state, pressed.ui, PRESS).send).toBeNull()
    if (pressed.send === null) throw new Error('no send')
    const events = advance(state, [{ ...pressed.send, t: state.time, playerId: 'p1' }], state.time + 10)
    expect(events.map((e) => e.type)).toContain('stored')
    // The farm may show the move before the event comes: that is not somebody else's change.
    const synced = run(state, pressed.ui, SYNC)
    expect(synced.ui).toBe(pressed.ui)
    expect(run(state, synced.ui, { type: 'stored' })).toMatchObject({ ui: CHEST_START, focus: { side: 'bag', slot: 9 }, close: false })
    expect(chestView(state, 'p1', TILE, CHEST_START)?.usedText).toBe('1 of 24 slots used')
  })

  it('takes a part from the chest, with the quantity held to the stack', () => {
    const state = farm()
    state.chests[KEY] = slotsWith({ 3: { item: 'wood', count: 12 } })
    const picked = run(state, CHEST_START, { type: 'pick', side: 'chest', slot: 3 }, { type: 'quantity', value: 99 })
    expect(picked.ui.quantity).toBe(12)
    const { ui, send } = run(state, picked.ui, { type: 'quantity', value: 5 }, PRESS)
    expect(send).toMatchObject({ to: 'bag', slot: 3, count: 5 })
    expect(chestView(state, 'p1', TILE, ui)?.bar.picked).toMatchObject({ where: '12 in the chest', button: 'Take 5' })
  })

  it('an empty slot does nothing, a tool only says why, and another stack moves the pick', () => {
    const state = farm()
    const { ui } = run(state, CHEST_START, PICK)
    expect(run(state, ui, { type: 'pick', side: 'chest', slot: 0 })).toEqual({ ui, focus: null, send: null, close: false })
    const tool = run(state, ui, { type: 'pick', side: 'bag', slot: 0 })
    expect(tool).toMatchObject({ focus: null, ui: { pick: { slot: 9 }, note: BAG_NOTE } })
    expect(run(state, tool.ui, { type: 'pick', side: 'bag', slot: 10 }).ui).toMatchObject({ pick: { slot: 10, rarity: 'epic' }, quantity: 2, note: null })
  })

  it('a refusal keeps the pick and the focus and shows its reason', () => {
    const state = farm()
    const { ui, focus } = run(state, CHEST_START, PICK, PRESS, { type: 'refused', reason: 'chestFull' })
    expect(focus).toBeNull()
    expect(chestView(state, 'p1', TILE, ui)?.bar).toMatchObject({ text: 'The chest is full.', picked: { quantity: 40 } })
    expect(run(state, ui, PRESS).send).not.toBeNull()
  })

  it('a move that gets no answer frees the button and says so', () => {
    const state = farm()
    const sent = run(state, CHEST_START, PICK, PRESS).ui
    expect(run(state, sent, { ...SYNC, nowMs: 1000 + ANSWER_MS - 1 }).ui).toBe(sent)
    const late = run(state, sent, { ...SYNC, nowMs: 1000 + ANSWER_MS })
    expect(late).toMatchObject({ focus: null, close: false, ui: { pick: { slot: 9 }, sentAt: null } })
    expect(chestView(state, 'p1', TILE, late.ui)?.bar.text).toBe('That did not go through. Try again.')
    expect(run(state, late.ui, SYNC).ui).toBe(late.ui)
    expect(run(state, late.ui, PRESS)).toMatchObject({ send: { slot: 9, count: 40 }, ui: { note: null } })
    // Actions are dropped while the session reconnects: no need to wait.
    expect(run(state, sent, { ...SYNC, running: false }).ui).toEqual(late.ui)
  })

  it('a move whose answer was lost but that did happen shows the changed stack', () => {
    const state = farm()
    const sent = run(state, CHEST_START, PICK, PRESS).ui
    setSlot(state, 'p1', 9, null)
    expect(run(state, sent, { ...SYNC, nowMs: 1000 + ANSWER_MS })).toMatchObject({ focus: { side: 'bag', slot: 9 }, ui: { pick: null, note: 'That stack has changed.', sentAt: null } })
  })

  it('Escape puts a pick back, then closes', () => {
    const state = farm()
    const back = run(state, CHEST_START, PICK, { type: 'escape' })
    expect(back).toEqual({ ui: CHEST_START, focus: { side: 'bag', slot: 9 }, send: null, close: false })
    expect(run(state, back.ui, { type: 'escape' }).close).toBe(true)
  })

  it("somebody else's change drops the pick, and a chest that is gone closes the sheet", () => {
    const state = farm()
    const { ui } = run(state, CHEST_START, PICK)
    expect(run(state, ui, SYNC).ui).toBe(ui)
    setSlot(state, 'p1', 9, { item: 'fibre', count: 39 })
    const changed = run(state, ui, SYNC)
    expect(changed).toMatchObject({ focus: { side: 'bag', slot: 9 }, close: false })
    expect(chestView(state, 'p1', TILE, changed.ui)?.bar).toEqual({ text: 'That stack has changed.', picked: null })
    delete state.chests[KEY]
    expect(run(state, ui, SYNC).close).toBe(true)
    expect(chestView(state, 'p1', TILE, ui)).toBeNull()
  })
})

describe('trays', () => {
  it('marks tools and the pick, and asks for a pick at first', () => {
    const state = farm()
    const view = chestView(state, 'p1', TILE, run(state, CHEST_START, PICK).ui)
    expect(view?.bag.filter((s) => s.locked).map((s) => s.slot)).toEqual([0])
    expect(view?.bag.filter((s) => s.picked).map((s) => s.slot)).toEqual([9])
    expect(view?.chest).toHaveLength(24)
    expect(view?.chest.some((s) => s.picked || s.selected)).toBe(false)
    expect(chestView(state, 'p1', TILE, CHEST_START)?.bar.text).toBe('Pick a stack to move it.')
  })

  it('opens on the first stack that can move', () => {
    const state = farm()
    expect(openingFocus(state, 'p1', TILE)).toEqual({ side: 'bag', slot: 9 })
    setSlot(state, 'p1', 9, null)
    setSlot(state, 'p1', 10, null)
    expect(openingFocus(state, 'p1', TILE)).toEqual({ side: 'chest', slot: 0 })
    state.chests[KEY] = slotsWith({ 5: { item: 'stone', count: 1 } })
    expect(openingFocus(state, 'p1', TILE)).toEqual({ side: 'chest', slot: 5 })
  })

  it('arrows cross between the trays in the same column and stop at the other edges', () => {
    expect(stepTray({ side: 'chest', slot: 19 }, 'down')).toEqual({ side: 'bag', slot: 3 })
    expect(stepTray({ side: 'bag', slot: 3 }, 'up')).toEqual({ side: 'chest', slot: 19 })
    expect(stepTray({ side: 'chest', slot: 3 }, 'down')).toEqual({ side: 'chest', slot: 11 })
    for (const [pos, direction] of [[{ side: 'chest', slot: 3 }, 'up'], [{ side: 'bag', slot: 19 }, 'down'], [{ side: 'bag', slot: 8 }, 'left'], [{ side: 'chest', slot: 23 }, 'right']] as const) {
      expect(stepTray(pos, direction)).toEqual(pos)
    }
  })
})
