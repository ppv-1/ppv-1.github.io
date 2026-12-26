// almanac.md rule 6 (AL-AC-17): who did what, counted when it happens, handed out at the day's end.
import { describe, expect, it } from 'vitest'
import { MAX_TALLY, TICK_MS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance } from './farm.ts'
import { toSave } from './save.ts'
import {
  addAbsent,
  addPlayer,
  eventsOfType,
  makeState,
  playerOf,
  setCrop,
  setPlot,
  setSelectedSlot,
  setSlot,
} from './test-helpers.ts'
import { sealTallies } from './tallies.ts'
import type { FarmState, GameEvent, Intent, Tally } from './types.ts'

const CAN = 1
const SEED = 2
const BAG = 3
const NONE: Tally = { earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0, cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }
const HOME = { x: 10, y: 10 }
const AT_BIN = { x: 21, y: 5 }
const AT_BOARD = { x: 15, y: 5 }

function run(state: FarmState, ...intents: Intent[]): GameEvent[] {
  return advance(state, intents.map((i) => ({ ...i, t: state.time })), state.time + TICK_MS)
}

function night(state: FarmState): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, true, events)
  return events
}

function expectBoth(state: FarmState, id: string, expected: Partial<Tally>): void {
  const player = playerOf(state, id)
  expect(player.today).toEqual({ ...NONE, ...expected })
  expect(player.thisSeason).toEqual({ ...NONE, ...expected })
}

describe('counting (rule 6.1 and 6.2)', () => {
  it('counts a tilled, watered and planted tile for the player who did it, in both tallies', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: HOME })
    addPlayer(state, 'p2', { tile: { x: 12, y: 12 } })
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 })
    setSelectedSlot(state, 'p1', CAN)
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 })
    setSelectedSlot(state, 'p1', SEED)
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 })
    expectBoth(state, 'p1', { tilled: 1, watered: 1, planted: 1 })
    expectBoth(state, 'p2', {})
  })

  it('does not count a refused action, or clearing a withered crop', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: HOME })
    setCrop(state, 11, 10, { kind: 'dewbulb', withered: true })
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 }) // clears
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 3, ty: 3 }) // out of reach
    expectBoth(state, 'p1', {})
  })

  it('counts every produce item of a harvest, the bonus too', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: HOME })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 }, true)
    const events = run(state, { type: 'harvest', t: 0, playerId: 'p1', tx: 11, ty: 10 })
    const harvested = eventsOfType(events, 'harvested')[0]
    expect(harvested?.count).toBeGreaterThan(0)
    expectBoth(state, 'p1', { harvested: harvested?.count })
  })

  it('counts every tile of a wide action, and a rare sale at its own price', () => {
    const state = makeState()
    state.upgrades.hoe = 2
    addPlayer(state, 'p1', { tile: HOME, facing: 'right' })
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 })
    expectBoth(state, 'p1', { tilled: 3 })
    addPlayer(state, 'p2', { tile: AT_BIN })
    setSlot(state, 'p2', BAG, { item: 'dewbulb', count: 2, rarity: 'epic' })
    const events = run(state, { type: 'ship', t: 0, playerId: 'p2', slot: BAG, count: 2 })
    const value = eventsOfType(events, 'shipped')[0]?.value ?? 0
    expect(value).toBeGreaterThan(100) // 2 common dewbulbs
    expectBoth(state, 'p2', { earned: value })
  })

  it('counts the sell value of shipped and delivered produce for the one who did it, and no order reward', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: AT_BIN })
    addPlayer(state, 'p2', { tile: AT_BOARD })
    setSlot(state, 'p1', BAG, { item: 'dewbulb', count: 4 })
    setSlot(state, 'p2', BAG, { item: 'dewbulb', count: 7 })
    run(state, { type: 'ship', t: 0, playerId: 'p1', slot: BAG, count: 4 })
    expectBoth(state, 'p1', { earned: 200 })
    const goldBefore = state.gold
    const events = run(state, { type: 'deliver', t: 0, playerId: 'p2', order: 1, slot: BAG, count: 7 })
    expect(eventsOfType(events, 'orderDone')).toHaveLength(1)
    expect(state.gold - goldBefore).toBeGreaterThan(350) // the reward is paid to the farm
    expectBoth(state, 'p2', { earned: 350 })
  })

  it('stops at MAX_TALLY', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: HOME, today: { tilled: MAX_TALLY }, thisSeason: { tilled: MAX_TALLY } })
    run(state, { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 })
    expect(playerOf(state, 'p1').today.tilled).toBe(MAX_TALLY)
  })
})

