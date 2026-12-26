// The Pond and pantry update through a real room (specs/farm/pantry.md rules 2, 6 and 10): one player's line, catch and machine reach the
// other, and the room refuses a reel the engine cannot allow. The features are switched on here whatever the release switches say.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, REEL_MIN_MS, isFishId, msPerGameMinute, tileIndex } from '../../src/farm/engine/index.ts'
import type * as Engine from '../../src/farm/engine/index.ts'
import type { FarmSave, GameEvent, ItemId } from '../../src/farm/engine/index.ts'
import { NO_LINE, RATE_LIMIT_MESSAGES, buildFarmState } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, act, collectEvents, createOptions, makeSave, pkey, sleep, waitFor, waitForPlayer } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'

/** A starts on (4, 5) and B on (6, 5). The mock below puts a pond tile beside A, so nobody has to walk to the real one. */
const POND = { x: 3, y: 6 }
/** In reach of both. */
const PRESS = { tx: 5, ty: 6 }
const PRESS_KEY = String(tileIndex(PRESS.tx, PRESS.ty))
const MS_PER_MINUTE = msPerGameMinute(DEFAULT_SETTINGS)

vi.mock('../../src/farm/engine/constants.ts', async (original) => {
  const real = await original<Pick<typeof Engine, 'MAP_ROWS' | 'MACHINES'>>()
  return {
    ...real,
    FISHING_ON: true,
    MACHINES_ON: true,
    MAP_ROWS: real.MAP_ROWS.map((row, y) => (y === 6 ? `${row.slice(0, 3)}~${row.slice(4)}` : row)),
    // 10 farm minutes a load in place of 6 to 12 hours.
    MACHINES: Object.fromEntries(Object.entries(real.MACHINES).map(([kind, machine]) => [kind, { ...machine, minutes: 10 }])),
  }
})

