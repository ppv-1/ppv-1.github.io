import { describe, expect, it } from 'vitest'
import { advance, createFarm, tileIndex, toSave } from '../engine/index.ts'
import type { FarmSave, FarmState, GameEvent } from '../engine/index.ts'
import { stepBack } from '../engine/movement.ts'
import { applyToSchema, FarmRoomState, PROTOCOL_VERSION, STEP_BACK_MS } from '../protocol/index.ts'
import type { CreateOptions, FarmRoomStateType, JoinOptions, MemberMeta } from '../protocol/index.ts'
import { createCoopSession } from './coop-session.ts'
import type { CoopOptions, RoomConnector, RoomHandle } from './coop-session.ts'

const HOST = 'a'.repeat(32)
const GUEST = 'b'.repeat(32)

function farmWith(ids: string[], time = 100): FarmState {
  const s = createFarm(7)
  advance(
    s,
    ids.map((id, i) => ({ type: 'join' as const, t: 0, playerId: id, name: `P${i}`, record: null })),
    time,
  )
  return s
}

class FakeHandle implements RoomHandle {
  readonly state: FarmRoomStateType = new FarmRoomState()
  readonly sent: { type: string; payload: unknown }[] = []
  left = 0
  private gotState = false
  private patch: (() => void)[] = []
  private msg = new Map<string, (p: unknown) => void>()
  private close: ((code: number) => void)[] = []
  readonly code: string
  readonly reconnectionToken: string
  constructor(code: string, reconnectionToken: string) {
    this.code = code
    this.reconnectionToken = reconnectionToken
  }
  hasState(): boolean { return this.gotState }
  send(type: 'act' | 'requestSave', payload: unknown): void { this.sent.push({ type, payload }) }
  leave(): void { this.left += 1 }
  onPatch(l: () => void): void { this.patch.push(l) }
  onMessage(type: string, l: (p: unknown) => void): void { this.msg.set(type, l) }
  onClose(l: (code: number) => void): void { this.close.push(l) }
  // test controls
  setState(s: FarmRoomStateType | FarmState, meta: Record<string, MemberMeta> = {}, hostId = HOST): void {
    applyToSchema(s as FarmState, { hostId, timeScale: 1, members: meta }, this.state)
    this.gotState = true
    for (const l of this.patch) l()
  }
  emit(type: string, payload: unknown): void { this.msg.get(type)?.(payload) }
  drop(code: number): void { for (const l of this.close) l(code) }
  acts(): { seq: number; action: { type: string; dx?: number }; tile?: number }[] {
    return this.sent.filter((m) => m.type === 'act').map((m) => m.payload as { seq: number; action: { type: string; dx?: number }; tile?: number })
  }
}

interface Deferred { resolve(h: RoomHandle): void; reject(e: unknown): void }

class FakeConnector implements RoomConnector {
  calls: { kind: 'create' | 'join' | 'reconnect'; args: unknown[] }[] = []
  private deferred: Deferred[] = []
  timers: { ms: number; fn: () => void }[] = []
  private next(kind: 'create' | 'join' | 'reconnect', ...args: unknown[]): Promise<RoomHandle> {
    this.calls.push({ kind, args })
    return new Promise<RoomHandle>((resolve, reject) => { this.deferred.push({ resolve, reject }) })
  }
  create(o: CreateOptions): Promise<RoomHandle> { return this.next('create', o) }
  openWorld(): Promise<string> { return Promise.reject(new Error('not used by these tests')) }
  join(code: string, o: JoinOptions): Promise<RoomHandle> { return this.next('join', code, o) }
  reconnect(token: string): Promise<RoomHandle> { return this.next('reconnect', token) }
  after(ms: number, fn: () => void): void { this.timers.push({ ms, fn }) }
  settle(i: number, h: FakeHandle): Promise<void> { this.deferred[i]?.resolve(h); return flush() }
  fail(i: number, e: unknown): Promise<void> { this.deferred[i]?.reject(e); return flush() }
}

function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0))
}

