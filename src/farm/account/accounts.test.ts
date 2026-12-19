import { describe, expect, it, vi } from 'vitest'
import { accountPlayerId } from '../protocol/index.ts'
import type { WorldDoc } from '../protocol/index.ts'
import { createAccounts } from './accounts.ts'
import { createFakeData, createFakeProvider } from './fake.ts'
import type { FakeData } from './fake.ts'
import { makeSave, manualTimer, memoryKv, saveWithPlayer, settle } from './test-helpers.ts'
import { AccountError } from './types.ts'
import type { AccountProvider } from './types.ts'

function setup(options: { signedInAs?: string; data?: FakeData; flag?: boolean; configured?: boolean } = {}) {
  const data = options.data ?? createFakeData()
  const provider = createFakeProvider(data, options.signedInAs === undefined ? {} : { signedInAs: options.signedInAs })
  const kv = memoryKv()
  if (options.flag === true) kv.data.set('farm.account', '1')
  const load = vi.fn(async (): Promise<AccountProvider> => provider)
  let n = 0
  const deleteRemote = vi.fn<(token: string) => Promise<void>>(async () => undefined)
  const deleteWorldRemote = vi.fn<(token: string, worldId: string) => Promise<void>>(async (_token, id) => void data.worlds.delete(id))
  const accounts = createAccounts({
    kv,
    loadProvider: options.configured === false ? null : load,
    randomId: () => `id${(n += 1)}`,
    now: () => 5000,
    timer: manualTimer(),
    deleteRemote,
    deleteWorldRemote,
  })
  return { data, provider, kv, load, accounts, deleteRemote, deleteWorldRemote }
}

async function signedUp(s: ReturnType<typeof setup>, email = 'a@b.c') {
  const r = await s.accounts.signUpEmail(email, 'secret1')
  expect(r.ok).toBe(true)
  await settle()
}

describe('accounts: sign-in (W-AC-14)', () => {
  it('does not call the SDK loader for a guest, and stays quiet without a flag', async () => {
    const s = setup()
    s.accounts.start()
    await settle()
    expect(s.load).not.toHaveBeenCalled()
    expect(s.accounts.getState()).toMatchObject({ phase: 'signedOut', user: null, worlds: [] })
    expect(await s.accounts.signOut()).toEqual({ ok: true, value: null })
    expect(s.load).not.toHaveBeenCalled()
  })

  it('is off and says serverOff when nothing is configured', async () => {
    const s = setup({ configured: false })
    expect(s.accounts.getState().phase).toBe('off')
    expect(await s.accounts.signInGoogle()).toEqual({ ok: false, error: 'serverOff' })
  })

  it('loads the SDK on start only when this browser was signed in before, and restores the session', async () => {
    const s = setup({ signedInAs: 'u9', flag: true })
    s.accounts.start()
    expect(s.accounts.getState().phase).toBe('loading')
    await vi.waitFor(() => expect(s.accounts.getState().phase).toBe('signedIn'))
    expect(s.load).toHaveBeenCalledTimes(1)
    const state = s.accounts.getState()
    expect(state.user).toEqual({ uid: 'u9', label: 'u9@fake', playerId: await accountPlayerId('u9') })
  })

  it('a stored session that is gone drops the flag; a failing SDK load gives unavailable', async () => {
    const gone = setup({ flag: true })
    gone.accounts.start()
    await settle()
    expect(gone.accounts.getState().phase).toBe('signedOut')
    expect(gone.kv.data.has('farm.account')).toBe(false)
    const broken = setup({ flag: true })
    broken.load.mockRejectedValue(new Error('chunk failed'))
    broken.accounts.start()
    await settle()
    expect(broken.accounts.getState().phase).toBe('unavailable')
    expect(await broken.accounts.signInGoogle()).toEqual({ ok: false, error: 'offline' })
  })

  it('signs up, signs out and in again, with errors as kinds and calls that never throw', async () => {
    const s = setup()
    expect(await s.accounts.signUpEmail('nope', 'secret1')).toEqual({ ok: false, error: 'badEmail' })
    expect(await s.accounts.signUpEmail('a@b.c', '123')).toEqual({ ok: false, error: 'weakPassword' })
    await signedUp(s)
    expect(s.accounts.getState().phase).toBe('signedIn')
    expect(s.kv.data.get('farm.account')).toBe('1')
    expect(await s.accounts.signOut()).toEqual({ ok: true, value: null })
    expect(s.accounts.getState()).toMatchObject({ phase: 'signedOut', user: null, worlds: [] })
    expect(s.kv.data.has('farm.account')).toBe(false)
    expect(await s.accounts.signInEmail('a@b.c', 'wrong')).toEqual({ ok: false, error: 'badCredentials' })
    expect((await s.accounts.signInEmail('a@b.c', 'secret1')).ok).toBe(true)
    expect(s.accounts.getState().phase).toBe('signedIn')
    s.provider.offline = true
    expect(await s.accounts.sendReset('a@b.c')).toEqual({ ok: false, error: 'offline' })
    expect(await s.accounts.openSolo('x-0')).toMatchObject({ ok: false })
  })

  it('replaces the state object only on a change', async () => {
    const s = setup()
    const seen: unknown[] = []
    const stop = s.accounts.subscribe(() => seen.push(s.accounts.getState()))
    const first = s.accounts.getState()
    expect(s.accounts.getState()).toBe(first)
    await signedUp(s)
    const after = s.accounts.getState()
    expect(s.accounts.getState()).toBe(after)
    await s.accounts.refresh()
    expect(s.accounts.getState()).toEqual(after)
    expect(new Set(seen).size).toBe(seen.length)
    stop()
    const count = seen.length
    await s.accounts.signOut()
    expect(seen.length).toBe(count)
  })
})

