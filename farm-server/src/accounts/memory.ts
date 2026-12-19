// In-memory AccountsBackend for tests (never loaded by the server). It follows the transaction rules of the
// interface in types.ts; every method body runs without a gap after its gate, as one transaction would.
import { ERR, WORLD_LEASE_MS, worldSlotIds } from '../../../src/farm/protocol/index.ts'
import type { ErrCode, WorldDoc } from '../../../src/farm/protocol/index.ts'
import { removeMemberFromDoc } from './members.ts'
import type { AccountsBackend, Lease, NewWorld, OpenResult, WorldWrite, WriteResult } from './types.ts'

export type TokenKind = 'valid' | 'expired' | 'forged'

export interface StoredWorld {
  doc: WorldDoc
  live: Lease | null
}

/** What survives a server restart. Share one object between two backends to simulate it. */
export interface MemoryData {
  worlds: Map<string, StoredWorld>
  tokens: Map<string, { uid: string; kind: TokenKind }>
  deletedUsers: Set<string>
}

export function createMemoryData(): MemoryData {
  return { worlds: new Map(), tokens: new Map(), deletedUsers: new Set() }
}

export interface MemoryBackendOptions {
  data?: MemoryData
  /** Wall-clock ms; default Date.now. */
  now?: () => number
  leaseMs?: number
}

export class MemoryAccounts implements AccountsBackend {
  readonly data: MemoryData
  /** Every successful saveWorld input, in order. */
  readonly writes: WorldWrite[] = []
  /** Names of the methods called, in order. */
  readonly calls: string[] = []
  /** While true every call rejects, as an unreachable provider would. */
  down = false
  private failing = new Set<string>()
  private readonly now: () => number
  private readonly leaseMs: number
  private gates: { names: ReadonlySet<string> | null; promise: Promise<void> }[] = []

  constructor(options: MemoryBackendOptions = {}) {
    this.data = options.data ?? createMemoryData()
    this.now = options.now ?? Date.now
    this.leaseMs = options.leaseMs ?? WORLD_LEASE_MS
  }

  /** A token the provider accepts, for `uid`. */
  addToken(token: string, uid: string, kind: TokenKind = 'valid'): void {
    this.data.tokens.set(token, { uid, kind })
  }

  /** Makes the named methods (all, when none are named) wait until the returned function is called. */
  hold(...names: string[]): () => void {
    let release: () => void = () => undefined
    const gate = {
      names: names.length === 0 ? null : new Set(names),
      promise: new Promise<void>((resolve) => {
        release = resolve
      }),
    }
    this.gates.push(gate)
    return () => {
      this.gates = this.gates.filter((g) => g !== gate)
      release()
    }
  }

  /** Makes the named methods reject until the returned function is called. */
  failOnly(...names: string[]): () => void {
    for (const n of names) this.failing.add(n)
    return () => {
      for (const n of names) this.failing.delete(n)
    }
  }

  /** Seeds or replaces a world. */
  putWorld(doc: WorldDoc, live: Lease | null = null): void {
    this.data.worlds.set(doc.id, { doc: structuredClone(doc), live })
  }

  worldOf(id: string): StoredWorld | undefined {
    const w = this.data.worlds.get(id)
    return w === undefined ? undefined : structuredClone(w)
  }

  private async enter(name: string): Promise<void> {
    this.calls.push(name)
    if (this.down || this.failing.has(name)) throw new Error('memory provider is down')
    for (const gate of this.gates) if (gate.names === null || gate.names.has(name)) await gate.promise
    if (this.down || this.failing.has(name)) throw new Error('memory provider is down')
  }

  async verify(token: string): Promise<{ uid: string } | null> {
    await this.enter('verify')
    const entry = this.data.tokens.get(token)
    if (entry === undefined || entry.kind !== 'valid' || this.data.deletedUsers.has(entry.uid)) return null
    return { uid: entry.uid }
  }

  async isDeletedAccount(token: string): Promise<boolean> {
    await this.enter('isDeletedAccount')
    const entry = this.data.tokens.get(token)
    return entry !== undefined && entry.kind === 'valid' && this.data.deletedUsers.has(entry.uid)
  }