function make(role: CoopOptions['role'], extra: Partial<CoopOptions> = {}) {
  const connector = new FakeConnector()
  const clock = { now: 0, wall: 5000 }
  const stored: FarmSave[] = []
  const playerId = role.kind === 'host' ? HOST : GUEST
  const session = createCoopSession({
    url: 'http://x',
    playerId,
    name: 'Ada',
    role,
    storeSave: (s) => stored.push(s),
    now: () => clock.now,
    wallNow: () => clock.wall,
    connect: () => connector,
    ...extra,
  })
  return { session, connector, clock, stored }
}

async function running(role: CoopOptions['role'] = { kind: 'host', save: null }) {
  const m = make(role)
  const handle = new FakeHandle('ABC234', 'ABC234:tok')
  await m.connector.settle(0, handle)
  const ids = role.kind === 'host' ? [HOST] : [HOST, GUEST]
  handle.setState(farmWith(ids), { [HOST]: { connected: true, lastSeq: 0 }, [GUEST]: { connected: true, lastSeq: 0 } })
  m.session.frame(0)
  return { ...m, handle }
}

describe('createCoopSession (N-AC-27)', () => {
  it('starts connecting with createFarm(0) and asks the connector to create or join', () => {
    const host = make({ kind: 'host', save: null })
    expect(host.session.state()).toEqual(createFarm(0))
    expect(host.session.status()).toMatchObject({ phase: 'connecting', roomCode: null, players: [], isHost: true, canRetry: false })
    expect(host.connector.calls[0]?.kind).toBe('create')
    expect(host.connector.calls[0]?.args[0]).toMatchObject({ v: PROTOCOL_VERSION, playerId: HOST, name: 'Ada', save: null })

    const guest = make({ kind: 'guest', code: ' ab-c d23 ' })
    expect(guest.connector.calls[0]).toMatchObject({ kind: 'join', args: ['ABCD23', { playerId: GUEST }] })
    expect(guest.session.status().isHost).toBe(false)
  })

  it('becomes running only when the local player appears in the state', async () => {
    const { session, connector } = make({ kind: 'host', save: null })
    const handle = new FakeHandle('ABC234', 'tok')
    await connector.settle(0, handle)
    expect(session.status().phase).toBe('connecting')
    handle.setState(farmWith([GUEST]))
    session.frame(0)
    expect(session.status().phase).toBe('connecting')
    handle.setState(farmWith([GUEST, HOST]))
    session.frame(0)
    expect(session.status()).toMatchObject({ phase: 'running', roomCode: 'ABC234', reasonCode: null, reason: null })
    expect(session.status().players.map((p) => [p.id, p.isLocal, p.isHost])).toEqual([[HOST, true, true], [GUEST, false, false]])
  })

  it('sends store and sortBag like any action and passes the clearing events on (clearing.md rules 6.6 and 7.1)', async () => {
    const { session, handle } = await running()
    const store = { type: 'store', to: 'chest', tx: 10, ty: 11, slot: 9, item: 'wood', count: 4 } as const
    session.send(store)
    session.send({ type: 'sortBag' })
    expect(handle.acts()).toEqual([{ seq: 1, action: store }, { seq: 2, action: { type: 'sortBag' } }])
    const at = { t: 100, playerId: HOST, tx: 10, ty: 11 }
    const events: GameEvent[] = [
      { type: 'objectHit', ...at, kind: 'rock', left: 0 },
      { type: 'chestPlaced', ...at },
      { type: 'stored', ...at, to: 'chest', item: 'wood', count: 4 },
      { type: 'chestLifted', ...at },
      { type: 'harvested', ...at, crop: 'larkspindle', count: 1, bonus: false, regrows: false, seedBack: true },
    ]
    handle.emit('events', { t: 100, events })
    expect(session.frame(1)).toEqual(events)
  })

  it('sends tend like any action and passes the stock events on (stock.md rule 12.4)', async () => {
    const { session, handle } = await running()
    session.send({ type: 'tend', tx: 10, ty: 11 })
    expect(handle.acts()).toEqual([{ seq: 1, action: { type: 'tend', tx: 10, ty: 11 } }])
    const at = { t: 100, playerId: HOST, tx: 10, ty: 11 }
    const events: GameEvent[] = [
      { type: 'placed', ...at, item: 'pen' },
      { type: 'fed', ...at, item: 'feedMix', count: 8, servings: 8 },
      { type: 'tended', ...at, species: 'quibbin', happiness: 50 },
      { type: 'collected', ...at, item: 'quibbinEgg', count: 1 },
      { type: 'composted', ...at, kind: 'rich' },
      { type: 'lifted', ...at, item: 'quibbinCrate' },
      { type: 'rejected', t: 100, playerId: HOST, intent: 'tend', reason: 'nothingToTend' },
    ]
    handle.emit('events', { t: 100, events })
    expect(session.frame(1)).toEqual(events)
  })

  it('sends cast and reel without predicting them, shows both lines, and passes the pantry events on (pantry.md rules 2 and 10)', async () => {
    const { session, handle } = await running()
    session.send({ type: 'cast', tx: 10, ty: 11 })
    expect(session.state().players[HOST]?.line).toBeNull()
    const s = farmWith([HOST, GUEST])
    const line = { tx: 10, ty: 11, biteAt: 5000 }
    for (const id of [HOST, GUEST]) Object.assign(s.players[id] ?? {}, { line })
    handle.setState(s)
    session.frame(1)
    session.send({ type: 'reel', hits: 3 })
    session.frame(2)
    // The own line stays until the server takes it in.
    expect([HOST, GUEST].map((id) => session.state().players[id]?.line)).toEqual([line, line])
    expect(handle.acts()).toEqual([{ seq: 1, action: { type: 'cast', tx: 10, ty: 11 } }, { seq: 2, action: { type: 'reel', hits: 3 } }])
    const at = { t: 100, playerId: HOST, tx: 10, ty: 11 }
    const events: GameEvent[] = [
      { type: 'lineCast', ...at },
      { type: 'reeled', ...at, fish: 'wickfin', rarity: 'epic' },
      { type: 'reeled', ...at, fish: null },
      { type: 'placed', ...at, item: 'emberBox' },
      { type: 'machineLoaded', ...at, kind: 'emberBox', item: 'wickfin', rarity: 'epic' },
      { type: 'collected', ...at, item: 'wickfinSmoked', count: 1, rarity: 'epic' },
      { type: 'rejected', t: 100, playerId: HOST, intent: 'reel', reason: 'noBite' },
    ]
    handle.emit('events', { t: 100, events })
    expect(session.frame(3)).toEqual(events)
  })

  it('sends paintHouse and wearCoat, shows the colours of the next patch, and passes the ledger events on (ledger.md rules 6 and 10)', async () => {
    const { session, handle } = await running()
    session.send({ type: 'paintHouse', colour: 'pond' })
    session.send({ type: 'wearCoat', colour: 'rust' })
    expect(handle.acts()).toEqual([{ seq: 1, action: { type: 'paintHouse', colour: 'pond' } }, { seq: 2, action: { type: 'wearCoat', colour: 'rust' } }])
    const s = farmWith([HOST, GUEST])
    s.house = 'pond'
    Object.assign(s.players[HOST] ?? {}, { coat: 'rust' })
    handle.setState(s)
    const events: GameEvent[] = [
      { type: 'housePainted', t: 100, playerId: HOST, colour: 'pond' },
      { type: 'goalDone', t: 100, goal: 3, stamps: 6 },
      {
        type: 'dayEnded', t: 100, earnings: 0, breakdown: [], passedOut: [], forced: false, year: 2, season: 'spring', day: 1, weather: 'clear', paidBack: 0, tallies: [], seasonTallies: [], unfed: 0,
        skillUps: [{ line: 'water', level: 1 }],
        yearEnd: { year: 1, size: 2, progress: [0, 1, 2, 3, 4], tallies: [] },
      },
      { type: 'rejected', t: 100, playerId: HOST, intent: 'wearCoat', reason: 'colourLocked' },
    ]
    handle.emit('events', { t: 100, events })
    expect(session.frame(1)).toEqual(events)
    expect([session.state().house, session.state().players[HOST]?.coat, session.state().players[GUEST]?.coat]).toEqual(['pond', 'rust', 'own'])
  })

  it('drops send outside running and a repeated stop, sends a repeated direction, and numbers seq from 1', async () => {
    const { session, connector } = make({ kind: 'host', save: null })
    session.send({ type: 'selectSlot', slot: 1 })
    const handle = new FakeHandle('ABC234', 'tok')
    await connector.settle(0, handle)
    session.send({ type: 'selectSlot', slot: 1 })
    expect(handle.sent).toHaveLength(0)
    handle.setState(farmWith([HOST]))
    session.send({ type: 'move', run: false, dx: 1, dy: 0 })
    session.send({ type: 'move', run: false, dx: 1, dy: 0 })
    session.send({ type: 'selectSlot', slot: 2 })
    session.send({ type: 'move', run: false, dx: 0, dy: 0 })
    session.send({ type: 'move', run: false, dx: 0, dy: 0 })
    session.send({ type: 'move', run: false, dx: 1, dy: 0 })
    expect(handle.acts().map((a) => [a.seq, a.action.type])).toEqual([[1, 'move'], [2, 'move'], [3, 'selectSlot'], [4, 'move'], [5, 'move']])
  })

  it('frame returns received events once, in order; rejected reach only their player', async () => {
    const { session, handle } = await running()
    const tilled = { type: 'tilled', t: 110, playerId: HOST, tx: 4, ty: 6 }
    const mine = { type: 'rejected', t: 110, playerId: HOST, intent: 'useItem', reason: 'outOfReach' }
    const theirs = { type: 'rejected', t: 110, playerId: GUEST, intent: 'useItem', reason: 'outOfReach' }
    handle.emit('events', { t: 110, events: [tilled, theirs, mine] })
    handle.emit('events', { t: 120, events: [{ type: 'dayEnded', t: 120, earnings: 0, breakdown: [], passedOut: [], forced: false, year: 1, season: 'spring', day: 2, weather: 'clear', paidBack: 0, tallies: [], seasonTallies: null, unfed: 0, skillUps: [], yearEnd: null }] })
    handle.emit('events', 'garbage')
    const first = session.frame(10)
    expect(first.map((e: GameEvent) => e.type)).toEqual(['tilled', 'rejected', 'dayEnded'])
    expect((first[1] as { playerId: string }).playerId).toBe(HOST)
    expect(session.frame(20)).toEqual([])
  })

  it('the host stores every valid snapshot and sets savedAt; a guest never stores', async () => {
    const host = await running()
    const save = toSave(farmWith([HOST]))
    expect(host.session.status().savedAt).toBeNull()
    host.clock.wall = 9999
    host.handle.emit('snapshot', { reason: 'dayEnd', save })
    host.handle.emit('snapshot', { reason: 'dayEnd', save: { nonsense: true } })
    expect(host.stored).toEqual([save])
    expect(host.session.status().savedAt).toBe(9999)

    const guest = await running({ kind: 'guest', code: 'ABC234' })
    guest.handle.emit('snapshot', { reason: 'dayEnd', save })
    expect(guest.stored).toEqual([])
    expect(guest.session.status().savedAt).toBeNull()
  })

  it('host dispose sends requestSave, then leaves when the snapshot is stored; idempotent', async () => {
    const { session, handle, stored } = await running()
    session.dispose()
    session.dispose()
    expect(handle.sent.map((m) => m.type)).toEqual(['requestSave'])
    expect(handle.left).toBe(0)
    expect(session.status()).toMatchObject({ phase: 'ended', reasonCode: null })
    handle.emit('snapshot', { reason: 'request', save: toSave(farmWith([HOST])) })
    expect(stored).toHaveLength(1)
    expect(handle.left).toBe(1)
    handle.drop(1000)
    expect(session.status().phase).toBe('ended')
  })

  it('host dispose leaves after SAVE_FLUSH_TIMEOUT_MS when no snapshot comes', async () => {
    const { session, handle, connector } = await running()
    session.dispose()
    expect(connector.timers.map((t) => t.ms)).toEqual([2000])
    connector.timers[0]?.fn()
    expect(handle.left).toBe(1)
    handle.emit('snapshot', { reason: 'request', save: toSave(farmWith([HOST])) })
    expect(handle.left).toBe(1)
  })

  it('guest dispose leaves at once', async () => {
    const { session, handle } = await running({ kind: 'guest', code: 'ABC234' })
    session.dispose()
    expect(handle.sent).toHaveLength(0)
    expect(handle.left).toBe(1)
  })

  it('a connect result after dispose is left at once', async () => {
    const { session, connector } = make({ kind: 'guest', code: 'ABC234' })
    session.dispose()
    const handle = new FakeHandle('ABC234', 'tok')
    await connector.settle(0, handle)
    expect(handle.left).toBe(1)
    expect(session.status().phase).toBe('ended')
  })
})