describe('the rows of a night (rule 6.3)', () => {
  it('gives one row per player, ascending id, then zeroes today but keeps the season', () => {
    const state = makeState()
    addPlayer(state, 'zed', { name: 'Zed', today: { earned: 50, harvested: 2 }, thisSeason: { earned: 90, harvested: 5 } })
    addPlayer(state, 'ana', { name: 'Ana' })
    const dayEnded = eventsOfType(night(state), 'dayEnded')[0]
    expect(dayEnded?.tallies).toEqual([
      { playerId: 'ana', name: 'Ana', ...NONE },
      { playerId: 'zed', name: 'Zed', ...NONE, earned: 50, harvested: 2 },
    ])
    expect(dayEnded?.seasonTallies).toBeNull()
    expect(playerOf(state, 'zed').today).toEqual(NONE)
    expect(playerOf(state, 'zed').thisSeason).toEqual({ ...NONE, earned: 90, harvested: 5 })
  })

  it('has a row for a player who left after doing something, none for one who left idle, and zeroes both', () => {
    const state = makeState()
    addPlayer(state, 'ana')
    addAbsent(state, 'bo', { name: 'Bo', today: { ...NONE, watered: 3 }, thisSeason: { ...NONE, watered: 3 } })
    addAbsent(state, 'cy', { name: 'Cy' })
    const dayEnded = eventsOfType(night(state), 'dayEnded')[0]
    expect(dayEnded?.tallies.map((r) => r.playerId)).toEqual(['ana', 'bo'])
    expect(dayEnded?.tallies[1]).toEqual({ playerId: 'bo', name: 'Bo', ...NONE, watered: 3 })
    expect(state.absent.bo?.today).toEqual(NONE)
    expect(state.absent.bo?.thisSeason).toEqual({ ...NONE, watered: 3 })
  })

  it('gives the season rows on the last day of the season, then zeroes the season, absent records too', () => {
    const state = makeState({ day: 7 })
    addPlayer(state, 'ana', { today: { ...NONE, earned: 10 }, thisSeason: { ...NONE, earned: 60 } })
    addAbsent(state, 'bo', { name: 'Bo', thisSeason: { ...NONE, tilled: 4 } })
    addAbsent(state, 'cy', { name: 'Cy' })
    const dayEnded = eventsOfType(night(state), 'dayEnded')[0]
    expect(dayEnded?.tallies.map((r) => r.playerId)).toEqual(['ana'])
    expect(dayEnded?.seasonTallies).toEqual([
      { playerId: 'ana', name: 'ana', ...NONE, earned: 60 },
      { playerId: 'bo', name: 'Bo', ...NONE, tilled: 4 },
    ])
    expect(playerOf(state, 'ana').thisSeason).toEqual(NONE)
    expect(state.absent.bo?.thisSeason).toEqual(NONE)
  })

  it('carries a tally through leaving and joining, and restarts at zero on the next day', () => {
    const state = makeState()
    addPlayer(state, 'ana', { tile: HOME })
    run(state, { type: 'useItem', t: 0, playerId: 'ana', tx: 11, ty: 10 })
    run(state, { type: 'leave', t: 0, playerId: 'ana' })
    run(state, { type: 'join', t: 0, playerId: 'ana', name: 'Ana', record: null })
    expectBoth(state, 'ana', { tilled: 1 })
    setPlot(state, 1, 1)
    expect(eventsOfType(night(state), 'dayEnded')[0]?.tallies[0]).toMatchObject({ playerId: 'ana', tilled: 1 })
    expect(eventsOfType(night(state), 'dayEnded')[0]?.tallies[0]).toMatchObject({ playerId: 'ana', tilled: 0 })
  })
})

describe('objects cleared (clearing.md rule 4.10, CL-AC-28)', () => {
  it('fills the day row, makes an absent player no idler, resets with the day and stays in the season', () => {
    const state = makeState()
    addPlayer(state, 'ana', { today: { cleared: 3 }, thisSeason: { cleared: 5 } })
    addAbsent(state, 'bo', { today: { ...NONE, cleared: 1 }, thisSeason: { ...NONE, cleared: 1 } })
    expect(eventsOfType(night(state), 'dayEnded')[0]?.tallies).toEqual([
      { playerId: 'ana', name: 'ana', ...NONE, cleared: 3 },
      { playerId: 'bo', name: 'bo', ...NONE, cleared: 1 },
    ])
    expect(playerOf(state, 'ana')).toMatchObject({ today: NONE, thisSeason: { ...NONE, cleared: 5 } })
  })
})

describe('a save for a client (rule 6.4)', () => {
  it('shows the tallies of the last morning and leaves the farm alone', () => {
    const state = makeState()
    addPlayer(state, 'ana', { today: { ...NONE, earned: 30, tilled: 2 }, thisSeason: { ...NONE, earned: 80, tilled: 5, planted: 1 } })
    addAbsent(state, 'bo', { today: { ...NONE, watered: 4 }, thisSeason: { ...NONE, watered: 4 } })
    const sealed = sealTallies(toSave(state))
    expect(sealed.players.map((p) => [p.id, p.today, p.thisSeason])).toEqual([
      ['ana', NONE, { ...NONE, earned: 50, tilled: 3, planted: 1 }],
      ['bo', NONE, NONE],
    ])
    expect(playerOf(state, 'ana').today.earned).toBe(30)
    expect(state.absent.bo?.today.watered).toBe(4)
  })
})
