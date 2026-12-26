// What a step writes to the synced state: all of it after anything that can change the farm, only time and the
// players' movement otherwise (specs/farm/sync.md rule 7.1).
import { matchMaker } from '@colyseus/core'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { zeroTally } from '../../src/farm/engine/index.ts'
import type * as Engine from '../../src/farm/engine/index.ts'
import type { FarmState } from '../../src/farm/engine/index.ts'
import { MSG, NO_LINE, SIM_INTERVAL_MS, buildFarmState } from '../../src/farm/protocol/index.ts'
import type { FarmRoomStateType } from '../../src/farm/protocol/index.ts'
import { Harness, PLOT_KEY, TEST_TIMEOUT_MS, act, collectEvents, createOptions, makeSave, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'

vi.mock('../../src/farm/engine/constants.ts', async (original) => {
  const real = await original<Pick<typeof Engine, 'MAP_ROWS'>>()
  return { ...real, STORAGE_ON: true, FISHING_ON: true, MAP_ROWS: real.MAP_ROWS.map((row, y) => (y === 6 ? `${row.slice(0, 3)}~${row.slice(4)}` : row)) }
})

const TIME_SCALE = 30
const h = new Harness()
beforeAll(() => h.start({ timeScale: TIME_SCALE }), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

/** A starts on (4, 5); the mock puts a pond tile beside it. */
const POND = { x: 3, y: 6 }
const ROD_SLOT = 3

async function twoPlayers(): Promise<{ a: FarmRoomClient; b: FarmRoomClient }> {
  const save = makeSave(pkey(1))
  if (save.players[0] !== undefined) save.players[0].inventory[ROD_SLOT] = { item: 'withyRod', count: 1 }
  const a = await h.create(1, createOptions(1, 'Host', save))
  await waitForPlayer(a, 1)
  const b = await h.join(a.roomId, 2)
  await waitForPlayer(b, 1)
  await waitForPlayer(a, 2)
  return { a, b }
}

/** The server's own synced state, to mark a field and see whether a step writes it again. */
function served(code: string): FarmRoomStateType {
  const room = matchMaker.getLocalRoomById(code)
  if (room === undefined) throw new Error('no room')
  return room.state as FarmRoomStateType
}

/** What a client can know of the engine state, without the two clocks, which move on between any two looks. */
function visible(s: FarmState): unknown {
  const players = Object.fromEntries(
    Object.entries(s.players).map(([id, p]) => [id, { ...p, casts: 0, today: zeroTally(), thisSeason: zeroTally(), thisYear: zeroTally() }]),
  )
  return { ...s, time: 0, clockMs: 0, rng: 0, absent: {}, players }
}

async function expectSame(client: FarmRoomClient, code: string): Promise<void> {
  await sleep(300)
  const engine = h.server.inspect(code)?.state
  if (engine === undefined) throw new Error('no room')
  expect(visible(buildFarmState(client.state))).toEqual(visible(engine))
}

describe('what a step syncs', () => {
  it('walking writes time and the players and leaves the farm alone, until an event or another intent', async () => {
    const { a, b } = await twoPlayers()
    const state = served(a.roomId)
    const plot = state.plots.get(PLOT_KEY)
    if (plot === undefined) throw new Error('no plot')
    plot.watered = true // the engine says false
    state.gold = 1
    act(b, 1, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 2, { type: 'move', run: false, dx: -1, dy: 0 })
    await waitFor('B walked on A', () => (a.state.players.get(pkey(2))?.x ?? 6500) < 6000)
    act(b, 3, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('the last ack', () => a.state.players.get(pkey(2))?.lastSeq === 3)
    expect([plot.watered, state.gold]).toEqual([true, 1])
    expect(state.clockMs).toBeGreaterThan(0)

    act(b, 4, { type: 'selectSlot', slot: 2 }) // no event, but not a move
    await waitFor('the farm written again', () => state.gold === 777)
    expect(plot.watered).toBe(false)
  }, TEST_TIMEOUT_MS)

  it('a second client holds what the engine holds through a night, work, walking and a move that takes a line out', async () => {
    const { a, b } = await twoPlayers()
    const events = collectEvents(b)

    // The night first: both still stand by the door.
    act(a, 1, { type: 'sleep' })
    act(b, 1, { type: 'sleep' })
    await waitFor('the night', () => events.some((e) => e.type === 'dayEnded'))
    await expectSame(b, a.roomId)

    act(b, 2, { type: 'selectSlot', slot: 1 })
    act(b, 3, { type: 'useItem', tx: 6, ty: 6 })
    await expectSame(b, a.roomId)
    act(b, 4, { type: 'sortBag' })
    await expectSame(b, a.roomId)

    // The rod is bought nowhere in this script: A casts with the one in the save.
    act(a, 2, { type: 'selectSlot', slot: ROD_SLOT })
    act(a, 3, { type: 'cast', tx: POND.x, ty: POND.y })
    await waitFor('the line on B', () => b.state.players.get(pkey(1))?.lineX === POND.x)
    // A move emits nothing, yet turns the farmer and takes the line out: the partial write alone carries it.
    act(a, 4, { type: 'move', run: false, dx: 0, dy: -1 })
    act(a, 5, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('the line gone on B', () => b.state.players.get(pkey(1))?.lineX === NO_LINE)
    await expectSame(b, a.roomId)

    // Turn, then run, then stop between tiles.
    act(a, 6, { type: 'move', run: false, dx: -1, dy: 0 })
    act(a, 7, { type: 'move', run: true, dx: -1, dy: 0 })
    await sleep(100)
    await expectSame(b, a.roomId)
    act(a, 8, { type: 'move', run: false, dx: 0, dy: 0 })
    await expectSame(b, a.roomId)
  }, TEST_TIMEOUT_MS)
  it('N-AC-38: the patch of a step goes out with it, not with the next interval', async () => {
    const { a } = await twoPlayers()
    const eventsAt = new Map<number, number>()
    const waits: number[] = []
    a.onMessage(MSG.events, (m: { t: number }) => eventsAt.set(m.t, performance.now()))
    a.onStateChange((state) => {
      const at = eventsAt.get(state.time)
      if (at !== undefined) waits.push(performance.now() - at)
    })
    // An empty slot cannot be moved: each try is one `rejected` event.
    for (let seq = 1; seq <= 9; seq++) {
      act(a, seq, { type: 'moveItem', from: 20, to: 21 })
      await waitFor(`patch ${seq}`, () => waits.length >= seq)
    }
    // The median, so one slow moment of the test machine does not decide.
    expect(waits.sort((x, y) => x - y)[4]).toBeLessThan(SIM_INTERVAL_MS / 2)
  }, TEST_TIMEOUT_MS)
})