describe('connection handling (N-AC-26, N-AC-27, N-AC-28)', () => {
  it('maps connect errors to reasons and offers retry', async () => {
    const a = make({ kind: 'guest', code: 'ZZZZZZ' })
    await a.connector.fail(0, { code: 522, message: 'room "ZZZZZZ" not found' })
    expect(a.session.status()).toMatchObject({ phase: 'error', reasonCode: 'notFound', canRetry: true })
    expect(a.session.status().reason).toBe('No farm has that code. Check it and try again.')

    const b = make({ kind: 'host', save: null })
    await b.connector.fail(0, { code: 4100, message: 'v' })
    expect(b.session.status().reasonCode).toBe('version')
  })

  it('a guest code that cannot be a code fails as notFound without calling the server', () => {
    const { session, connector } = make({ kind: 'guest', code: 'ABC0EF' })
    expect(connector.calls).toHaveLength(0)
    expect(session.status()).toMatchObject({ phase: 'error', reasonCode: 'notFound' })
  })

  it('shows waking after 4000 ms, retries when unreachable, and times out', async () => {
    const { session, connector, clock } = make({ kind: 'host', save: null })
    await connector.fail(0, new TypeError('fetch failed'))
    clock.now = 1000
    session.frame(1000)
    expect(connector.calls).toHaveLength(2)
    session.frame(4000)
    expect(session.status()).toMatchObject({ phase: 'waking', reasonCode: 'waking' })
    expect(session.status().reason).toBe('Waking the farm server. This can take a minute.')
    session.frame(120000)
    expect(session.status()).toMatchObject({ phase: 'error', reasonCode: 'timeout', canRetry: true })
  })

  it('an attempt that never settles fails after 30000 ms and its late result is left', async () => {
    const { session, connector, clock } = make({ kind: 'host', save: null })
    clock.now = 30000
    session.frame(30000)
    expect(session.status().phase).toBe('waking')
    const late = new FakeHandle('ABC234', 'tok')
    await connector.settle(0, late)
    expect(late.left).toBe(1)
    expect(session.status().phase).toBe('waking')
  })

  it('a close after ended gives phase ended with its reason', async () => {
    const { session, handle } = await running({ kind: 'guest', code: 'ABC234' })
    handle.emit('ended', { reason: 'hostLeft' })
    handle.drop(1000)
    expect(session.status()).toMatchObject({ phase: 'ended', reasonCode: 'hostLeft' })
    expect(session.status().reason).toBe('The host left, so the farm closed.')
  })

  it('close 4001 gives serverShutdown', async () => {
    const { session, handle } = await running()
    handle.drop(4001)
    expect(session.status()).toMatchObject({ phase: 'ended', reasonCode: 'serverShutdown' })
  })

  it('close 4103 gives duplicate and makes no reconnect call', async () => {
    const { session, handle, connector } = await running()
    handle.drop(4103)
    expect(session.status()).toMatchObject({ phase: 'ended', reasonCode: 'duplicate' })
    expect(session.status().reason).toBe('You are already on this farm in another tab.')
    expect(connector.calls.filter((c) => c.kind === 'reconnect')).toHaveLength(0)
  })

  it('another close gives reconnecting, then running again on a new handle', async () => {
    const { session, handle, connector } = await running()
    session.send({ type: 'move', run: false, dx: 1, dy: 0 })
    handle.drop(1006)
    expect(session.status()).toMatchObject({ phase: 'reconnecting', reasonCode: 'reconnecting' })
    expect(connector.calls[1]).toMatchObject({ kind: 'reconnect', args: ['ABC234:tok'] })
    session.send({ type: 'move', run: false, dx: 0, dy: 1 })
    expect(handle.acts()).toHaveLength(1)
    const next = new FakeHandle('ABC234', 'ABC234:tok2')
    await connector.settle(1, next)
    next.setState(farmWith([HOST]))
    session.frame(10)
    expect(session.status().phase).toBe('running')
    session.send({ type: 'move', run: false, dx: 1, dy: 0 })
    expect(next.acts().map((a) => a.seq)).toEqual([2])
    handle.drop(1006)
    expect(session.status().phase).toBe('running')
  })

  it('after a reconnect the player eases from where it was drawn, although the unsent moves are forgotten', async () => {
    const { session, handle, connector, clock } = await running()
    const x0 = session.state().players[HOST]?.x ?? 0
    const drawnAt = (ms: number): number => {
      clock.now = ms
      session.frame(ms)
      return session.state().players[HOST]?.x ?? 0
    }
    session.send({ type: 'move', run: false, dx: 1, dy: 0 }) // turns
    session.send({ type: 'move', run: false, dx: 1, dy: 0 }) // walks
    const before = drawnAt(100)
    expect(before).toBeGreaterThan(x0)
    handle.drop(1006)
    const next = new FakeHandle('ABC234', 'ABC234:tok2')
    await connector.settle(1, next)
    next.setState(farmWith([HOST])) // the server got neither: still facing down, so rule 13.4 does not clamp x
    expect(drawnAt(100)).toBe(before)
    const easing = drawnAt(150)
    expect(easing).toBeGreaterThan(x0)
    expect(easing).toBeLessThan(before)
    expect(drawnAt(1000)).toBe(x0)
  })

  it('a move sent on the new connection before its first state is still predicted', async () => {
    const { session, handle, connector, clock } = await running()
    const y0 = session.state().players[HOST]?.y ?? 0
    handle.drop(1006)
    const next = new FakeHandle('ABC234', 'ABC234:tok2')
    await connector.settle(1, next)
    session.send({ type: 'move', run: false, dx: 0, dy: 1 })
    next.setState(farmWith([HOST]))
    clock.now = 100
    session.frame(100)
    expect(session.state().players[HOST]?.y).toBeGreaterThan(y0)
  })

  it('gives up with lost when reconnecting fails', async () => {
    const { session, handle, connector } = await running()
    handle.drop(1006)
    await connector.fail(1, { code: 4000, message: 'expired' })
    expect(session.status()).toMatchObject({ phase: 'error', reasonCode: 'lost' })
  })
})