describe('accounts: worlds (W-AC-14)', () => {
  it('creates worlds, lists them newest first with their dates, and keeps the member name', async () => {
    const s = setup()
    await signedUp(s)
    const a = await s.accounts.createSolo('First', 'Ada', makeSave(1))
    const b = await s.accounts.createSolo('Second', 'Ada', makeSave(2))
    expect(a.ok && b.ok).toBe(true)
    await settle()
    const state = s.accounts.getState()
    expect(state.worldsPhase).toBe('ready')
    expect(state.worlds.map((w) => w.name)).toEqual(['Second', 'First'])
    expect(state.worlds[0]).toMatchObject({ kind: 'solo', isOwner: true, memberCount: 1, readable: 'ok', source: 'cloud', date: { day: 1 } })
    expect(s.accounts.memberName(state.worlds[0]?.id ?? '')).toBe('Ada')
    expect(s.accounts.memberName('zzz-0')).toBeNull()
    if (a.ok) a.value.close()
    if (b.ok) b.value.close()
  })

  it('refuses a world beyond the tenth and a guest call', async () => {
    const guest = setup()
    expect(await guest.accounts.createSolo('x', 'y', makeSave())).toEqual({ ok: false, error: 'denied' })
    const s = setup()
    await signedUp(s)
    for (let i = 0; i < 10; i += 1) expect((await s.accounts.createSolo(`W${i}`, 'Ada', makeSave(i))).ok).toBe(true)
    expect(await s.accounts.createSolo('W10', 'Ada', makeSave())).toEqual({ ok: false, error: 'worldLimit' })
  })

  it('opens a world, plays it, and the other device sees the save', async () => {
    const s = setup()
    await signedUp(s)
    const made = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (!made.ok) throw new Error('create')
    made.value.store.write(makeSave(40))
    expect(await made.value.flush(1000)).toBe(true)
    made.value.close()
    const reopened = await s.accounts.openSolo(made.value.id)
    expect(reopened.ok && reopened.value.save().gold).toBe(40)
    const device2 = setup({ data: s.data, signedInAs: s.provider.user?.uid ?? '', flag: true })
    device2.accounts.start()
    await vi.waitFor(() => expect(device2.accounts.getState().phase).toBe('signedIn'))
    const there = await device2.accounts.openSolo(made.value.id)
    expect(there.ok && there.value.save().gold).toBe(40)
  })

  it('lists the browser copies and plays them when the cloud is down', async () => {
    const s = setup()
    await signedUp(s)
    const made = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (!made.ok) throw new Error('create')
    made.value.store.write(makeSave(33))
    await made.value.flush(1000)
    made.value.close()
    s.provider.offline = true
    await s.accounts.refresh()
    const state = s.accounts.getState()
    expect(state.worldsPhase).toBe('offline')
    expect(state.worlds).toHaveLength(1)
    expect(state.worlds[0]).toMatchObject({ name: 'Home', source: 'device', kind: 'solo' })
    const open = await s.accounts.openSolo(made.value.id)
    expect(open.ok && open.value.save().gold).toBe(33)
    expect(open.ok && open.value.cloud().state).toBe('offline')
  })

  it('does not list the copies of another account on the same browser', async () => {
    const s = setup()
    await signedUp(s, 'a@b.c')
    const made = await s.accounts.createSolo('Mine', 'Ada', makeSave(1))
    if (made.ok) made.value.close()
    await s.accounts.signOut()
    await signedUp(s, 'c@d.e')
    s.provider.offline = true
    await s.accounts.refresh()
    expect(s.accounts.getState().worlds).toEqual([])
  })

  it('drops the result of a list that finishes after sign-out, and of an older refresh', async () => {
    const s = setup()
    await signedUp(s)
    const made = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (made.ok) made.value.close()
    await settle()
    const real = s.provider.listWorlds.bind(s.provider)
    const gates: { release(): void }[] = []
    s.provider.listWorlds = (): Promise<WorldDoc[]> =>
      new Promise((resolve) => {
        const snapshot = real()
        gates.push({ release: () => void snapshot.then(resolve) })
      })
    const first = s.accounts.refresh()
    const second = s.accounts.refresh()
    expect(gates).toHaveLength(2)
    // newest answer first, then the older one: the older must not win
    s.data.worlds.forEach((w) => (w.name = 'Renamed'))
    gates[1]?.release()
    await second
    const shown = s.accounts.getState().worlds
    gates[0]?.release()
    await first
    await settle()
    expect(s.accounts.getState().worlds).toBe(shown)

    const third = s.accounts.refresh()
    await s.accounts.signOut()
    gates[2]?.release()
    await third
    await settle()
    expect(s.accounts.getState()).toMatchObject({ phase: 'signedOut', worlds: [], worldsPhase: 'idle' })
  })

  it('sign-out flushes and closes open worlds first', async () => {
    const s = setup()
    await signedUp(s)
    const made = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (!made.ok) throw new Error('create')
    made.value.store.write(makeSave(77))
    await s.accounts.signOut()
    const stored = [...s.data.worlds.values()][0]
    expect(JSON.parse(stored?.save ?? '{}').gold).toBe(77)
  })
})

