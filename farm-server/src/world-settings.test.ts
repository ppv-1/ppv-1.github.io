// Who decides the settings of a farm (specs/farm/almanac.md rule 14.11).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFarm, DEFAULT_SETTINGS, toSave } from '../../src/farm/engine/index.ts'
import type { WorldSettings } from '../../src/farm/engine/index.ts'
import { ACCOUNT_PROTOCOL_VERSION, buildFarmState, ERR, OPEN_WORLD_PATH, worldSlotIds } from '../../src/farm/protocol/index.ts'
import type { CreateOptions } from '../../src/farm/protocol/index.ts'
import { MemoryAccounts } from './accounts/memory.ts'
import { createOptions, failure, Harness, HOST, TEST_TIMEOUT_MS, waitForPlayer } from './test-helpers.ts'
import { accountCreate, makeUser, openWorld, startWith } from './world-helpers.ts'

const RELAXED: WorldSettings = { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'easy', energy: 150, recap: 'topOnly', moveSpeed: 'brisk', rarity: 'lucky', overgrowth: 'wild' }

// The unused seat of the world route is given up after 1 s here (read when Colyseus loads).
vi.hoisted(() => {
  process.env.COLYSEUS_SEAT_RESERVATION_TIME = '1'
})

let harness: Harness | null = null
afterEach(async () => {
  await harness?.stop()
  harness = null
})

async function start(): Promise<Harness> {
  harness = new Harness()
  await harness.start()
  return harness
}

describe('world settings of a co-op farm (AL-AC-36)', () => {
  it('a guest gets the settings the host chose', async () => {
    const h = await start()
    const host = await h.create(1, { ...createOptions(1), settings: RELAXED, startingGold: 500 })
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(guest, 2)
    const farm = buildFarmState(guest.state)
    expect(farm.settings).toEqual(RELAXED)
    expect(farm.gold).toBe(500)
    expect(Object.values(farm.players).map((p) => p.energy)).toEqual([150, 150])
  }, TEST_TIMEOUT_MS)

  it('refuses a new farm whose values are missing or not on the list', async () => {
    const h = await start()
    const good = createOptions(1)
    const bad: object[] = [
      { settings: undefined },
      { startingGold: undefined },
      { settings: { ...RELAXED, energy: 999 } },
      { settings: { ...RELAXED, moveSpeed: 'warp' } },
      { startingGold: 99999 },
    ]
    for (const over of bad) {
      expect((await failure(h.client.create('farm', { ...good, ...over }))).code, JSON.stringify(over)).toBe(ERR.badOptions)
    }
  }, TEST_TIMEOUT_MS)

  it("with a save, the save's settings win", async () => {
    const h = await start()
    const save = toSave(createFarm(3, RELAXED, 1500))
    const host = await h.create(1, { ...createOptions(1, 'Ada', save), settings: DEFAULT_SETTINGS, startingGold: 150 })
    await waitForPlayer(host, 1)
    const farm = buildFarmState(host.state)
    expect(farm.settings).toEqual(RELAXED)
    expect(farm.gold).toBe(1500)
  }, TEST_TIMEOUT_MS)
})

describe('world settings of a saved world (AL-AC-36)', () => {
  it('the world route refuses bad values, makes the world with good ones, and a later open keeps them', async () => {
    const backend = new MemoryAccounts()
    const user = await makeUser(backend, 1)
    harness = await startWith(backend)
    const h = harness
    const id = worldSlotIds(user.uid)[0] ?? ''
    const ask = async (options: object): Promise<{ code?: string; error?: number }> => {
      const answer = await fetch(`http://${HOST}:${h.server.port}${OPEN_WORLD_PATH}`, { method: 'POST', body: JSON.stringify(options) })
      return (await answer.json()) as { code?: string; error?: number }
    }
    const options: CreateOptions = { ...accountCreate(user, { create: 'Ours' }), settings: RELAXED, startingGold: 500 }
    expect(await ask({ ...options, settings: { ...RELAXED, seasonDays: 8 } })).toEqual({ error: ERR.badOptions })

    const { code } = await ask(options)
    const room = await h.join(code ?? '', 1, { v: ACCOUNT_PROTOCOL_VERSION, playerId: user.playerId, name: user.name, token: user.token })
    const seen = async (r: typeof room): Promise<void> => {
      await expect.poll(() => r.state?.players?.size, { timeout: 5000 }).toBe(1)
      expect(buildFarmState(r.state)).toMatchObject({ settings: RELAXED, gold: 500 })
    }
    await seen(room)
    await h.leaveAll()
    // Opening sends the default settings along (world-helpers.ts); the save wins.
    await expect.poll(() => backend.worldOf(id)?.live ?? null, { timeout: 5000 }).toBeNull()
    await seen(await openWorld(h, user, id))
  }, TEST_TIMEOUT_MS)
})
