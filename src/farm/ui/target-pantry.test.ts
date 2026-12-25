// Water, the rod and machines (pantry.md rules 3.5, 7.1, 7.2 and 7.11), with the switches on.
import { describe, expect, it, vi } from 'vitest'
import type { FarmState, ItemId, MachineLoad, RejectReason, TileXY } from '../engine/index.ts'
import { fillInventory, setEnergy, setSlot } from '../engine/test-helpers.ts'
import type { LocalAction } from '../protocol/session.ts'
import { hintFor, hintLines, LINE_OUT_TEXT } from './hud/hint.ts'
import { resolveCommand } from './input/dispatch.ts'
import { mouseClick } from './input/mouse.ts'
import { ACTION_REPEAT_MIN_MS, createRepeater } from './input/repeater.ts'
import type { HeldAction } from './input/repeater.ts'
import { refusalText, REJECT_MESSAGES, rejectText } from './messages.ts'
import { NAV_START, navReduce, pausesSolo } from './nav.ts'
import { liftPrompt } from './panels/lift-prompt.ts'
import { BELOW, HERE, keyOf, machineFarm, ME, pondFarm, WATER } from './session/test-pantry.ts'
import { stockFarm } from './session/test-stock.ts'
import { contextAction, reachTiles, useResult } from './target.ts'

vi.mock('../engine/constants.ts', async (original) => ({ ...(await original<object>()), FISHING_ON: true, MACHINES_ON: true }))

const BUSY: MachineLoad = { item: 'dewbulb', readyAt: 360 }
const DONE: MachineLoad = { item: 'dewbulb', readyAt: 0 }
const line = (state: FarmState, target: TileXY) => hintFor(state, ME, target, contextAction(state, ME, target), REJECT_MESSAGES)

describe('the rod at the water (rule 7.1)', () => {
  it('casts with use and with a left click, and shows it', () => {
    const state = pondFarm()
    const cast = { kind: 'send', action: { type: 'cast', tx: WATER.x, ty: WATER.y } }
    expect(resolveCommand(state, ME, { kind: 'use' }, null)).toEqual(cast)
    expect(mouseClick(state, ME, WATER, 0)).toEqual(cast)
    expect(line(state, WATER)).toBe('Space: Cast')
    expect(reachTiles(state, ME, WATER)).toEqual([WATER])
  })

  it('says why not', () => {
    const tired = pondFarm()
    setEnergy(tired, ME, 5)
    expect(line(tired, WATER)).toBe(REJECT_MESSAGES.noEnergy)
    const full = pondFarm()
    fillInventory(full, ME, { item: 'feedMix', count: 99 })
    expect(line(full, WATER)).toBe(REJECT_MESSAGES.inventoryFull)
    expect(line(stockFarm('withyRod'), BELOW)).toBe('Cast into a pond.')
    expect(refusalText({ intent: 'cast', reason: 'notWater' }, stockFarm('withyRod'), ME, BELOW)).toBe('Cast into a pond.')
  })

  it('waits for the tug while the line is out, and use does nothing', () => {
    const state = pondFarm()
    const me = state.players[ME]
    if (me === undefined) throw new Error('no player')
    me.line = { tx: WATER.x, ty: WATER.y, biteAt: 5000 }
    expect(line(state, WATER)).toBe('Wait for a tug. Walk away to pull in the line.')
    expect(hintLines(state, ME, WATER, 'none', REJECT_MESSAGES).hint).toBe(LINE_OUT_TEXT)
    expect(useResult(state, ME, WATER)).toEqual({ kind: 'none' })
  })
})