describe('accounts: upload and delete (W-AC-14)', () => {
  it('uploads a browser farm as a new world under the account player id and never touches farm.save', async () => {
    const s = setup()
    await signedUp(s)
    const local = 'b'.repeat(32)
    s.kv.data.set('farm.save', 'LOCAL SAVE')
    s.kv.data.set('farm.playerKey', local)
    const save = saveWithPlayer(local, 5)
    expect(s.accounts.shouldOfferUpload()).toBe(true)
    const up = await s.accounts.upload('From browser', 'Ada', save, local)
    expect(up.ok).toBe(true)
    const user = s.accounts.getState().user
    const doc = [...s.data.worlds.values()][0]
    expect((JSON.parse(doc?.save ?? '{}') as { players: { id: string }[] }).players.map((p) => p.id)).toEqual([user?.playerId])
    expect(s.kv.data.get('farm.save')).toBe('LOCAL SAVE')
    expect(s.kv.data.get('farm.playerKey')).toBe(local)
    expect(s.accounts.shouldOfferUpload()).toBe(false)
    await settle()
    expect(s.accounts.getState().worlds).toHaveLength(1)
  })

  it('offers the upload once per account until it is answered', async () => {
    const s = setup()
    expect(s.accounts.shouldOfferUpload()).toBe(false)
    await signedUp(s)
    expect(s.accounts.shouldOfferUpload()).toBe(true)
    s.accounts.uploadAnswered()
    expect(s.accounts.shouldOfferUpload()).toBe(false)
  })

  it('deletes: remote first, then sign-out, then the browser copies; farm keys stay', async () => {
    const s = setup()
    await signedUp(s)
    s.kv.data.set('farm.save', 'LOCAL SAVE')
    const made = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (made.ok) made.value.close()
    expect([...s.kv.data.keys()].some((k) => k.startsWith('farm.world.'))).toBe(true)
    const r = await s.accounts.deleteAccount()
    expect(r).toEqual({ ok: true, value: null })
    expect(s.deleteRemote).toHaveBeenCalledWith(expect.stringContaining('fake-token'))
    expect(s.accounts.getState()).toMatchObject({ phase: 'signedOut', user: null })
    expect([...s.kv.data.keys()].filter((k) => k.startsWith('farm.world.') && k !== 'farm.worlds')).toEqual([])
    expect(s.kv.data.get('farm.save')).toBe('LOCAL SAVE')
    expect(s.kv.data.has('farm.account')).toBe(false)
  })

  it('a refused delete leaves the account and its copies alone', async () => {
    const s = setup()
    await signedUp(s)
    s.deleteRemote.mockRejectedValue(new AccountError('serverOff'))
    expect(await s.accounts.deleteAccount()).toEqual({ ok: false, error: 'serverOff' })
    expect(s.accounts.getState().phase).toBe('signedIn')
  })

  it('W-AC-19 deletes one world: remote first, then its browser copy and backup, and the other world stays', async () => {
    const s = setup()
    await signedUp(s)
    const ids: string[] = []
    for (const name of ['Gone', 'Kept']) {
      const made = await s.accounts.createSolo(name, 'Ada', makeSave(1))
      if (!made.ok) throw new Error('create')
      made.value.close()
      ids.push(made.value.id)
    }
    const [gone = '', kept = ''] = ids
    s.kv.data.set(`farm.world.${gone}.backup`, 'OLD')
    s.deleteWorldRemote.mockRejectedValueOnce(new AccountError('offline'))
    expect(await s.accounts.deleteWorld(gone)).toEqual({ ok: false, error: 'offline' })
    expect(s.kv.data.has(`farm.world.${gone}`)).toBe(true)
    expect(await s.accounts.deleteWorld(gone)).toEqual({ ok: true, value: null })
    expect(s.deleteWorldRemote).toHaveBeenLastCalledWith(expect.stringContaining('fake-token'), gone)
    expect(s.accounts.getState().worlds.map((w) => w.id)).toEqual([kept])
    expect([...s.kv.data.keys()].filter((k) => k.startsWith('farm.world.'))).toEqual([`farm.world.${kept}`])
    expect(s.accounts.getState().phase).toBe('signedIn')
  })

  it('token() fetches from the provider and rejects when signed out', async () => {
    const s = setup()
    await expect(s.accounts.token()).rejects.toBeInstanceOf(AccountError)
    await signedUp(s)
    await expect(s.accounts.token()).resolves.toContain('fake-token')
  })
})

