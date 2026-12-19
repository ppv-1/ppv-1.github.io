import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MAX_KNOWN_KEYS } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, failure, joinOptions, pkey, waitFor, waitForPlayer } from './test-helpers.ts'
import type { FarmRoomClient } from './test-helpers.ts'

const CODE_FULL = 4106
const LOOP_KEYS = 40

describe('known keys cap (N-AC-32)', () => {
  const h = new Harness()
  beforeAll(() => h.start(), TEST_TIMEOUT_MS)
  afterAll(() => h.stop(), TEST_TIMEOUT_MS)

  async function joinAndLeave(code: string, n: number): Promise<void> {
    const room: FarmRoomClient = await h.join(code, n)
    await waitForPlayer(room, n)
    await room.leave(true)
  }

  it('refuses a new key at the cap, accepts a known absent key, and never grows past the cap', async () => {
    const a = await h.create(1)
    for (let n = 2; n <= MAX_KNOWN_KEYS; n++) {
      await joinAndLeave(a.roomId, n)
      await waitFor(`key ${n} absent`, () => h.server.inspect(a.roomId)?.state.absent[pkey(n)] !== undefined)
    }
    expect((await failure(h.client.joinById(a.roomId, joinOptions(MAX_KNOWN_KEYS + 1)))).code).toBe(CODE_FULL)

    const back = await h.join(a.roomId, 2)
    await waitForPlayer(back, 2)

    for (let n = 100; n < 100 + LOOP_KEYS; n++) {
      expect((await failure(h.client.joinById(a.roomId, joinOptions(n)))).code).toBe(CODE_FULL)
    }
    const info = h.server.inspect(a.roomId)
    expect(Object.keys(info?.state.absent ?? {}).length).toBeLessThanOrEqual(MAX_KNOWN_KEYS)
    expect(info?.lastSeenCount).toBeLessThanOrEqual(MAX_KNOWN_KEYS)
    // Rejoining removed the key's last-seen entry; the others still have an absent record each.
    expect(info?.lastSeenCount).toBe(Object.keys(info?.state.absent ?? {}).length)
  }, TEST_TIMEOUT_MS * 3)

  it('counts a new key only once the room is below the cap, joining and leaving 40 keys', async () => {
    const a = await h.create(1000)
    for (let n = 2000; n < 2000 + LOOP_KEYS; n++) {
      try {
        await joinAndLeave(a.roomId, n)
      } catch (e) {
        expect((e as { code?: number }).code).toBe(CODE_FULL)
      }
    }
    await waitFor('settled', () => (h.server.inspect(a.roomId)?.lastSeenCount ?? 0) >= MAX_KNOWN_KEYS - 1)
    const info = h.server.inspect(a.roomId)
    expect(Object.keys(info?.state.absent ?? {}).length).toBe(MAX_KNOWN_KEYS - 1)
    expect(info?.lastSeenCount).toBe(MAX_KNOWN_KEYS - 1)
  }, TEST_TIMEOUT_MS * 3)
})
