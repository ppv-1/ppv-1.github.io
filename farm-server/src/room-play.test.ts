import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { BIN_TILE, UNITS_PER_TILE, hashState, replay } from '../../src/farm/engine/index.ts'
import type { GameEvent } from '../../src/farm/engine/index.ts'
import { MSG, encodeItem } from '../../src/farm/protocol/index.ts'
import {
  Harness,
  PLOT_KEY,
  TEST_TIMEOUT_MS,
  act,
  collectEvents,
  makeSave,
  createOptions,
  pkey,
  sleep,
  waitFor,
  waitForPlayer,
} from './test-helpers.ts'

const h = new Harness()
beforeAll(() => h.start({ recordLog: true }), TEST_TIMEOUT_MS)
afterEach(() => h.leaveAll())
afterAll(() => h.stop(), TEST_TIMEOUT_MS)

describe('dropped and unknown messages (N-AC-15)', () => {
  it('ignores a bad field, an unknown type and the 31st message, but still acknowledges their seq', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    const me = (): NonNullable<ReturnType<typeof room.state.players.get>> => {
      const p = room.state.players.get(pkey(1))
      if (p === undefined) throw new Error('no player')
      return p
    }
    const x0 = me().x
    const y0 = me().y
    act(room, 1, { type: 'move', run: false, dx: 5, dy: 0 }) // bad field
    room.send('bogus', { seq: 2 }) // unknown type
    for (let seq = 3; seq <= 30; seq++) act(room, seq, { type: 'selectSlot', slot: 1 })
    act(room, 31, { type: 'selectSlot', slot: 5 }) // 31st message in the window
    await waitFor('ack of seq 31', () => me().lastSeq === 31)
    expect(me().selectedSlot).toBe(1)
    expect(me().x).toBe(x0)
    expect(me().y).toBe(y0)
    expect(me().moveX).toBe(0)
  }, TEST_TIMEOUT_MS)

  it('gives a guest no reply to requestSave', async () => {
    const host = await h.create(1)
    const guest = await h.join(host.roomId, 2)
    await waitForPlayer(guest, 2)
    const replies: unknown[] = []
    guest.onMessage(MSG.snapshot, (m: unknown) => replies.push(m))
    guest.send(MSG.requestSave, {})
    await sleep(400)
    expect(replies).toHaveLength(0)
  }, TEST_TIMEOUT_MS)

  it('ignores a repeated or older seq', async () => {
    const room = await h.create(1)
    await waitForPlayer(room, 1)
    act(room, 5, { type: 'selectSlot', slot: 3 })
    await waitFor('ack 5', () => room.state.players.get(pkey(1))?.lastSeq === 5)
    act(room, 5, { type: 'selectSlot', slot: 4 })
    act(room, 2, { type: 'selectSlot', slot: 6 })
    act(room, 6, { type: 'selectSlot', slot: 7 })
    await waitFor('ack 6', () => room.state.players.get(pkey(1))?.lastSeq === 6)
    expect(room.state.players.get(pkey(1))?.selectedSlot).toBe(7)
  }, TEST_TIMEOUT_MS)
})

describe('two clients (N-AC-16)', () => {
  it('shows A to B, relays tile actions and keeps rejections private', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    await waitForPlayer(b, 1)
    const aEvents = collectEvents(a)
    const bEvents = collectEvents(b)

    // Hoe (slot 0, selected at join), then seed slot 2, on tile (4, 6): plot key PLOT_KEY.
    act(a, 1, { type: 'useItem', tx: 4, ty: 6 })
    act(a, 2, { type: 'selectSlot', slot: 2 })
    act(a, 3, { type: 'useItem', tx: 4, ty: 6 })
    await waitFor(`plot ${PLOT_KEY} planted on B`, () => b.state.plots.get(PLOT_KEY)?.crop === 1)
    expect(a.state.plots.get(PLOT_KEY)?.crop).toBe(1)

    // An out-of-reach use is rejected for A only.
    act(a, 4, { type: 'useItem', tx: 30, ty: 20 })
    await waitFor('A rejected event', () => aEvents.some((e) => e.type === 'rejected'))
    const rejected = aEvents.find((e): e is Extract<GameEvent, { type: 'rejected' }> => e.type === 'rejected')
    expect(rejected).toMatchObject({ playerId: pkey(1), intent: 'useItem', reason: 'outOfReach' })
    await waitFor('B saw the plant event', () => bEvents.some((e) => e.type === 'planted'))
    expect(bEvents.some((e) => e.type === 'rejected')).toBe(false)

    // Movement is visible to the other client.
    const x0 = b.state.players.get(pkey(1))?.x ?? 0
    act(a, 5, { type: 'move', run: false, dx: 1, dy: 0 }) // turns
    act(a, 6, { type: 'move', run: false, dx: 1, dy: 0 }) // walks
    await waitFor('A moves on B', () => (b.state.players.get(pkey(1))?.x ?? 0) > x0)
    expect(b.state.players.get(pkey(1))?.moveX).toBe(1)
    act(a, 7, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('A stopped', () => b.state.players.get(pkey(1))?.moveX === 0)
  }, TEST_TIMEOUT_MS)

  it('syncs inventory changes in code form', async () => {
    const a = await h.create(1)
    await waitForPlayer(a, 1)
    expect(a.state.players.get(pkey(1))?.invItem[0]).toBe(encodeItem('hoe'))
    act(a, 1, { type: 'moveItem', from: 2, to: 12 })
    await waitFor('seed stack moved', () => a.state.players.get(pkey(1))?.invItem[12] === encodeItem('dewbulbSeed'))
    expect(a.state.players.get(pkey(1))?.invItem[2]).toBe(0)
  }, TEST_TIMEOUT_MS)
})