const h = new Harness()
// Four times as fast: a bite comes within 2.3 s.
beforeAll(() => h.start({ timeScale: 4 }), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

const FIRST_SLOT = 3

/** A record of A with these items from hotbar slot FIRST_SLOT on. */
function saveWith(items: readonly ItemId[]): FarmSave {
  const save = makeSave(pkey(1))
  items.forEach((item, i) => {
    if (save.players[0] !== undefined) save.players[0].inventory[FIRST_SLOT + i] = { item, count: item === 'dewbulb' ? 5 : 1 }
  })
  return save
}

async function twoPlayers(items: readonly ItemId[]): Promise<{ a: FarmRoomClient; b: FarmRoomClient; aEvents: GameEvent[]; bEvents: GameEvent[] }> {
  const a = await h.create(1, createOptions(1, 'Host', saveWith(items)))
  await waitForPlayer(a, 1)
  expect(a.state.mostPlayers).toBe(1)
  const b = await h.join(a.roomId, 2)
  await waitForPlayer(b, 1)
  await waitForPlayer(a, 2)
  return { a, b, aEvents: collectEvents(a), bEvents: collectEvents(b) }
}

/** Synced player A as `room` sees it. */
const angler = (room: FarmRoomClient) => buildFarmState(room.state).players[pkey(1)]
const refusals = (events: GameEvent[], reason: string): number => events.filter((e) => e.type === 'rejected' && e.reason === reason).length

describe('fishing through the room (PP-AC-25)', () => {
  it('shows the line and the catch to the other player, and refuses a forged hit count and an early reel', async () => {
    const { a, b, aEvents, bEvents } = await twoPlayers(['withyRod'])
    act(a, 1, { type: 'selectSlot', slot: FIRST_SLOT })
    act(a, 2, { type: 'cast', tx: POND.x, ty: POND.y })
    await waitFor('the line on B', () => angler(b)?.line?.tx === POND.x)
    const biteAt = angler(b)?.line?.biteAt ?? 0
    expect(angler(b)?.line).toEqual({ tx: POND.x, ty: POND.y, biteAt })
    expect(biteAt).toBeGreaterThan(b.state.clockMs)
    expect(bEvents.filter((e) => e.type === 'lineCast')).toHaveLength(1)

    act(a, 3, { type: 'reel', hits: 4 })
    act(a, 4, { type: 'reel', hits: 3 })
    // B has no line of its own to reel in.
    act(b, 1, { type: 'reel', hits: 3 })
    await waitFor('the early reel refused', () => refusals(aEvents, 'noBite') === 1 && refusals(bEvents, 'noLine') === 1)
    await waitFor('both reels acked', () => a.state.players.get(pkey(1))?.lastSeq === 4)
    expect([aEvents, bEvents].flat().filter((e) => e.type === 'reeled')).toEqual([])
    expect(angler(a)?.line?.biteAt).toBe(biteAt)

    await waitFor('the third ring', () => a.state.clockMs >= biteAt + REEL_MIN_MS)
    act(a, 5, { type: 'reel', hits: 3 })
    await waitFor('the catch on B', () => bEvents.some((e) => e.type === 'reeled'))
    const caught = bEvents.find((e) => e.type === 'reeled')?.fish ?? null
    expect(isFishId(caught)).toBe(true)
    await waitFor('the line in on B', () => b.state.players.get(pkey(1))?.lineX === NO_LINE)
    expect(angler(b)?.inventory.map((slot) => slot?.item)).toContain(caught)
    expect(refusals(aEvents, 'noBite')).toBe(1)

    // mostPlayers rose with B and stays when B leaves (rule 6.4).
    expect(a.state.mostPlayers).toBe(2)
    await b.leave(true)
    await waitFor('B gone', () => !a.state.players.has(pkey(2)))
    expect(a.state.mostPlayers).toBe(2)
  }, TEST_TIMEOUT_MS)

  it('a cast over the rate limit is dropped', async () => {
    const { a, aEvents } = await twoPlayers(['withyRod'])
    act(a, 1, { type: 'selectSlot', slot: FIRST_SLOT })
    for (let seq = 2; seq <= RATE_LIMIT_MESSAGES; seq++) act(a, seq, { type: 'reel', hits: 0 })
    act(a, RATE_LIMIT_MESSAGES + 1, { type: 'cast', tx: POND.x, ty: POND.y })
    await waitFor('the last ack', () => a.state.players.get(pkey(1))?.lastSeq === RATE_LIMIT_MESSAGES + 1)
    await sleep(200)
    expect(refusals(aEvents, 'noLine')).toBe(RATE_LIMIT_MESSAGES - 1)
    expect(aEvents.some((e) => e.type === 'lineCast')).toBe(false)
    expect(angler(a)?.line).toBeNull()
  }, TEST_TIMEOUT_MS)
})

describe('machines through the room (PP-AC-25)', () => {
  it('a load reaches the other player, who cannot take it early; the product goes to either of them', async () => {
    const { a, b, bEvents } = await twoPlayers(['pulpPress', 'dewbulb'])
    act(a, 1, { type: 'selectSlot', slot: FIRST_SLOT })
    act(a, 2, { type: 'useItem', ...PRESS })
    act(a, 3, { type: 'selectSlot', slot: FIRST_SLOT + 1 })
    await waitFor('the press on B', () => b.state.machines.has(PRESS_KEY))
    expect(buildFarmState(b.state).machines).toEqual({ [PRESS_KEY]: { kind: 'pulpPress', load: null } })

    let seq = 4
    let taken = 0
    for (const [who, n] of [[b, 2], [a, 1]] as const) {
      act(a, seq++, { type: 'useItem', ...PRESS })
      await waitFor('the load on B', () => (b.state.machines.get(PRESS_KEY)?.readyAt ?? 0) > 0)
      const load = buildFarmState(b.state).machines[PRESS_KEY]?.load
      expect(load).toEqual({ item: 'dewbulb', readyAt: load?.readyAt })
      if (who === b) {
        act(b, 1, { type: 'harvest', ...PRESS })
        await waitFor('the early take-out refused', () => refusals(bEvents, 'notReady') === 1)
      }
      await waitFor('the load to finish', () => a.state.clockMs >= (load?.readyAt ?? 0) * MS_PER_MINUTE)
      act(who, who === b ? 2 : seq++, { type: 'harvest', ...PRESS })
      taken += 1
      await waitFor('the product out', () => bEvents.filter((e) => e.type === 'collected').length === taken)
      await waitFor('the empty press', () => b.state.machines.get(PRESS_KEY)?.item === 0)
      expect(bEvents.filter((e) => e.type === 'collected').at(-1)).toMatchObject({ playerId: pkey(n), item: 'dewbulbCordial', count: 1 })
      expect(buildFarmState(b.state).players[pkey(n)]?.inventory).toContainEqual({ item: 'dewbulbCordial', count: 1 })
    }
  }, TEST_TIMEOUT_MS)
})
