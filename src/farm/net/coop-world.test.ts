import { describe, expect, it } from 'vitest'
import { advance, createFarm, DEFAULT_SETTINGS } from '../engine/index.ts'
import type { FarmState } from '../engine/index.ts'
import { ACCOUNT_PROTOCOL_VERSION, applyToSchema, ERR, FarmRoomState, PROTOCOL_VERSION } from '../protocol/index.ts'
import type { CreateOptions, FarmRoomStateType, JoinOptions, MemberMeta } from '../protocol/index.ts'
import { classifyError } from './connection.ts'
import { createCoopSession } from './coop-session.ts'
import type { CoopOptions, RoomConnector, RoomHandle } from './coop-session.ts'

const ME = 'a'.repeat(32)

function farmWith(ids: string[]): FarmState {
  const s = createFarm(7)
  advance(s, ids.map((id, i) => ({ type: 'join' as const, t: 0, playerId: id, name: `P${i}`, record: null })), 100)
  return s
}

class Handle implements RoomHandle {
  readonly state: FarmRoomStateType = new FarmRoomState()
  readonly sent: string[] = []
  left = 0
  private got = false
  private patch: (() => void)[] = []
  private msg = new Map<string, (p: unknown) => void>()
  private close: ((code: number) => void)[] = []
  readonly code: string
  readonly reconnectionToken: string
  constructor(code: string) {
    this.code = code
    this.reconnectionToken = `${code}:tok`
  }
  hasState(): boolean { return this.got }
  send(type: 'act' | 'requestSave'): void { this.sent.push(type) }
  leave(): void { this.left += 1 }
  onPatch(l: () => void): void { this.patch.push(l) }
  onMessage(type: string, l: (p: unknown) => void): void { this.msg.set(type, l) }
  onClose(l: (code: number) => void): void { this.close.push(l) }
  run(meta: Record<string, MemberMeta> = { [ME]: { connected: true, lastSeq: 0 } }): void {
    applyToSchema(farmWith([ME]), { hostId: '', timeScale: 1, members: meta }, this.state)
    this.got = true
    for (const l of this.patch) l()
  }
  emit(type: string, payload: unknown): void { this.msg.get(type)?.(payload) }
  drop(code: number): void { for (const l of this.close) l(code) }
}

interface Call { kind: 'open' | 'create' | 'join' | 'reconnect'; args: unknown[] }

class Connector implements RoomConnector {
  calls: Call[] = []
  private waiting: { resolve(v: never): void; reject(e: unknown): void }[] = []
  private next<T>(kind: Call['kind'], ...args: unknown[]): Promise<T> {
    this.calls.push({ kind, args })
    return new Promise<T>((resolve, reject) => { this.waiting.push({ resolve: resolve as (v: never) => void, reject }) })
  }
  openWorld(o: CreateOptions): Promise<string> { return this.next('open', o) }
  create(o: CreateOptions): Promise<RoomHandle> { return this.next('create', o) }
  join(code: string, o: JoinOptions): Promise<RoomHandle> { return this.next('join', code, o) }
  reconnect(token: string): Promise<RoomHandle> { return this.next('reconnect', token) }
  after(): void {}
  async code(i: number, code: string): Promise<void> { this.waiting[i]?.resolve(code as never); await tick() }
  async ok(i: number, h: Handle): Promise<void> { this.waiting[i]?.resolve(h as never); await tick() }
  async fail(i: number, e: unknown): Promise<void> { this.waiting[i]?.reject(e); await tick() }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

function make(role: CoopOptions['role'], extra: Partial<CoopOptions> = {}) {
  const connector = new Connector()
  const stored: unknown[] = []
  let tokens = 0
  const session = createCoopSession({
    url: 'http://x',
    playerId: ME,
    name: 'Ada',
    role,
    storeSave: (s) => stored.push(s),
    now: () => 0,
    wallNow: () => 1,
    connect: () => connector,
    token: async () => `tok${(tokens += 1)}`,
    ...extra,
  })
  return { session, connector, stored, tokens: () => tokens }
}

const NEW_FARM = { settings: { ...DEFAULT_SETTINGS, energy: 150 as const }, startingGold: 500 }
const WORLD = { kind: 'world', world: { open: 'u1-0' } } as const

describe('co-op session with a saved world (W-AC-15)', () => {
  it('asks the world route with the account version, a fresh token, the world choice and no save', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    expect(connector.calls[0]).toMatchObject({ kind: 'open', args: [{ v: ACCOUNT_PROTOCOL_VERSION, playerId: ME, name: 'Ada', token: 'tok1', save: null, world: { open: 'u1-0' } }] })
    expect(session.status()).toMatchObject({ phase: 'connecting', isHost: false })
  })

  it('joins the room code the route answers and joins it with the account version and token', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    await connector.code(0, 'abc-d23')
    expect(connector.calls[1]).toMatchObject({ kind: 'join', args: ['ABCD23', { v: ACCOUNT_PROTOCOL_VERSION, playerId: ME, name: 'Ada', token: 'tok2' }] })
    const handle = new Handle('ABCD23')
    await connector.ok(1, handle)
    handle.run()
    session.frame(0)
    expect(session.status()).toMatchObject({ phase: 'running', roomCode: 'ABCD23' })
  })