describe('water channels (almanac.md rule 5)', () => {
  it('shows a laid channel to the other client and removes it when it is lifted', async () => {
    const save = makeSave(pkey(1))
    const host = save.players.find((p) => p.id === pkey(1))
    if (host === undefined) throw new Error('no host record')
    host.inventory[3] = { item: 'channel', count: 1 }
    const a = await h.create(1, createOptions(1, 'Host', save))
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(b, 1)
    const events = collectEvents(b)
    act(a, 1, { type: 'selectSlot', slot: 3 })
    act(a, 2, { type: 'useItem', tx: 4, ty: 6 }) // the tilled plot of the save
    await waitFor(`channel ${PLOT_KEY} on B`, () => b.state.channels.get(PLOT_KEY) === 1 && !b.state.plots.has(PLOT_KEY))
    act(a, 3, { type: 'selectSlot', slot: 0 })
    act(a, 4, { type: 'useItem', tx: 4, ty: 6 })
    await waitFor(`plot ${PLOT_KEY} on B`, () => b.state.plots.has(PLOT_KEY) && !b.state.channels.has(PLOT_KEY))
    expect(b.state.players.get(pkey(1))?.invItem[3]).toBe(encodeItem('channel'))
    await waitFor('both events on B', () => events.some((e) => e.type === 'channelLifted'))
    expect(events.filter((e) => e.type.startsWith('channel')).map((e) => e.type)).toEqual(['channelLaid', 'channelLifted'])
  }, TEST_TIMEOUT_MS)
})

describe('mystery packs (almanac.md rule 17)', () => {
  it('opens a pack for everyone, syncs the draws, and refuses a second one that day and a bad size', async () => {
    const save = makeSave(pkey(1))
    save.clockMs = 3 * 60 * 400 // 09:00
    const a = await h.create(1, createOptions(1, 'Host', save))
    await waitForPlayer(a, 1)
    const me = (): { x: number; y: number } => a.state.players.get(pkey(1)) ?? { x: 0, y: 0 }
    act(a, 1, { type: 'move', run: false, dx: 1, dy: 0 })
    act(a, 2, { type: 'move', run: false, dx: 1, dy: 0 })
    await waitFor('A below the counter', () => me().x >= 13 * UNITS_PER_TILE)
    act(a, 3, { type: 'move', run: false, dx: 0, dy: -1 })
    act(a, 4, { type: 'move', run: false, dx: 0, dy: -1 })
    await waitFor('A at the counter', () => me().y === 4.5 * UNITS_PER_TILE)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(b, 1)
    const aEvents = collectEvents(a)
    const bEvents = collectEvents(b)
    act(a, 5, { type: 'buyPack', size: 4 })
    act(a, 6, { type: 'buyPack', size: 3 })
    act(a, 7, { type: 'buyPack', size: 5 })
    await waitFor('the draws on B', () => b.state.packDraws === 3 && b.state.packBought)
    expect(b.state.gold).toBe(777 - 150)
    await waitFor('the refusal on A', () => aEvents.some((e) => e.type === 'rejected'))
    expect(aEvents.filter((e) => e.type === 'rejected')).toMatchObject([{ intent: 'buyPack', reason: 'packSoldOut' }])
    await waitFor('the pack on B', () => bEvents.some((e) => e.type === 'packOpened'))
    const opened = bEvents.filter((e) => e.type === 'packOpened')
    expect(opened).toMatchObject([{ playerId: pkey(1), size: 3, cost: 150 }])
    const bag = [...(b.state.players.get(pkey(1))?.invItem ?? [])]
    expect(opened[0]?.seeds).toHaveLength(3)
    for (const seed of opened[0]?.seeds ?? []) expect(bag).toContain(encodeItem(seed))
  }, TEST_TIMEOUT_MS)
})