describe('state for drawing (N-AC-24, N-AC-25)', () => {
  it('predicts the local player and keeps one object between frames', async () => {
    const { session, handle, clock } = await running()
    const base = farmWith([HOST])
    const x0 = base.players[HOST]?.x ?? 0
    clock.now = 0
    handle.setState(base)
    session.frame(0)
    session.send({ type: 'move', run: false, dx: 1, dy: 0 }) // turns
    session.send({ type: 'move', run: false, dx: 1, dy: 0 }) // walks
    clock.now = 100
    session.frame(100)
    const first = session.state()
    expect(session.state()).toBe(first)
    expect(first.players[HOST]?.x).toBeGreaterThan(x0)
    expect(first.players[HOST]?.facing).toBe('right')
    expect(first.players[HOST]?.moveX).toBe(1)
    session.frame(110)
    expect(session.state()).not.toBe(first)
  })

  /**
   * Walks right from `t` 0 against a server that steps and patches every 50 ms, with `latency` real ms on the way to it,
   * and lets go when `letGo` says so (asked every ms, with the x of the last frame). `lag` is how far the shown x trails
   * the server's own walk, at each frame of the walk after its first 600 ms; `after` is the x of each frame since then.
   */
  async function walkRight(fps: number, first: number, latency: number, letGo: (t: number, shown: number, x0: number) => boolean) {
    const { session, handle, clock } = await running()
    const server = farmWith([HOST])
    const x0 = server.players[HOST]?.x ?? 0
    const sent: { seq: number; dx: -1 | 0 | 1; at: number; tile?: number }[] = []
    let lastSeq = 0
    const press = (dx: -1 | 0 | 1) => {
      session.send({ type: 'move', run: false, dx, dy: 0 })
      sent.push({ seq: handle.acts().length, dx, at: clock.now + latency, tile: handle.acts().at(-1)?.tile })
    }
    const lag: number[] = []
    const after: number[] = []
    let released = false
    let frameAt = first
    let settledAt = 0
    let shownAt = 0
    let shown = x0
    let previous = x0
    for (let t = 0; t <= 6000; t += 1) {
      clock.now = t
      if (t === 0) { press(1); press(1) } // turns, then walks
      if (!released && letGo(t, shown, x0)) { press(0); released = true }
      if (t % 50 === 0) {
        const due = sent.filter((m) => m.at <= t && m.seq > lastSeq)
        // Rule 13.1: a move runs at the game time it arrived.
        const moves = due.map((m) => ({ type: 'move' as const, t: Math.max(server.time, Math.min(100 + Math.floor(m.at / 10) * 10, 90 + t)), playerId: HOST, dx: m.dx, dy: 0 as const, run: false }))
        lastSeq = due.at(-1)?.seq ?? lastSeq
        // Rule 13.1a: a step the move was meant to prevent is taken back first.
        const ready: typeof moves = []
        moves.forEach((m, i) => {
          if (m.t > (ready[0]?.t ?? server.time)) advance(server, ready.splice(0), m.t)
          stepBack(server, m, due[i]?.tile ?? -1, STEP_BACK_MS)
          ready.push(m)
        })
        advance(server, ready, 100 + t)
        handle.setState(server, { [HOST]: { connected: true, lastSeq } })
        const x = server.players[HOST]?.x ?? 0
        if (x !== previous) settledAt = t
        previous = x
      }
      if (t >= frameAt) {
        frameAt += 1000 / fps
        session.frame(t)
        shown = session.state().players[HOST]?.x ?? 0
        if (released) after.push(shown)
        // 4 units a ms since the last patch.
        if (!released && t >= 600) lag.push(previous + (t % 50) * 4 - shown)
        if (shown !== previous) shownAt = 0
        else if (shownAt === 0) shownAt = t
      }
    }
    return { x0, end: previous, shown, lag, after, settleMs: shownAt - settledAt }
  }

  // Rule 13.4: an offset decays over CORRECTION_MS (150) and each 50 ms patch restarts it from what is shown, so two
  // thirds remain per patch: the largest one (SNAP_UNITS) is gone in under 20 patches, at any frame rate.
  // [frames per second, real ms of the first frame]; 20 fps from 1 puts every frame just after a patch.
  it.each([[60, 0], [19, 0], [20, 1]] as const)('settles on the tile centre after a walk at %i fps from %i ms', async (fps, first) => {
    const { x0, end, shown, settleMs } = await walkRight(fps, first, 60, (t) => t === 600)
    expect(end).toBeGreaterThan(x0)
    expect((end - 500) % 1000).toBe(0)
    expect(shown).toBe(end)
    expect(settleMs).toBeLessThanOrEqual(1000)
  })

  // The first frame moves over one 50 ms patch, so frames fall everywhere between two patches.
  const RATES = [60, 16].flatMap((fps) => [0, 11, 23, 37, 49].map((first) => [fps, first] as const))

  it.each(RATES)('shows a steady walk within one tick of the server at %i fps from %i ms', async (fps, first) => {
    const { lag } = await walkRight(fps, first, 40, (t) => t === 2000)
    expect(lag.length).toBeGreaterThan(20)
    expect(Math.max(...lag.map(Math.abs))).toBeLessThanOrEqual(40)
  })

  it.each(RATES)('ends on the tile the player is seen to reach when the key goes up at %i fps from %i ms', async (fps, first) => {
    // Two tiles, let go at the last frame that shows a quarter tile or more to go: that is 62 ms, and the key needs 40 to
    // reach the server, so it stops in the same step. Later stops: the next tests.
    const { x0, end, shown } = await walkRight(fps, first, 40, (_, x, from) => x > from + 2000 - 250 - 4000 / fps)
    expect([end, shown]).toEqual([x0 + 2000, x0 + 2000])
  })

  // Rule 13.1a: let go at the last frame before the second centre; the server starts the next step before it hears of it.
  it.each([[60, 0], [60, 23], [30, 11]].flatMap(([fps, first]) => [60, 150].map((latency) => [fps, first, latency] as const)))(
    'a late stop ends on the tile the player saw with no correction, at %i fps from %i ms with %i ms on the way',
    async (fps, first, latency) => {
      const { x0, end, shown, after } = await walkRight(fps, first, latency, (_, x, from) => x > from + 2000 - 8000 / fps)
      expect([end, shown]).toEqual([x0 + 2000, x0 + 2000])
      // Forward to the centre and never past it or back.
      expect(after).toEqual([...after].sort((a, b) => a - b))
    },
  )

  it('a stop later than STEP_BACK_MS walks one more tile, as before', async () => {
    const { x0, end, shown } = await walkRight(60, 0, STEP_BACK_MS + 40, (_, x, from) => x > from + 2000 - 60)
    expect([end, shown]).toEqual([x0 + 3000, x0 + 3000])
  })

  it('sends the tile the farmer is seen to stop on with a move, and with nothing else', async () => {
    const { session, handle, clock } = await running()
    session.send({ type: 'move', run: false, dx: 0, dy: 1 }) // spawn 0 is tile (4,5), facing down
    clock.now = 100
    session.frame(100)
    session.send({ type: 'move', run: false, dx: 0, dy: 0 })
    session.send({ type: 'selectSlot', slot: 1 })
    expect(handle.acts().map((a) => a.tile)).toEqual([tileIndex(4, 5), tileIndex(4, 6), undefined])
  })

  it('interpolates a remote player between patches', async () => {
    const { session, handle, clock } = await running({ kind: 'guest', code: 'ABC234' })
    const a = farmWith([HOST, GUEST], 1000)
    const b = farmWith([HOST, GUEST], 1050)
    const hostX = a.players[HOST]?.x ?? 0
    ;(b.players[HOST] as { x: number }).x = hostX + 200
    clock.now = 0
    handle.setState(a)
    clock.now = 50
    handle.setState(b)
    clock.now = 50
    // render time = serverNow - 100; serverNow(150) = 1050 + 100 = 1150 -> render 1050 -> last sample
    session.frame(150)
    expect(session.state().players[HOST]?.x).toBe(hostX + 200)
    // render time 1020 would be between: serverNow = 1120 at real 120 -> not reachable without extrapolation; check the first
    session.frame(50)
    expect(session.state().players[HOST]?.x).toBeLessThanOrEqual(hostX + 200)
    expect(session.state().players[HOST]?.x).toBeGreaterThanOrEqual(hostX)
  })

  it('a removed remote player disappears from the state', async () => {
    const { session, handle } = await running({ kind: 'guest', code: 'ABC234' })
    handle.setState(farmWith([GUEST], 150))
    session.frame(20)
    expect(Object.keys(session.state().players)).toEqual([GUEST])
    expect(session.status().players.map((p) => p.id)).toEqual([GUEST])
  })
})