describe('accounts: review fixes', () => {
  it('prepare loads the SDK ahead of a click and never throws', async () => {
    const s = setup()
    s.accounts.prepare()
    await settle()
    expect(s.load).toHaveBeenCalledTimes(1)
    expect(s.accounts.getState().phase).toBe('signedOut')
    const broken = setup()
    broken.load.mockRejectedValue(new Error('nope'))
    expect(() => broken.accounts.prepare()).not.toThrow()
    await settle()
    expect(broken.accounts.getState().phase).toBe('signedOut')
    expect(setup({ configured: false }).accounts.prepare()).toBeUndefined()
  })

  it('a create whose answer was lost, retried with the same name and save, makes one world', async () => {
    const s = setup()
    await signedUp(s)
    s.provider.loseAnswers = true
    expect(await s.accounts.createSolo('Home', 'Ada', makeSave(1))).toEqual({ ok: false, error: 'offline' })
    s.provider.loseAnswers = false
    const again = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    expect(again.ok).toBe(true)
    expect(s.data.worlds.size).toBe(1)
    const next = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    expect(next.ok).toBe(true)
    expect(s.data.worlds.size).toBe(2)
  })

  it('an upload retried after a lost answer makes one world', async () => {
    const s = setup()
    await signedUp(s)
    const local = 'b'.repeat(32)
    s.provider.loseAnswers = true
    expect((await s.accounts.upload('Farm', 'Ada', saveWithPlayer(local, 2), local)).ok).toBe(false)
    s.provider.loseAnswers = false
    expect((await s.accounts.upload('Farm', 'Ada', saveWithPlayer(local, 2), local)).ok).toBe(true)
    expect(s.data.worlds.size).toBe(1)
  })

  it('when the SDK fails to load, the remembered account keeps its browser worlds playable', async () => {
    const online = setup()
    await signedUp(online)
    const made = await online.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (!made.ok) throw new Error('create')
    made.value.store.write(makeSave(21))
    await made.value.flush(1000)
    made.value.close()
    const id = made.value.id
    const playerId = online.accounts.getState().user?.playerId
    // next visit: same storage, the SDK chunk does not load
    const second = setup({ flag: true })
    for (const [k, v] of online.kv.data) second.kv.data.set(k, v)
    second.load.mockRejectedValue(new Error('chunk failed'))
    second.accounts.start()
    await settle()
    const state = second.accounts.getState()
    expect(state.phase).toBe('unavailable')
    expect(state.user?.playerId).toBe(playerId)
    expect(state.worldsPhase).toBe('offline')
    expect(state.worlds.map((w) => [w.id, w.source])).toEqual([[id, 'device']])
    const open = await second.accounts.openSolo(id)
    expect(open.ok && open.value.save().gold).toBe(21)
    expect(open.ok && open.value.cloud().state).toBe('offline')
    expect(await second.accounts.createSolo('New', 'Ada', makeSave())).toEqual({ ok: false, error: 'offline' })
  })

  it('after delete nothing writes the browser copy again, even from a save still in flight', async () => {
    const s = setup()
    await signedUp(s)
    const made = await s.accounts.createSolo('Home', 'Ada', makeSave(1))
    if (!made.ok) throw new Error('create')
    const world = made.value
    s.provider.offline = true
    world.store.write(makeSave(2))
    await settle()
    s.provider.offline = false
    s.deleteRemote.mockImplementation(async () => undefined)
    // the retry timer would fire during the delete in a real browser; the world is already closed by then
    const deleting = s.accounts.deleteAccount()
    await settle()
    // flush waits on a manual timer, so release it
    await deleting.catch(() => undefined)
    expect(world.store.write(makeSave(3))).toBe(false)
    expect([...s.kv.data.keys()].filter((k) => k.startsWith('farm.world.') && k !== 'farm.worlds')).toEqual([])
  })
})