describe('bin array (sync.md open question 1)', () => {
  it('syncs a shipped bin entry as an array of schema entries', async () => {
    const a = await h.create(1, createOptions(1, 'Host', makeSave(pkey(1))))
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(b, 1)
    // B arrives on the path A walks along, so it steps down first.
    act(b, 1, { type: 'move', run: false, dx: 0, dy: 1 })
    act(b, 2, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('B is out of the way', () => b.state.players.get(pkey(2))?.y === 6500)
    act(a, 1, { type: 'move', run: false, dx: 1, dy: 0 })
    act(a, 2, { type: 'move', run: false, dx: 1, dy: 0 })
    // On the path row below the bin, close enough for the bin tile to be in reach.
    const nearBinX = BIN_TILE.x * UNITS_PER_TILE - 600
    await waitFor('A reaches the bin', () => (a.state.players.get(pkey(1))?.x ?? 0) >= nearBinX)
    act(a, 3, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('A stopped', () => a.state.players.get(pkey(1))?.moveX === 0)
    act(a, 4, { type: 'ship', slot: 10, count: 3 })
    await waitFor('bin entry on B', () => b.state.bin.length === 1)
    expect(b.state.bin[0]?.item).toBe(encodeItem('sunpod'))
    expect(b.state.bin[0]?.count).toBe(3)
  }, TEST_TIMEOUT_MS)
})

describe('replay hash (N-AC-17)', () => {
  it('replaying the recorded log reproduces the live farm after a day end', async () => {
    const a = await h.create(1)
    const b = await h.join(a.roomId, 2)
    await waitForPlayer(a, 2)
    await waitForPlayer(b, 1)
    const ackA = (n: number): Promise<void> => waitFor(`A ack ${n}`, () => (a.state.players.get(pkey(1))?.lastSeq ?? 0) >= n)

    act(a, 1, { type: 'move', run: false, dx: 1, dy: 0 })
    act(a, 2, { type: 'move', run: false, dx: 0, dy: 0 })
    act(a, 3, { type: 'selectSlot', slot: 0 })
    act(a, 4, { type: 'useItem', tx: 4, ty: 6 })
    act(a, 5, { type: 'selectSlot', slot: 2 })
    act(a, 6, { type: 'useItem', tx: 4, ty: 6 })
    act(a, 7, { type: 'moveItem', from: 2, to: 10 })
    act(a, 8, { type: 'harvest', tx: 4, ty: 6 })
    act(a, 9, { type: 'buy', item: 'dewbulbSeed', count: 1 })
    act(a, 10, { type: 'ship', slot: 10, count: 1 })
    act(a, 11, { type: 'sleep' })
    act(a, 12, { type: 'wake' })
    await ackA(12)
    act(b, 1, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 2, { type: 'move', run: false, dx: -1, dy: 0 })
    act(b, 3, { type: 'move', run: false, dx: 0, dy: 0 })
    await waitFor('B on (5,5)', () => b.state.players.get(pkey(2))?.x === 5500)
    act(a, 13, { type: 'sleep' })
    act(b, 4, { type: 'sleep' })
    await waitFor('day 2', () => a.state.day === 2)
    await waitFor('both awake again', () => a.state.players.get(pkey(1))?.asleep === false && a.state.players.get(pkey(2))?.asleep === false)

    const live = h.server.inspect(a.roomId)
    if (live === null) throw new Error('room not found')
    const types = new Set(live.log.map((i) => i.type))
    for (const type of ['join', 'move', 'selectSlot', 'moveItem', 'useItem', 'harvest', 'buy', 'ship', 'sleep', 'wake']) {
      expect(types.has(type as never), type).toBe(true)
    }
    const replayed = replay(live.state.seed, live.log, live.state.time)
    expect(hashState(replayed.state)).toBe(hashState(live.state))
  }, TEST_TIMEOUT_MS)
})
