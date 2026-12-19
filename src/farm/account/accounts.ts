// The Accounts of types.ts: sign-in state, the world list and opened solo worlds (specs/farm/accounts.md rules 2, 6, 7.4, 8).
// All time, storage, randomness, the SDK loader and the delete request are injected, so tests need no browser.
import { accountPlayerId, cleanName, cleanWorldName, MAX_SAVE_CHARS, readSaveText, rekeySave } from '../protocol/index.ts'
import type { WorldDoc } from '../protocol/index.ts'
import type { FarmSave } from '../engine/index.ts'
import { createWorldCache } from './cache.ts'
import type { WorldCache } from './cache.ts'
import { openSoloWorld } from './solo-world.ts'
import type { CloudView, SoloWorldDeps, Timer } from './solo-world.ts'
import { AccountError } from './types.ts'
import type {
  AccountErrorKind,
  AccountUser,
  AccountProvider,
  Accounts,
  AccountsState,
  KeyValue,
  ProviderUser,
  Result,
  SoloWorld,
  WorldRow,
} from './types.ts'

/** Set to `1` while this browser is signed in, so the SDK loads on start. */
export const ACCOUNT_FLAG_KEY = 'farm.account'
const UPLOAD_ANSWERED_PREFIX = 'farm.account.upload.'
/** The account of the last sign-in in this browser (uid, label, playerId), so its worlds open when the SDK cannot load. */
const LAST_USER_KEY = 'farm.account.last'
/** How long opening a world waits for the same world, just closed, to finish its last cloud write. */
const REOPEN_WAIT_MS = 3000
/** How long signing out waits for the cloud to catch up before it closes the worlds anyway. */
export const SIGN_OUT_FLUSH_MS = 3000
const DEFAULT_MEMBER_NAME = 'Farmer'

export interface AccountsOptions {
  kv: KeyValue | null
  /** Loads the provider SDK; null when no provider is configured. */
  loadProvider: (() => Promise<AccountProvider>) | null
  randomId(): string
  /** Wall-clock ms. */
  now(): number
  timer: Timer
  /** Asks the farm server to delete the account's cloud data (rule 8). Rejects with an AccountError. */
  deleteRemote(token: string): Promise<void>
  /** Asks the farm server to take one world out of the account (rule 8a). Rejects with an AccountError. */
  deleteWorldRemote(token: string, worldId: string): Promise<void>
}

const OK_NULL: Result<null> = { ok: true, value: null }

function kindOf(e: unknown): AccountErrorKind {
  return e instanceof AccountError ? e.kind : 'unknown'
}

function failure<T>(e: unknown): Result<T> {
  return { ok: false, error: kindOf(e) }
}

function sameState(a: AccountsState, b: AccountsState): boolean {
  return (
    a.phase === b.phase &&
    a.worldsPhase === b.worldsPhase &&
    a.user === b.user &&
    (a.worlds === b.worlds || JSON.stringify(a.worlds) === JSON.stringify(b.worlds))
  )
}

function newestFirst(a: WorldRow, b: WorldRow): number {
  return b.lastPlayed - a.lastPlayed || (a.id < b.id ? -1 : 1)
}