/** A browser that was signed in, with one solo world kept, on its next visit. */
async function nextVisit(sdk: 'fails' | 'loads') {
  const online = setup()
  await signedUp(online)
  const made = await online.accounts.createSolo('Home', 'Ada', makeSave(1))
  if (!made.ok) throw new Error('create')
  await made.value.flush(1000)
  made.value.close()
  const uid = online.provider.user?.uid ?? ''
  const next = setup({ flag: true, data: online.data, signedInAs: uid })
  for (const [k, v] of online.kv.data) next.kv.data.set(k, v)
  if (sdk === 'fails') next.load.mockRejectedValue(new Error('chunk failed'))
  return { ...next, id: made.value.id, uid }
}

describe('accounts: start and refresh without the SDK', () => {
  it('start() runs again from unavailable, with the kept worlds still listed while it loads', async () => {
    const s = await nextVisit('fails')
    s.accounts.start()
    await settle()
    expect(s.accounts.getState().phase).toBe('unavailable')
    s.accounts.start()
    expect(s.accounts.getState()).toMatchObject({ phase: 'loading', worlds: [{ id: s.id, source: 'device' }] })
    s.accounts.start()
    await settle()
    expect(s.load).toHaveBeenCalledTimes(2)
    expect(s.accounts.getState()).toMatchObject({ phase: 'unavailable', worlds: [{ id: s.id }] })

    s.load.mockResolvedValue(s.provider)
    s.accounts.start()
    await settle()
    expect(s.accounts.getState()).toMatchObject({ phase: 'signedIn', worldsPhase: 'ready', worlds: [{ id: s.id, source: 'cloud' }] })
  })

  it('names the remembered account while it loads, and nobody once the session turns out to be gone', async () => {
    const s = await nextVisit('loads')
    s.accounts.start()
    expect(s.accounts.getState()).toMatchObject({ phase: 'loading', user: { uid: s.uid }, worlds: [] })
    await settle()
    expect(s.accounts.getState().phase).toBe('signedIn')

    const gone = await nextVisit('loads')
    gone.load.mockResolvedValue(createFakeProvider(gone.data))
    gone.accounts.start()
    await settle()
    expect(gone.accounts.getState()).toEqual({ phase: 'signedOut', user: null, worlds: [], worldsPhase: 'idle' })
  })

  it('signing in from the signed-out menu never names an account while the SDK loads', async () => {
    const s = setup()
    const signingIn = s.accounts.signInGoogle()
    expect(s.accounts.getState()).toMatchObject({ phase: 'loading', user: null })
    await signingIn
  })

  it('refresh() reads the browser copies again while unavailable', async () => {
    const s = await nextVisit('fails')
    s.accounts.start()
    await settle()
    const open = await s.accounts.openSolo(s.id)
    if (!open.ok) throw new Error('open')
    open.value.store.write({ ...makeSave(9), day: 4 })
    open.value.close()
    await s.accounts.refresh()
    expect(s.accounts.getState()).toMatchObject({ phase: 'unavailable', worldsPhase: 'offline', worlds: [{ id: s.id, date: { day: 4 } }] })
  })
})