describe('machines as targets', () => {
  it('gives collect only when the load is done', () => {
    expect([null, BUSY, DONE].map((load) => contextAction(machineFarm('pulpPress', load), ME, BELOW))).toEqual(['none', 'none', 'collect'])
    expect(resolveCommand(machineFarm('pulpPress', DONE), ME, { kind: 'interact' }, null)).toEqual({ kind: 'send', action: { type: 'harvest', tx: BELOW.x, ty: BELOW.y } })
    expect(resolveCommand(machineFarm('pulpPress', BUSY), ME, { kind: 'interact' }, null)).toEqual({ kind: 'none' })
  })

  it('loads with an item, lifts an empty one at once and asks about a busy one', () => {
    const use = (load: MachineLoad | null, item: ItemId) => useResult(machineFarm('pulpPress', load, item), ME, BELOW)
    const sent = { kind: 'send', action: { type: 'useItem', tx: BELOW.x, ty: BELOW.y } }
    expect(use(null, 'dewbulb')).toEqual(sent)
    expect(use(null, 'hoe')).toEqual(sent)
    expect(use(DONE, 'hoe')).toEqual(sent)
    expect(use(BUSY, 'hoe')).toEqual({ kind: 'open', overlay: 'liftMachine', tile: BELOW })
    expect(liftPrompt(machineFarm('pulpPress', BUSY, 'hoe'), ME, BELOW)).toBeNull()
  })

  it('leaves the words to the card and keeps its sentence for the live region', () => {
    const state = machineFarm('pulpPress', BUSY)
    expect(hintLines(state, ME, BELOW, 'none', REJECT_MESSAGES)).toEqual({ hint: 'Pulp press: Ready at 12:00', second: '', note: '' })
    expect(line(stockFarm('emberBox'), BELOW)).toBe('Space: Place ember box')
  })

  it('has its own words for a refusal', () => {
    const text = (state: FarmState, intent: 'useItem' | 'harvest', reason: RejectReason) => refusalText({ intent, reason }, state, ME, BELOW)
    expect(text(machineFarm('pulpPress'), 'harvest', 'nothingToHarvest')).toBe('There is nothing to take out.')
    expect(text(machineFarm('pulpPress', BUSY), 'harvest', 'notReady')).toBe('Not done yet.')
    expect(text(machineFarm('sunRack', DONE), 'harvest', 'inventoryFull')).toBe('Your bag is full. The dried food stays here.')
    expect(text(machineFarm('pulpPress'), 'useItem', 'wrongItem')).toBe('This machine cannot use that.')
    expect(text(machineFarm('pulpPress', BUSY), 'useItem', 'machineBusy')).toBe('This machine is already full.')
    expect(text(machineFarm('pulpPress', DONE, 'hoe'), 'useItem', 'occupied')).toBe('Take out what is done first.')
    expect(text(stockFarm(), 'harvest', 'nothingToHarvest')).toBe(REJECT_MESSAGES.nothingToHarvest)
    expect(rejectText('cannotPlace', 'pulpPress')).toBe('A machine needs free soil.')
  })
})

describe('a held key (PP-AC-28)', () => {
  const NEXT: TileXY = { x: HERE.x + 1, y: BELOW.y }
  /** The press was at BELOW; then the pointer goes to NEXT while the key stays down. */
  function hold(action: HeldAction, state: FarmState): LocalAction[] {
    const sent: LocalAction[] = []
    const repeater = createRepeater((a) => sent.push(a))
    repeater.start(action, 0, state, ME, null)
    repeater.frame(ACTION_REPEAT_MIN_MS, state, ME, null)
    expect(sent).toEqual([])
    for (let i = 2; i < 6; i++) repeater.frame(i * ACTION_REPEAT_MIN_MS, state, ME, NEXT)
    return sent
  }
  const pair = (load: MachineLoad | null, item: ItemId, count = 1) => {
    const state = machineFarm('pulpPress', load, item, count)
    state.machines[keyOf(NEXT)] = { kind: 'pulpPress', load: load === null ? null : { ...load } }
    return state
  }

  it('loads and empties each machine passed once', () => {
    expect(hold('use', pair(null, 'dewbulb', 9))).toEqual([{ type: 'useItem', tx: NEXT.x, ty: NEXT.y }])
    expect(hold('interact', pair(DONE, 'hoe'))).toEqual([{ type: 'harvest', tx: NEXT.x, ty: NEXT.y }])
    expect(hold('interact', pair(BUSY, 'hoe'))).toEqual([])
  })

  it('never lifts or places one, and never casts', () => {
    expect(hold('use', pair(null, 'hoe'))).toEqual([])
    expect(hold('use', pair(BUSY, 'hoe'))).toEqual([])
    expect(hold('use', stockFarm('pulpPress', 5))).toEqual([])
    const pond = pondFarm()
    const sent: LocalAction[] = []
    const repeater = createRepeater((a) => sent.push(a))
    repeater.start('use', 0, pond, ME, HERE)
    repeater.frame(ACTION_REPEAT_MIN_MS, pond, ME, WATER)
    expect(sent).toEqual([])
  })
})

describe('the overlay liftMachine', () => {
  it('opens over the bare play screen, closes with Escape and does not pause', () => {
    const play = navReduce(NAV_START, { type: 'play' })
    const asks = navReduce(play, { type: 'open', overlay: 'liftMachine' })
    expect(asks.overlay).toBe('liftMachine')
    expect(pausesSolo(asks)).toBeNull()
    expect(navReduce(asks, { type: 'back' })).toEqual(play)
    expect(navReduce(NAV_START, { type: 'open', overlay: 'liftMachine' })).toBe(NAV_START)
  })
})

it('shows no selected tool as a thing to ship', () => {
  const state = pondFarm('hoe')
  setSlot(state, ME, 0, { item: 'withyRod', count: 1 })
  expect(line(state, { x: WATER.x, y: WATER.y - 1 })).not.toContain('Ship it')
})