  it('AL-AC-36 sends the same chosen settings with every ask for one new world', async () => {
    const { connector } = make({ kind: 'world', world: { create: 'Ours', key: 'b'.repeat(32) } }, { newFarm: NEW_FARM })
    await tick()
    await connector.code(0, 'abcd23')
    await connector.fail(1, { code: 522, message: 'room not found' })
    await tick()
    const opens = connector.calls.filter((c) => c.kind === 'open')
    expect(opens).toHaveLength(2)
    for (const call of opens) expect(call.args[0]).toMatchObject(NEW_FARM)
  })

  it('opens again when that room has closed in between, at most 3 times', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    const notFound = { code: 522, message: 'room not found' }
    for (let round = 0; round < 2; round += 1) {
      await connector.code(round * 2, 'ABCD23')
      expect(connector.calls[round * 2 + 1]?.kind).toBe('join')
      await connector.fail(round * 2 + 1, notFound)
      expect(connector.calls[round * 2 + 2]?.kind).toBe('open')
    }
    await connector.code(4, 'ABCD23')
    await connector.fail(5, notFound)
    expect(connector.calls).toHaveLength(6)
    expect(session.status()).toMatchObject({ phase: 'error', reasonCode: 'notFound' })
  })

  it('treats worldBusy as the server waking: it retries', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    await connector.fail(0, { code: ERR.worldBusy, message: 'busy' })
    expect(session.status().phase).toBe('connecting')
    session.frame(1500)
    await tick()
    expect(connector.calls.map((c) => c.kind)).toEqual(['open', 'open'])
    expect(connector.calls[1]?.args[0]).toMatchObject({ token: 'tok2' })
  })

  it('classifies the account codes as status reasons', () => {
    const cases: [number, string][] = [
      [ERR.auth, 'auth'], [ERR.notMember, 'notMember'], [ERR.accountsOff, 'accountsOff'], [ERR.worldLimit, 'worldLimit'],
      [ERR.memberLimit, 'memberLimit'], [ERR.newerSave, 'newerSave'], [ERR.cloudDown, 'cloudDown'], [ERR.badSave, 'badSave'],
    ]
    for (const [code, kind] of cases) expect(classifyError({ code, message: '' })).toEqual({ kind })
    expect(classifyError({ code: ERR.worldBusy, message: '' })).toEqual({ kind: 'unreachable' })
  })

  it('shows a refusal as a reason with its text', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    await connector.fail(0, { code: ERR.notMember, message: 'no' })
    expect(session.status()).toMatchObject({ phase: 'error', reasonCode: 'notMember', canRetry: true })
    expect(session.status().reason).toMatch(/not a member/)
  })

  it('counts a failed token fetch as unreachable and tries again', async () => {
    let calls = 0
    const { session, connector } = make(WORLD, {
      token: async () => {
        calls += 1
        if (calls === 1) throw new Error('refresh failed')
        return 'late'
      },
    })
    await tick()
    expect(connector.calls).toHaveLength(0)
    expect(session.status().phase).toBe('connecting')
    session.frame(1500)
    await tick()
    expect(connector.calls[0]?.args[0]).toMatchObject({ token: 'late' })
  })

  it('feeds cloud messages into status().cloud and shows offline while reconnecting', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    const handle = new Handle('ABCD23')
    await connector.code(0, 'ABCD23')
    await connector.ok(1, handle)
    handle.run()
    expect(session.status().cloud).toBeUndefined()
    handle.emit('cloud', { state: 'saved', at: 1234 })
    expect(session.status().cloud).toEqual({ state: 'saved', at: 1234 })
    handle.emit('cloud', { state: 'nonsense', at: 1 })
    expect(session.status().cloud).toEqual({ state: 'saved', at: 1234 })
    handle.emit('cloud', { state: 'failed', at: 1234 })
    expect(session.status().cloud?.state).toBe('failed')
    handle.drop(1006)
    expect(session.status().phase).toBe('reconnecting')
    expect(session.status().cloud).toEqual({ state: 'offline', at: 1234 })
  })

  it('ends with worldLost when the server says so', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    const handle = new Handle('ABCD23')
    await connector.code(0, 'ABCD23')
    await connector.ok(1, handle)
    handle.run()
    handle.emit('ended', { reason: 'worldLost' })
    handle.drop(1000)
    expect(session.status()).toMatchObject({ phase: 'ended', reasonCode: 'worldLost' })
  })

  it('never stores a save for a world, and leaves at once on dispose', async () => {
    const { session, connector, stored } = make(WORLD)
    await tick()
    const handle = new Handle('ABCD23')
    await connector.code(0, 'ABCD23')
    await connector.ok(1, handle)
    handle.run()
    session.frame(0)
    handle.emit('snapshot', { reason: 'dayEnd', save: {} })
    session.dispose()
    expect(stored).toEqual([])
    expect(handle.sent).not.toContain('requestSave')
    expect(handle.left).toBe(1)
  })

  it('a signed-in guest joins by code with the account version; others send exactly the old options', async () => {
    const guest = make({ kind: 'guest', code: 'ab-cd23' })
    await tick()
    expect(guest.connector.calls[0]).toEqual({ kind: 'join', args: ['ABCD23', { v: ACCOUNT_PROTOCOL_VERSION, playerId: ME, name: 'Ada', token: 'tok1' }] })

    const plain = make({ kind: 'guest', code: 'abcd23' }, { token: undefined })
    expect(plain.connector.calls[0]).toEqual({ kind: 'join', args: ['ABCD23', { v: PROTOCOL_VERSION, playerId: ME, name: 'Ada' }] })

    const host = make({ kind: 'host', save: null }, { newFarm: NEW_FARM })
    expect(host.connector.calls[0]).toEqual({ kind: 'create', args: [{ v: PROTOCOL_VERSION, playerId: ME, name: 'Ada', save: null, ...NEW_FARM }] })
    expect(host.tokens()).toBe(0)
  })

  it('makes no call when the session is disposed while a token is being fetched', async () => {
    let release: (t: string) => void = () => undefined
    const { session, connector } = make(WORLD, { token: () => new Promise<string>((r) => { release = r }) })
    await tick()
    session.dispose()
    release('late')
    await tick()
    expect(connector.calls).toHaveLength(0)
  })

  it('makes no join after a worldOpen when disposed during the second token fetch', async () => {
    let n = 0
    let release: (t: string) => void = () => undefined
    const { session, connector } = make(WORLD, {
      token: () => (n += 1) === 1 ? Promise.resolve('t1') : new Promise<string>((r) => { release = r }),
    })
    await tick()
    await connector.code(0, 'ABCD23')
    session.dispose()
    release('t2')
    await tick()
    expect(connector.calls.map((c) => c.kind)).toEqual(['open'])
  })

  it('makes no join when disposed while the world route is being asked', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    session.dispose()
    await connector.code(0, 'ABCD23')
    await tick()
    expect(connector.calls.map((c) => c.kind)).toEqual(['open'])
  })

  it('retries a network failure of the route with the same create key, and never uses the SDK create', async () => {
    const world = { create: 'Home', key: 'k'.repeat(32) }
    const { session, connector } = make({ kind: 'world', world })
    await tick()
    await connector.fail(0, new TypeError('Failed to fetch'))
    expect(session.status().phase).toBe('connecting')
    session.frame(1500)
    await tick()
    expect(connector.calls.map((c) => c.kind)).toEqual(['open', 'open'])
    expect(connector.calls[1]?.args[0]).toMatchObject({ world, token: 'tok2' })
    await connector.code(1, 'ABCD23')
    await connector.ok(2, new Handle('ABCD23'))
    expect(connector.calls.map((c) => c.kind)).toEqual(['open', 'open', 'join'])
  })

  it('shows cloudDown from the route as a reason', async () => {
    const { session, connector } = make(WORLD)
    await tick()
    await connector.fail(0, { code: ERR.cloudDown, message: '' })
    expect(session.status()).toMatchObject({ phase: 'error', reasonCode: 'cloudDown' })
  })

  it('passes the full world choice (name and key) on unchanged', async () => {
    const world = { create: 'Home', key: 'k'.repeat(32) }
    const { connector } = make({ kind: 'world', world })
    await tick()
    expect(connector.calls[0]?.args[0]).toMatchObject({ world })
  })
})