export function createAccounts(options: AccountsOptions): Accounts {
  const { kv, loadProvider, timer } = options
  const cache: WorldCache = createWorldCache(kv)
  let state: AccountsState = { phase: loadProvider === null ? 'off' : 'signedOut', user: null, worlds: [], worldsPhase: 'idle' }
  const listeners = new Set<() => void>()
  let provider: AccountProvider | null = null
  let providerLoad: Promise<AccountProvider> | null = null
  let userChain: Promise<void> = Promise.resolve()
  /** Bumped when the signed-in account changes; results of older work are dropped. */
  let epoch = 0
  let listSeq = 0
  const openWorlds = new Set<SoloWorld>()
  const memberNames = new Map<string, string>()
  /** The writer id of a create that has not succeeded yet, so a retry cannot make a second world. */
  const pendingCreates = new Map<string, string>()
  /** The world of each id that was closed last, whose final cloud write may still be running. */
  const closedWorlds = new Map<string, SoloWorld>()
  /** True while an account deletion runs: nothing may write a browser copy then. */
  let wiping = false

  function update(patch: Partial<AccountsState>): void {
    const next = { ...state, ...patch }
    if (sameState(state, next)) return
    state = next
    for (const listener of [...listeners]) listener()
  }

  function readKv(key: string): string | null {
    if (kv === null) return null
    try {
      return kv.getItem(key)
    } catch {
      return null
    }
  }
  function writeKv(key: string, value: string | null): void {
    if (kv === null) return
    try {
      if (value === null) kv.removeItem(key)
      else kv.setItem(key, value)
    } catch {
      // storage unavailable: the flag is only a hint
    }
  }

  function rememberUser(user: AccountUser | null): void {
    writeKv(LAST_USER_KEY, user === null ? null : JSON.stringify({ uid: user.uid, label: user.label, playerId: user.playerId }))
  }

  function rememberedUser(): AccountUser | null {
    const text = readKv(LAST_USER_KEY)
    if (text === null) return null
    try {
      const v: unknown = JSON.parse(text)
      if (typeof v !== 'object' || v === null) return null
      const { uid, label, playerId } = v as Record<string, unknown>
      return typeof uid === 'string' && typeof label === 'string' && typeof playerId === 'string' ? { uid, label, playerId } : null
    } catch {
      return null
    }
  }

  // ---- provider ----

  function ensureProvider(): Promise<AccountProvider> {
    if (provider !== null) return Promise.resolve(provider)
    if (loadProvider === null) return Promise.reject(new AccountError('serverOff'))
    providerLoad ??= loadProvider().then(
      async (p) => {
        provider = p
        p.onUser((u) => void applyUser(u))
        await applyUser(await p.ready())
        return p
      },
      (e: unknown) => {
        providerLoad = null
        throw e
      },
    )
    return providerLoad
  }

  function applyUser(user: ProviderUser | null): Promise<void> {
    userChain = userChain.then(() => doApplyUser(user)).catch(() => undefined)
    return userChain
  }

  async function doApplyUser(u: ProviderUser | null): Promise<void> {
    const current = state.user
    if (u === null) {
      if (current === null) {
        if (state.phase === 'loading' || state.phase === 'unavailable') {
          writeKv(ACCOUNT_FLAG_KEY, null)
          update({ phase: 'signedOut' })
        }
        return
      }
      epoch += 1
      listSeq += 1
      closeWorlds()
      writeKv(ACCOUNT_FLAG_KEY, null)
      rememberUser(null)
      update({ phase: 'signedOut', user: null, worlds: [], worldsPhase: 'idle' })
      return
    }
    if (current !== null && current.uid === u.uid) {
      // Also the remembered account of an 'unavailable' start, now confirmed by the provider.
      const user = current.label === u.label ? current : { ...current, label: u.label }
      if (state.phase !== 'signedIn') {
        rememberUser(user)
        update({ phase: 'signedIn', user })
        void refresh()
      } else if (user !== current) {
        rememberUser(user)
        update({ user })
      }
      return
    }
    epoch += 1
    const mine = epoch
    const playerId = await accountPlayerId(u.uid)
    if (mine !== epoch) return
    closeWorlds()
    memberNames.clear()
    writeKv(ACCOUNT_FLAG_KEY, '1')
    const user: AccountUser = { uid: u.uid, label: u.label, playerId }
    rememberUser(user)
    update({ phase: 'signedIn', user, worlds: [], worldsPhase: 'idle' })
    void refresh()
  }

  function closeWorlds(): void {
    for (const world of [...openWorlds]) world.close()
    openWorlds.clear()
  }

  async function flushAndCloseWorlds(): Promise<void> {
    await Promise.all(
      [...openWorlds].map(async (world) => {
        try {
          await world.flush(SIGN_OUT_FLUSH_MS)
        } catch {
          // closed below anyway
        }
        world.close()
      }),
    )
    openWorlds.clear()
  }

  /** The SDK did not load although this browser was signed in: offer what this browser holds (rule 11). */
  function setUnavailable(): void {
    const user = rememberedUser()
    update({
      phase: 'unavailable',
      user,
      worlds: user === null ? [] : deviceRows(user.playerId).sort(newestFirst),
      worldsPhase: user === null ? 'idle' : 'offline',
    })
  }

  // ---- sign-in ----

  async function authenticate(op: (p: AccountProvider) => Promise<void>): Promise<Result<null>> {
    if (loadProvider === null) return { ok: false, error: 'serverOff' }
    let p: AccountProvider
    const needsLoad = provider === null
    if (needsLoad && state.phase === 'signedOut') update({ phase: 'loading' })
    try {
      p = await ensureProvider()
    } catch {
      if (state.phase === 'loading') update({ phase: 'signedOut' })
      return { ok: false, error: 'offline' }
    }
    if (state.phase === 'unavailable' && state.user === null) update({ phase: 'signedOut' })
    try {
      await op(p)
      await userChain
      return OK_NULL
    } catch (e) {
      return failure(e)
    }
  }

  // ---- worlds ----

  function rowFor(doc: WorldDoc, uid: string): WorldRow {
    const read = readSaveText(doc.save)
    return {
      id: doc.id,
      name: doc.name,
      kind: doc.kind,
      isOwner: doc.ownerUid === uid,
      memberCount: doc.memberUids.length,
      date: read.kind === 'ok' ? { season: read.save.season, day: read.save.day, year: read.save.year } : null,
      readable: read.kind === 'ok' ? 'ok' : read.kind,
      lastPlayed: doc.updatedAt,
      source: 'cloud',
    }
  }

  function deviceRows(playerId: string): WorldRow[] {
    return cache.list(playerId).map(({ id, entry }): WorldRow => {
      const read = readSaveText(entry.save)
      return {
        id,
        name: entry.name,
        kind: 'solo',
        isOwner: true,
        memberCount: 1,
        date: read.kind === 'ok' ? { season: read.save.season, day: read.save.day, year: read.save.year } : null,
        readable: read.kind === 'ok' ? 'ok' : read.kind,
        lastPlayed: entry.savedAt,
        source: 'device',
      }
    })
  }

  async function refresh(): Promise<void> {
    const user = state.user
    const p = provider
    if (user === null) return
    if (p === null) {
      // Only the browser copies can be read; one of them may just have been played.
      if (state.phase === 'unavailable') update({ worlds: deviceRows(user.playerId).sort(newestFirst) })
      return
    }
    const mine = ++listSeq
    const myEpoch = epoch
    update({ worldsPhase: 'loading' })
    let docs: WorldDoc[]
    try {
      docs = await p.listWorlds()
    } catch {
      if (mine !== listSeq || myEpoch !== epoch) return
      update({ worlds: deviceRows(user.playerId).sort(newestFirst), worldsPhase: 'offline' })
      return
    }
    if (mine !== listSeq || myEpoch !== epoch) return
    for (const doc of docs) {
      const own = doc.members[user.uid]
      if (own !== undefined) memberNames.set(doc.id, own.name)
    }
    update({ worlds: docs.map((d) => rowFor(d, user.uid)).sort(newestFirst), worldsPhase: 'ready' })
  }

  function worldDeps(uid: string, playerId: string): SoloWorldDeps {
    const myEpoch = epoch
    return {
      // The provider is looked up at each write, so a world opened while the SDK was missing syncs once it loads.
      provider: {
        saveSolo: (input) => (provider === null ? Promise.reject(new AccountError('offline')) : provider.saveSolo(input)),
      },
      cache,
      timer,
      now: options.now,
      uid,
      playerId,
      writer: options.randomId(),
      alive: () => epoch === myEpoch && !wiping,
      onClose: (w: SoloWorld) => {
        openWorlds.delete(w)
        closedWorlds.set(w.id, w)
      },
    }
  }

  async function createDoc(name: string, memberName: string, save: FarmSave): Promise<Result<{ doc: WorldDoc; world: SoloWorld }>> {
    const user = state.user
    const p = provider
    if (user === null) return { ok: false, error: 'denied' }
    if (p === null) return { ok: false, error: 'offline' }
    const worldName = cleanWorldName(name)
    const text = JSON.stringify(save)
    if (worldName === null || text.length > MAX_SAVE_CHARS) return { ok: false, error: 'unknown' }
    const myEpoch = epoch
    const member = cleanName(memberName) ?? DEFAULT_MEMBER_NAME
    // A retry of the same create reuses its writer id, so a create whose answer was lost finds its own world.
    const attempt = `${user.uid}\u0000${worldName}\u0000${member}\u0000${text}`
    const writer = pendingCreates.get(attempt) ?? options.randomId()
    pendingCreates.set(attempt, writer)
    let doc: WorldDoc
    try {
      doc = await p.createSolo({ name: worldName, playerId: user.playerId, memberName: member, writer, save: text })
    } catch (e) {
      const kind = kindOf(e)
      if (kind !== 'offline' && kind !== 'unknown') pendingCreates.delete(attempt)
      return failure(e)
    }
    pendingCreates.delete(attempt)
    if (myEpoch !== epoch) return { ok: false, error: 'denied' }
    // A copy left from an older world in this slot must not be compared with the new one.
    cache.remove(doc.id)
    const opened = openSoloWorld(worldDeps(user.uid, user.playerId), doc.id, { kind: 'doc', doc })
    if (!opened.ok) return opened
    openWorlds.add(opened.value)
    const own = doc.members[user.uid]
    if (own !== undefined) memberNames.set(doc.id, own.name)
    void refresh()
    return { ok: true, value: { doc, world: opened.value } }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    start(): void {
      if (loadProvider === null) return
      const retry = state.phase === 'unavailable'
      if (!retry && (state.phase !== 'signedOut' || readKv(ACCOUNT_FLAG_KEY) !== '1')) return
      update({ phase: 'loading', user: state.user ?? rememberedUser() })
      ensureProvider().then(
        () => {
          if (state.phase === 'loading') update({ phase: 'signedOut', user: null, worlds: [], worldsPhase: 'idle' })
        },
        () => setUnavailable(),
      )
    },
    prepare(): void {
      if (loadProvider === null || provider !== null) return
      // Only to have the SDK ready when the click comes; a failure shows up at the click.
      ensureProvider().catch(() => undefined)
    },
    signInGoogle: () => authenticate((p) => p.signInGoogle()),
    signInEmail: (email, password) => authenticate((p) => p.signInEmail(email, password)),
    signUpEmail: (email, password) => authenticate((p) => p.signUpEmail(email, password)),
    sendReset: (email) => authenticate((p) => p.sendReset(email)),
    async signOut(): Promise<Result<null>> {
      const p = provider
      if (p === null || state.user === null) return OK_NULL
      await flushAndCloseWorlds()
      try {
        await p.signOut()
      } catch (e) {
        return failure(e)
      }
      await applyUser(null)
      return OK_NULL
    },
    async deleteAccount(): Promise<Result<null>> {
      const p = provider
      const user = state.user
      if (p === null || user === null) return { ok: false, error: 'denied' }
      try {
        await flushAndCloseWorlds()
        await options.deleteRemote(await p.token())
      } catch (e) {
        return failure(e)
      }
      // A save still in flight must not bring a browser copy back after this.
      wiping = true
      try {
        try {
          await p.signOut()
        } catch {
          // the account no longer exists; its session dies with it
        }
        cache.removeAllFor(user.playerId)
        writeKv(UPLOAD_ANSWERED_PREFIX + user.playerId, null)
        rememberUser(null)
        await applyUser(null)
      } finally {
        wiping = false
      }
      return OK_NULL
    },
    async deleteWorld(id): Promise<Result<null>> {
      const p = provider
      if (p === null || state.user === null) return { ok: false, error: 'denied' }
      // A last save still on its way would write the browser copy again after it is removed.
      await closedWorlds.get(id)?.flush(REOPEN_WAIT_MS)
      try {
        await options.deleteWorldRemote(await p.token(), id)
      } catch (e) {
        return failure(e)
      }
      // Its slot may hold another world next, which must not get this one's unsent save.
      closedWorlds.delete(id)
      cache.remove(id, true)
      await refresh()
      return OK_NULL
    },
    token(): Promise<string> {
      if (provider === null || state.user === null) return Promise.reject(new AccountError('denied'))
      return provider.token()
    },
    refresh,
    async createSolo(name, memberName, save): Promise<Result<SoloWorld>> {
      const made = await createDoc(name, memberName, save)
      return made.ok ? { ok: true, value: made.value.world } : made
    },
    async openSolo(id): Promise<Result<SoloWorld>> {
      const user = state.user
      const p = provider
      if (user === null) return { ok: false, error: 'denied' }
      const myEpoch = epoch
      // The same world, just closed, may still be sending its last save: read the browser copy after that.
      const previous = closedWorlds.get(id)
      if (previous !== undefined) await previous.flush(REOPEN_WAIT_MS)
      let cloud: CloudView
      try {
        if (p === null) throw new AccountError('offline')
        const doc = await p.getWorld(id)
        cloud = doc === null ? { kind: 'missing' } : { kind: 'doc', doc }
      } catch (e) {
        if (kindOf(e) !== 'offline') return failure(e)
        cloud = { kind: 'unreachable' }
      }
      if (myEpoch !== epoch) return { ok: false, error: 'denied' }
      const opened = openSoloWorld(worldDeps(user.uid, user.playerId), id, cloud)
      if (!opened.ok) return opened
      openWorlds.add(opened.value)
      const own = cloud.kind === 'doc' ? cloud.doc.members[user.uid]?.name : cache.get(id, user.playerId)?.memberName
      if (own !== undefined && own !== '') memberNames.set(id, own)
      return opened
    },
    async upload(name, memberName, save, localKey): Promise<Result<WorldRow>> {
      const user = state.user
      if (user === null) return { ok: false, error: 'denied' }
      const made = await createDoc(name, memberName, rekeySave(save, localKey, user.playerId))
      if (!made.ok) return made
      made.value.world.close()
      writeKv(UPLOAD_ANSWERED_PREFIX + user.playerId, '1')
      return { ok: true, value: rowFor(made.value.doc, user.uid) }
    },
    memberName(worldId): string | null {
      const known = memberNames.get(worldId)
      if (known !== undefined) return known
      const user = state.user
      const cached = user === null ? null : cache.get(worldId, user.playerId)?.memberName
      return cached === undefined || cached === null || cached === '' ? null : cached
    },
    shouldOfferUpload(): boolean {
      const user = state.user
      if (user === null || kv === null) return false
      return readKv(UPLOAD_ANSWERED_PREFIX + user.playerId) === null
    },
    uploadAnswered(): void {
      const user = state.user
      if (user !== null) writeKv(UPLOAD_ANSWERED_PREFIX + user.playerId, '1')
    },
  }
}
