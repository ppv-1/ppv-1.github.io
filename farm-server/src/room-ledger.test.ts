// The Ledger update through a real room (specs/farm/ledger.md rules 1, 4, 6 and 10): colours, goals and levels of the shared farm reach every
// player, and the room refuses a colour the farm has not earned. The features are switched on here whatever the release switches say.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, SEASONS, currentGoals, fromSave, maxEnergy, tileIndex, yearGoalsOf } from '../../src/farm/engine/index.ts'
import type { FarmSave, GameEvent } from '../../src/farm/engine/index.ts'
import { ACCOUNT_PROTOCOL_VERSION, ERR, PROTOCOL_VERSION, RATE_LIMIT_MESSAGES, buildFarmState } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, act, collectEvents, createOptions, failure, joinOptions, makeSave, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'

vi.mock('../../src/farm/engine/constants.ts', async (original) => ({ ...(await original<object>()), SKILLS_ON: true, LOG_ON: true, YEAR_GOALS_ON: true }))

const h = new Harness()
beforeAll(() => h.start(), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

const CAN_SLOT = 1
const WORK_GOAL = 3
/** A starts on (4, 5) and B on (6, 5); each has a tilled tile in front. */
const PLOTS = [{ tx: 4, ty: 6 }, { tx: 6, ty: 6 }] as const

async function twoPlayers(save: FarmSave): Promise<{ a: FarmRoomClient; b: FarmRoomClient; aEvents: GameEvent[]; bEvents: GameEvent[] }> {
  const a = await h.create(1, createOptions(1, 'Host', save))
  await waitForPlayer(a, 1)
  const b = await h.join(a.roomId, 2)
  await waitForPlayer(b, 1)
  await waitForPlayer(a, 2)
  return { a, b, aEvents: collectEvents(a), bEvents: collectEvents(b) }
}

const refusals = (events: GameEvent[]): GameEvent[] => events.filter((e) => e.type === 'rejected')
const coats = (room: FarmRoomClient) => [1, 2].map((n) => buildFarmState(room.state).players[pkey(n)]?.coat)

describe('house colours and coats through the room (LG-AC-26)', () => {
  it('a painted house and a worn coat reach the other player, and a colour that is not earned is refused for its sender only', async () => {
    const { a, b, aEvents, bEvents } = await twoPlayers({ ...makeSave(pkey(1)), stamps: 3 })
    act(a, 1, { type: 'paintHouse', colour: 'meadow' })
    act(a, 2, { type: 'wearCoat', colour: 'rust' })
    await waitFor('both colours on B', () => buildFarmState(b.state).house === 'meadow' && coats(b)[0] === 'rust')
    expect(coats(b)).toEqual(['rust', 'own'])
    const painted = { type: 'housePainted', playerId: pkey(1), colour: 'meadow' }
    for (const events of [aEvents, bEvents]) {
      const paints = () => events.filter((e) => e.type === 'housePainted')
      await waitFor('housePainted', () => paints().length > 0)
      expect(paints()).toMatchObject([painted])
    }

    act(b, 1, { type: 'paintHouse', colour: 'pond' })
    act(b, 2, { type: 'wearCoat', colour: 'spruce' })
    await waitFor('both refused', () => refusals(bEvents).length === 2)
    expect(refusals(bEvents)).toMatchObject([
      { playerId: pkey(2), intent: 'paintHouse', reason: 'colourLocked' },
      { playerId: pkey(2), intent: 'wearCoat', reason: 'colourLocked' },
    ])
    await waitFor('both acked on A', () => a.state.players.get(pkey(2))?.lastSeq === 2)
    expect(refusals(aEvents)).toEqual([])
    expect([buildFarmState(a.state).house, a.state.stamps, coats(a)]).toEqual(['meadow', 3, ['rust', 'own']])
  }, TEST_TIMEOUT_MS)

  it('both intents count for the rate limit, and one with an unknown colour never reaches the engine', async () => {
    const { a, b, aEvents } = await twoPlayers({ ...makeSave(pkey(1)), stamps: 3 })
    act(a, 1, { type: 'paintHouse', colour: 'rust' })
    act(a, 2, { type: 'wearCoat', colour: 'meadow' })
    for (let seq = 3; seq <= RATE_LIMIT_MESSAGES; seq++) act(a, seq, seq % 2 === 0 ? { type: 'wearCoat', colour: 'own' } : { type: 'paintHouse', colour: 'plain' })
    act(a, RATE_LIMIT_MESSAGES + 1, { type: 'paintHouse', colour: 'meadow' })
    act(a, RATE_LIMIT_MESSAGES + 2, { type: 'wearCoat', colour: 'rust' })
    await waitFor('the last ack', () => b.state.players.get(pkey(1))?.lastSeq === RATE_LIMIT_MESSAGES + 2)
    await sleep(200)
    expect(aEvents.filter((e) => e.type === 'housePainted')).toHaveLength((RATE_LIMIT_MESSAGES - 2) / 2)
    expect(refusals(aEvents)).toEqual([])
    expect([buildFarmState(b.state).house, coats(b)]).toEqual(['plain', ['own', 'own']])
  }, TEST_TIMEOUT_MS)

  it('refuses a page of the version before this update', async () => {
    const a = await h.create(1)
    for (const v of [PROTOCOL_VERSION - 2, ACCOUNT_PROTOCOL_VERSION - 2]) {
      expect((await failure(h.join(a.roomId, 2, { ...joinOptions(2), v }))).code).toBe(ERR.version)
    }
  }, TEST_TIMEOUT_MS)
})

describe('the last night of the year through the room (LG-AC-26)', () => {
  it('a goal that two players finish together gives one stamp, and both get the same level-up and year end', async () => {
    let seed = 1
    const goalOf = (s: number) => yearGoalsOf(s, 1, 1, DEFAULT_SETTINGS)[WORK_GOAL]
    for (let goal = goalOf(seed); goal?.kind !== 'work' || goal.field !== 'watered'; goal = goalOf(seed)) seed += 1
    const goal = goalOf(seed)?.amount ?? 0
    const plots = Object.fromEntries(PLOTS.map(({ tx, ty }) => [String(tileIndex(tx, ty)), { watered: false, crop: null }]))
    const save: FarmSave = {
      ...makeSave(pkey(1)),
      seed,
      season: 'winter',
      day: DEFAULT_SETTINGS.seasonDays,
      plots,
      // One watered tile short for each player: of the goal, and of level 1 of the water line.
      goals: { size: 1, progress: [0, 0, 0, goal - PLOTS.length, 0] },
      skills: { field: 0, stock: 0, water: 100 - PLOTS.length, workshop: 0 },
    }
    expect(fromSave(save)).not.toBeNull()
    const { a, b, aEvents, bEvents } = await twoPlayers(save)
    expect(currentGoals(buildFarmState(b.state))[WORK_GOAL]).toMatchObject({ field: 'watered', amount: goal })
    for (const [room, plot] of [[a, PLOTS[0]], [b, PLOTS[1]]] as const) {
      act(room, 1, { type: 'selectSlot', slot: CAN_SLOT })
      act(room, 2, { type: 'useItem', ...plot })
    }
    await waitFor('both tiles watered', () => aEvents.filter((e) => e.type === 'watered').length === PLOTS.length)
    // Nothing counts before the night (rule 1.6).
    expect([a.state.stamps, a.state.goalProgress[WORK_GOAL], a.state.skills[2]]).toEqual([0, goal - PLOTS.length, 100 - PLOTS.length])

    act(b, 3, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 4, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 5, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('B on (5,5)', () => b.state.players.get(pkey(2))?.x === 5500)
    act(a, 3, { type: 'sleep' })
    act(b, 6, { type: 'sleep' })
    await waitFor('spring', () => [a, b].every((room) => room.state.year === 2 && room.state.season === 0))

    for (const [room, events] of [[a, aEvents], [b, bEvents]] as const) {
      await waitFor('dayEnded', () => events.some((e) => e.type === 'dayEnded'))
      expect(events.filter((e) => e.type === 'goalDone')).toMatchObject([{ goal: WORK_GOAL, stamps: 1 }])
      const ended = events.find((e) => e.type === 'dayEnded')
      expect(ended?.skillUps).toEqual([{ line: 'water', level: 1 }])
      expect(ended?.yearEnd).toMatchObject({ year: 1, size: 1, progress: [0, 0, 0, goal, 0] })
      expect(ended?.yearEnd?.tallies.map((row) => [row.playerId, row.watered])).toEqual([[pkey(1), 1], [pkey(2), 1]])
      const state = buildFarmState(room.state)
      expect([state.stamps, state.goals, state.skills.water]).toEqual([1, { size: 2, progress: [0, 0, 0, 0, 0] }, 100])
      expect(state.season).toBe(SEASONS[0])
      expect([1, 2].map((n) => state.players[pkey(n)]?.energy)).toEqual([maxEnergy(state), maxEnergy(state)])
    }
  }, TEST_TIMEOUT_MS)
})