  async createWorld(input: NewWorld): Promise<OpenResult> {
    await this.enter('createWorld')
    const made = worldSlotIds(input.uid)
      .map((slot) => this.data.worlds.get(slot))
      .find((w) => w?.doc.writer === input.createId)
    if (made !== undefined) {
      made.live = { holder: input.holder, until: this.now() + this.leaseMs }
      return { kind: 'ok', doc: structuredClone(made.doc) }
    }
    const id = worldSlotIds(input.uid).find((slot) => !this.data.worlds.has(slot))
    if (id === undefined) return { kind: 'refused', code: ERR.worldLimit }
    const t = this.now()
    const doc: WorldDoc = {
      id,
      kind: 'coop',
      name: input.name,
      ownerUid: input.uid,
      memberUids: [input.uid],
      members: { [input.uid]: { playerId: input.playerId, name: input.memberName } },
      rev: 1,
      writer: input.createId,
      updatedAt: t,
      save: input.save,
    }
    this.data.worlds.set(id, { doc, live: { holder: input.holder, until: t + this.leaseMs } })
    return { kind: 'ok', doc: structuredClone(doc) }
  }

  async openWorld(input: { worldId: string; uid: string; holder: string; check(doc: WorldDoc): ErrCode | null }): Promise<OpenResult> {
    await this.enter('openWorld')
    const stored = this.data.worlds.get(input.worldId)
    if (stored === undefined || !stored.doc.memberUids.includes(input.uid)) return { kind: 'refused', code: ERR.notMember }
    const t = this.now()
    if (stored.live !== null && stored.live.holder !== input.holder && stored.live.until > t) {
      return { kind: 'refused', code: ERR.worldBusy }
    }
    const code = input.check(structuredClone(stored.doc))
    if (code !== null) return { kind: 'refused', code }
    stored.live = { holder: input.holder, until: t + this.leaseMs }
    if (stored.doc.kind === 'solo') {
      stored.doc = { ...stored.doc, kind: 'coop', rev: stored.doc.rev + 1, writer: input.holder, updatedAt: t }
    }
    return { kind: 'ok', doc: structuredClone(stored.doc) }
  }

  async saveWorld(input: WorldWrite): Promise<WriteResult> {
    await this.enter('saveWorld')
    const stored = this.data.worlds.get(input.worldId)
    if (stored === undefined || stored.live?.holder !== input.holder) return { kind: 'lost' }
    // The same rule as firebase.ts: more than one ahead is ours only when an answer is known to be missing.
    const { rev: storedRev, writer } = stored.doc
    const ours = writer === input.holder && (storedRev === input.expectedRev + 1 || (input.unconfirmed === true && storedRev > input.expectedRev))
    if (stored.doc.rev !== input.expectedRev && !ours) return { kind: 'lost' }
    const t = this.now()
    const rev = stored.doc.rev + 1
    stored.doc = {
      ...stored.doc,
      ownerUid: input.ownerUid,
      memberUids: [...input.memberUids],
      members: structuredClone(input.members),
      save: input.save,
      rev,
      writer: input.holder,
      updatedAt: t,
    }
    stored.live = { holder: input.holder, until: t + this.leaseMs }
    this.writes.push(structuredClone(input))
    return { kind: 'ok', rev, at: t }
  }

  async releaseWorld(worldId: string, holder: string): Promise<void> {
    await this.enter('releaseWorld')
    const stored = this.data.worlds.get(worldId)
    if (stored !== undefined && stored.live?.holder === holder) stored.live = null
  }

  async worldsOf(uid: string): Promise<string[]> {
    await this.enter('worldsOf')
    return [...this.data.worlds.values()].filter((w) => w.doc.memberUids.includes(uid)).map((w) => w.doc.id)
  }

  async removeMember(worldId: string, uid: string): Promise<'ok' | 'busy'> {
    await this.enter('removeMember')
    const stored = this.data.worlds.get(worldId)
    if (stored === undefined) return 'ok'
    if (stored.live !== null && stored.live.until > this.now()) return 'busy'
    const next = removeMemberFromDoc(stored.doc, uid)
    if (next === null) {
      this.data.worlds.delete(worldId)
      return 'ok'
    }
    if (next !== stored.doc) stored.doc = { ...next, rev: stored.doc.rev + 1, writer: 'account-delete', updatedAt: this.now() }
    return 'ok'
  }

  async deleteUser(uid: string): Promise<void> {
    await this.enter('deleteUser')
    this.data.deletedUsers.add(uid)
  }
}
