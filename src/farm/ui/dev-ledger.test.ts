// The DEV handle and the solo session with the Ledger switches on (specs/farm/ledger.md).
import { describe, expect, it, vi } from 'vitest'
import { fromSave } from '../engine/index.ts'
import { devFarm } from './dev-seed.ts'
import type { DevFarm } from './dev-seed.ts'
import { createDevHandle } from './dev.ts'
import type { Probe } from './session/probe.ts'
import { createSoloSession } from './session/solo.ts'
import { memoryStore } from './session/test-store.ts'

vi.mock('../engine/constants.ts', async (original) => ({ ...(await original<object>()), SKILLS_ON: true, LOG_ON: true, YEAR_GOALS_ON: true }))

const PLAYER = 'e'.repeat(32)

function open(options: DevFarm) {
  const save = devFarm(options, PLAYER, 'Bo')
  if (save === null) throw new Error('refused')
  expect(fromSave(save)).not.toBeNull()
  const session = createSoloSession({ playerId: PLAYER, name: 'Bo', save, store: memoryStore(), nowMs: 0 })
  session.frame(100)
  const probe: Probe = { screen: 'play', overlay: null, session, renderer: null, camera: null, target: null }
  return { session, handle: createDevHandle(probe) }
}

describe('devFarm with the ledger', () => {
  it('sets XP, the log, goals, stamps, colours and the tallies of the year', () => {
    const { handle } = open({
      year: 2,
      skills: { field: 300 },
      log: [{ item: 'dewbulb', count: 4 }, { item: 'dewbulb', count: 1, rarity: 'rare' }],
      stamps: 3,
      house: 'meadow',
      coat: 'rust',
      goalSize: 2,
      goalProgress: [-1, 2],
      thisYear: { planted: 30 },
    })
    expect(handle.state).toMatchObject({ year: 2, stamps: 3, house: 'meadow', skills: { field: 300, stock: 0 }, log: [{ item: 'dewbulb', count: 4 }, { item: 'dewbulb', count: 1, rarity: 'rare' }], goals: { size: 2 } })
    expect(handle.player).toMatchObject({ coat: 'rust', energy: 154, thisYear: { planted: 30 } })
    const goals = handle.goals ?? []
    expect(goals).toHaveLength(5)
    expect((goals[0]?.amount ?? 0) - (goals[0]?.progress ?? 0)).toBe(1)
    expect(goals[1]?.progress).toBe(2)
    expect(handle.switches).toMatchObject({ skills: true, log: true, yearGoals: true })
  })

  it('has no goals with orders off', () => {
    expect(open({ orders: 'off', moveSpeed: 'fast' }).handle.goals).toEqual([])
  })

  it('jumps to the last day of the year, whose night ends it', () => {
    const { session, handle } = open({})
    expect(handle.lastDayOfYear()).toBe(true)
    expect(handle.clock).toMatchObject({ year: 1, season: 'winter', day: 7 })
    expect(handle.skipNight()).toBe(true)
    const ended = session.frame(200).find((event) => event.type === 'dayEnded')
    expect(ended?.type === 'dayEnded' && ended.yearEnd).toMatchObject({ year: 1, size: 1 })
    expect(handle.clock).toMatchObject({ year: 2, season: 'spring', day: 1 })
    // The summary holds the pause, and the year recap after it too.
    expect(session.isPaused()).toBe(true)
    expect(handle.lastDayOfYear()).toBe(false)
  })
})

describe('the solo session', () => {
  it('paints the house and changes the coat, and says no below the stamps', () => {
    const { session } = open({ stamps: 3 })
    session.send({ type: 'paintHouse', colour: 'meadow' })
    session.send({ type: 'wearCoat', colour: 'rust' })
    expect(session.frame(200).map((event) => event.type)).toEqual(['housePainted'])
    expect(session.state()).toMatchObject({ house: 'meadow', stamps: 3 })
    expect(session.state().players[PLAYER]?.coat).toBe('rust')
    session.send({ type: 'paintHouse', colour: 'peach' })
    expect(session.frame(300)).toMatchObject([{ type: 'rejected', intent: 'paintHouse', reason: 'colourLocked' }])
  })
})
