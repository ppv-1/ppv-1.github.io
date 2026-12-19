// In-memory AccountProvider for unit tests. Never import this from code that ships.
// Two providers over one `FakeData` are two devices of the same cloud.
import { MAX_WORLDS_PER_ACCOUNT, MAX_WORLD_MEMBERS, worldIdFor } from '../protocol/index.ts'
import type { WorldDoc } from '../protocol/index.ts'
import { AccountError } from './types.ts'
import type { AccountProvider, ProviderUser, SoloWrite } from './types.ts'

/** The cloud: shared by every provider made from it. */
export interface FakeData {
  worlds: Map<string, WorldDoc>
  accounts: Map<string, { uid: string; password: string }>
  /** What `updatedAt` of the next write will be; grows by 1000 with every write. */
  clock: number
  uidCounter: number
}

export function createFakeData(): FakeData {
  return { worlds: new Map(), accounts: new Map(), clock: 1_700_000_000_000, uidCounter: 0 }
}

export interface FakeProvider extends AccountProvider {
  /** Every call that needs the network throws AccountError('offline'). */
  offline: boolean
  /** The next writes land in the cloud, but the answer is lost: they throw AccountError('offline'). */
  loseAnswers: boolean
  /** Counts of calls, for assertions. */
  readonly calls: { listWorlds: number; getWorld: number; saveSolo: number; createSolo: number }
  /** The signed-in user of this device. */
  readonly user: ProviderUser | null
}

export function createFakeProvider(data: FakeData, options: { signedInAs?: string } = {}): FakeProvider {
  let user: ProviderUser | null = null
  if (options.signedInAs !== undefined) user = { uid: options.signedInAs, label: `${options.signedInAs}@fake` }
  const listeners = new Set<(u: ProviderUser | null) => void>()
  const calls = { listWorlds: 0, getWorld: 0, saveSolo: 0, createSolo: 0 }

  function setUser(next: ProviderUser | null): void {
    user = next
    for (const l of [...listeners]) l(next)
  }
  function net(): void {
    if (provider.offline) throw new AccountError('offline')
  }
  function uid(): string {
    if (user === null) throw new AccountError('denied')
    return user.uid
  }
  function login(email: string, uidValue: string): void {
    setUser({ uid: uidValue, label: email })
  }

  const provider: FakeProvider = {
    offline: false,
    loseAnswers: false,
    calls,
    get user() {
      return user
    },
    async ready() {
      return user
    },
    onUser(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    async signInGoogle() {
      net()
      const key = 'google:fake'
      let account = data.accounts.get(key)
      if (account === undefined) {
        data.uidCounter += 1
        account = { uid: `g${data.uidCounter}`, password: '' }
        data.accounts.set(key, account)
      }
      login('player@google.fake', account.uid)
    },
    async signInEmail(email, password) {
      net()
      if (!email.includes('@')) throw new AccountError('badEmail')
      const account = data.accounts.get(email)
      if (account === undefined || account.password !== password) throw new AccountError('badCredentials')
      login(email, account.uid)
    },
    async signUpEmail(email, password) {
      net()
      if (!email.includes('@')) throw new AccountError('badEmail')
      if (password.length < 6) throw new AccountError('weakPassword')
      if (data.accounts.has(email)) throw new AccountError('emailInUse')
      data.uidCounter += 1
      const account = { uid: `u${data.uidCounter}`, password }
      data.accounts.set(email, account)
      login(email, account.uid)
    },
    async sendReset(email) {
      net()
      if (!email.includes('@')) throw new AccountError('badEmail')
    },
    async signOut() {
      setUser(null)
    },
    async token() {
      net()
      return `fake-token:${uid()}`
    },
    async listWorlds() {
      calls.listWorlds += 1
      net()
      const me = uid()
      return [...data.worlds.values()].filter((w) => w.memberUids.includes(me)).map((w) => structuredClone(w))
    },
    async getWorld(id) {
      calls.getWorld += 1
      net()
      const me = uid()
      const found = data.worlds.get(id)
      if (found === undefined) return null
      if (!found.memberUids.includes(me)) throw new AccountError('denied')
      return structuredClone(found)
    },
    async createSolo(input) {
      calls.createSolo += 1
      net()
      const me = uid()
      for (let slot = 0; slot < MAX_WORLDS_PER_ACCOUNT; slot += 1) {
        const id = worldIdFor(me, slot)
        const taken = data.worlds.get(id)
        // The same writer again: an earlier create whose answer was lost.
        if (taken !== undefined && taken.writer === input.writer && taken.rev === 1) return structuredClone(taken)
        if (taken !== undefined) continue
        data.clock += 1000
        const created: WorldDoc = {
          id,
          kind: 'solo',
          name: input.name,
          ownerUid: me,
          memberUids: [me],
          members: { [me]: { playerId: input.playerId, name: input.memberName } },
          rev: 1,
          writer: input.writer,
          updatedAt: data.clock,
          save: input.save,
        }
        data.worlds.set(id, created)
        if (provider.loseAnswers) throw new AccountError('offline')
        return structuredClone(created)
      }
      throw new AccountError('worldLimit')
    },
    async saveSolo(input): Promise<SoloWrite> {
      calls.saveSolo += 1
      net()
      const me = uid()
      const there = data.worlds.get(input.id)
      if (there === undefined) return { kind: 'conflict', doc: null }
      if (there.rev !== input.expectedRev || there.kind !== 'solo' || there.ownerUid !== me) {
        return { kind: 'conflict', doc: structuredClone(there) }
      }
      data.clock += 1000
      const written: WorldDoc = { ...there, rev: there.rev + 1, writer: input.writer, save: input.save, updatedAt: data.clock }
      data.worlds.set(input.id, written)
      if (provider.loseAnswers) throw new AccountError('offline')
      return { kind: 'ok', rev: written.rev, updatedAt: written.updatedAt }
    },
  }
  return provider
}

/** Test helper: the cloud turns a solo world into a co-op world, written by "the server". */
export function convertToCoop(data: FakeData, id: string, extraUid = 'friend'): WorldDoc {
  const there = data.worlds.get(id)
  if (there === undefined) throw new Error(`no world ${id}`)
  if (there.memberUids.length >= MAX_WORLD_MEMBERS) throw new Error('full')
  data.clock += 1000
  const next: WorldDoc = {
    ...there,
    kind: 'coop',
    rev: there.rev + 1,
    writer: 'server',
    updatedAt: data.clock,
    memberUids: [...there.memberUids, extraUid],
    members: { ...there.members, [extraUid]: { playerId: 'b'.repeat(32), name: 'Friend' } },
  }
  data.worlds.set(id, next)
  return structuredClone(next)
}
