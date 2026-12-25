import crypto from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MAX_CODE_TRIES, PROTOCOL_VERSION, ROOM_CODE_ALPHABET, encodeItem } from '../../src/farm/protocol/index.ts'
import { Harness, TEST_TIMEOUT_MS, createOptions, failure, PLOT_KEY, makeSave, pkey, waitFor, waitForPlayer } from './test-helpers.ts'

const h = new Harness()
beforeAll(() => h.start(), TEST_TIMEOUT_MS)
afterEach(async () => {
  vi.restoreAllMocks()
  await h.leaveAll()
})
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

/** Makes crypto.randomInt serve the given room codes (one per makeRoomCode call, the last one forever). */
function forceCodes(codes: string[]): void {
  let calls = 0
  vi.spyOn(crypto, 'randomInt').mockImplementation(((...args: unknown[]) => {
    if (args.length !== 1) return 1
    const draw = Math.floor(calls / 6)
    const code = codes[Math.min(draw, codes.length - 1)] as string
    return ROOM_CODE_ALPHABET.indexOf(code[calls++ % 6] as string)
  }) as never)
}

describe('create (N-AC-12)', () => {
  it('refuses protocol version 2 with 4100', async () => {
    const f = await failure(h.client.create('farm', { ...createOptions(1), v: 1 }))
    expect(f.code).toBe(4100)
  }, TEST_TIMEOUT_MS)

  it('refuses a bad save with 4102', async () => {
    const f = await failure(h.client.create('farm', { ...createOptions(1), save: { version: 1, junk: true } }))
    expect(f.code).toBe(4102)
  }, TEST_TIMEOUT_MS)

  it('refuses bad options with 4101', async () => {
    expect((await failure(h.client.create('farm', { ...createOptions(1), playerId: 'nope' }))).code).toBe(4101)
    expect((await failure(h.client.create('farm', { ...createOptions(1), name: '   ' }))).code).toBe(4101)
  }, TEST_TIMEOUT_MS)

  it('starts a fresh farm on day 1 with the host present', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    expect(room.state.day).toBe(1)
    expect(room.state.season).toBe(0)
    expect(room.state.hostId).toBe(pkey(1))
    expect(room.state.players.get(pkey(1))?.name).toBe('Player1')
    expect(room.state.players.size).toBe(1)
    const info = h.server.inspect(room.roomId)
    expect(info?.hostId).toBe(pkey(1))
    expect(info?.state.day).toBe(1)
  }, TEST_TIMEOUT_MS)

  it('restores gold, plots and the host inventory from a save, by key', async () => {
    const room = await h.create(2, createOptions(2, 'Host', makeSave(pkey(2))))
    await waitForPlayer(room, 2)
    expect(room.state.gold).toBe(777)
    expect(room.state.plots.has(PLOT_KEY)).toBe(true)
    expect(room.state.players.get(pkey(2))?.invItem[10]).toBe(encodeItem('sunpod'))
    expect(room.state.players.get(pkey(2))?.invCount[10]).toBe(3)
  }, TEST_TIMEOUT_MS)
})

describe('room codes (N-AC-13)', () => {
  it('uses a six-symbol code as the room id and lets a private room be joined by id', async () => {
    const host = await h.create(1)
    expect(host.roomId).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(guest, 2)
    await waitFor('both players on the host', () => host.state.players.size === 2)
  }, TEST_TIMEOUT_MS)

  it('redraws when the drawn code is already live', async () => {
    const first = await h.create(1)
    forceCodes([first.roomId, 'ABCDEF'])
    const second = await h.create(2)
    expect(second.roomId).toBe('ABCDEF')
    expect(first.roomId).not.toBe('ABCDEF')
  }, TEST_TIMEOUT_MS)

  it('fails with 4104 after MAX_CODE_TRIES collisions', async () => {
    const first = await h.create(1)
    forceCodes([first.roomId])
    const spy = vi.mocked(crypto.randomInt)
    const f = await failure(h.client.create('farm', createOptions(2)))
    expect(f.code).toBe(4104)
    const draws = (spy.mock.calls as unknown[][]).filter((c) => c.length === 1).length
    expect(draws).toBe(MAX_CODE_TRIES * 6)
  }, TEST_TIMEOUT_MS)
})

describe('capacity and duplicates (N-AC-14)', () => {
  it('lets four in, refuses a fifth as full and an unknown code as not found', async () => {
    const host = await h.create(1)
    for (const n of [2, 3, 4]) await h.join(host.roomId, n)
    await waitFor('four players', () => host.state.players.size === 4)
    const full = await failure(h.client.joinById(host.roomId, { v: PROTOCOL_VERSION, playerId: pkey(5), name: 'Late' }))
    expect(full.code).toBe(4106)
    const unknown = await failure(h.client.joinById('ZZZZZZ', { v: PROTOCOL_VERSION, playerId: pkey(6), name: 'Lost' }))
    expect(unknown.code).toBe(522)
    expect(unknown.message).toContain('not found')
  }, TEST_TIMEOUT_MS)

  it('refuses a second connection of a connected key with 4103', async () => {
    const host = await h.create(1)
    await waitForPlayer(host, 1)
    const dup = await failure(h.client.joinById(host.roomId, { v: PROTOCOL_VERSION, playerId: pkey(1), name: 'Twin' }))
    expect(dup.code).toBe(4103)
    expect(host.state.players.size).toBe(1)
  }, TEST_TIMEOUT_MS)

  it('refuses a join with bad options', async () => {
    const host = await h.create(1)
    expect((await failure(h.client.joinById(host.roomId, { v: 2, playerId: pkey(2), name: 'Old' }))).code).toBe(4100)
    expect((await failure(h.client.joinById(host.roomId, { v: PROTOCOL_VERSION, playerId: 'x', name: 'Bad' }))).code).toBe(4101)
    await waitFor('still one player', () => host.state.players.size === 1)
  }, TEST_TIMEOUT_MS)
})
