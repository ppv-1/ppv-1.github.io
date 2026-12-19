// Saved worlds on the farm server (specs/farm/accounts.md rules 5.3, 6.2, 6.3): the in-process registry of running
// worlds and the write loop of one room. No Colyseus here, so the rules can be read and tested on their own.
import type { WorldMember } from '../../src/farm/protocol/index.ts'
import type { AccountsBackend, WorldWrite } from './accounts/types.ts'

export interface Deferred {
  promise: Promise<void>
  resolve(): void
}

export function deferred(): Deferred {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

/** What the delete-account handler may ask of a running world. */
export interface WorldHandle {
  readonly code: string
  isMember(uid: string): boolean
  /**
   * Removes the account from the running world: 'removed' once the world without it is saved, 'ended' when it was the
   * last member, 'failed' when the save did not work (the account must then not be deleted yet).
   */
  evictAccount(uid: string): Promise<'removed' | 'ended' | 'failed'>
}

/** One running world of this process. */
export interface WorldEntry {
  worldId: string
  /** Settles when the open has finished, whichever way. */
  opening: Promise<void>
  /** Set once the open succeeded. */
  room: WorldHandle | null
  /** Set when the room starts to close; settles after its last write and release. */
  closing: Deferred | null
}

/** One room per world in one process. Entries are made and removed without an await in between (rule 5.3). */
export class WorldRegistry {
  private readonly entries = new Map<string, WorldEntry>()

  get(worldId: string): WorldEntry | undefined {
    return this.entries.get(worldId)
  }

  /** Claims the world. The caller must call `finishOpen` or `abort` exactly once. */
  claim(worldId: string): { entry: WorldEntry; finishOpen(room: WorldHandle): void; abort(): void } {
    const opening = deferred()
    const entry: WorldEntry = { worldId, opening: opening.promise, room: null, closing: null }
    this.entries.set(worldId, entry)
    return {
      entry,
      finishOpen: (room) => {
        entry.room = room
        opening.resolve()
      },
      abort: () => {
        if (this.entries.get(worldId) === entry) this.entries.delete(worldId)
        opening.resolve()
      },
    }
  }

  /** Marks the entry as closing and returns the promise to settle when the close is done. Idempotent. */
  beginClose(entry: WorldEntry): Deferred {
    entry.closing ??= deferred()
    return entry.closing
  }

  /** The close is done: the world may be opened again. */
  finishClose(entry: WorldEntry): void {
    if (this.entries.get(entry.worldId) === entry) this.entries.delete(entry.worldId)
    entry.closing?.resolve()
  }

  size(): number {
    return this.entries.size
  }

  /** Every running room, for the account deletion to look through. */
  all(): WorldEntry[] {
    return [...this.entries.values()]
  }

  private readonly deleted = new Set<string>()
  private readonly opens = new Map<string, Set<Promise<void>>>()

  /** From here on the account gets into no room of this server; `allow` takes that back when the deletion failed. */
  refuse(uid: string): void {
    this.deleted.add(uid)
  }

  allow(uid: string): void {
    this.deleted.delete(uid)
  }

  refused(uid: string): boolean {
    return this.deleted.has(uid)
  }

  /** Marks an open or create of this account as running until the returned function is called. */
  beginOpen(uid: string): () => void {
    const done = deferred()
    const running = this.opens.get(uid) ?? new Set<Promise<void>>()
    running.add(done.promise)
    this.opens.set(uid, running)
    return () => {
      running.delete(done.promise)
      if (running.size === 0 && this.opens.get(uid) === running) this.opens.delete(uid)
      done.resolve()
    }
  }

  /** Settles when no open or create of this account is running any more. */
  async opensSettled(uid: string): Promise<void> {
    await Promise.all(this.opens.get(uid) ?? [])
  }

  private readonly creates = new Map<string, Promise<string | null>>()

  /** The world an earlier try of this create (same account and key) made or is making; null when none or it failed. */
  priorCreate(mapKey: string): Promise<string | null> | undefined {
    return this.creates.get(mapKey)
  }

  /** Remembers a create before its first await, so a concurrent retry shares it. Settle with the world id, or null. */
  rememberCreate(mapKey: string): (worldId: string | null) => void {
    let settle: (id: string | null) => void = () => undefined
    const promise = new Promise<string | null>((resolve) => {
      settle = resolve
    })
    this.creates.set(mapKey, promise)
    while (this.creates.size > MAX_REMEMBERED_CREATES) {
      const oldest = this.creates.keys().next().value
      if (oldest === undefined) break
      this.creates.delete(oldest)
    }
    return (worldId) => {
      if (worldId === null && this.creates.get(mapKey) === promise) this.creates.delete(mapKey)
      settle(worldId)
    }
  }
}

/** Creates remembered per server process (accounts.md rule 5.1). */
const MAX_REMEMBERED_CREATES = 500

export type CloudState = 'saved' | 'saving' | 'failed'

export interface WriteSource {
  ownerUid: string
  memberUids: string[]
  members: Record<string, WorldMember>
  save: string
}

export interface SessionHost {
  /** Called when a write starts; builds the payload from the room's state at that moment. */
  build(): WriteSource
  onState(state: CloudState, at: number | null): void
  /** The lease or the revision is not ours any more. */
  onLost(): void
}

export interface SessionTiming {
  intervalMs: number
  retryMs: number
  /** Real ms the last write of a closing room may take. */
  closeWriteMs: number
  /** Real ms between tries of that last write. */
  closeRetryMs: number
}

/** The write loop of one room, driven by the room's own clock through `tick`. */
export class WorldSession {
  state: CloudState = 'saved'
  at: number | null
  lost = false
  private rev: number
  private needsWrite = false
  /** A write got no answer since the last confirmed one: it may have landed. */
  private unconfirmed = false
  private flight: Promise<void> | null = null
  private lastStart: number
  private retryAt: number | null = null
  private closed = false
  private readonly backend: AccountsBackend
  private readonly worldId: string
  private readonly holder: string
  private readonly host: SessionHost
  private readonly timing: SessionTiming

  constructor(args: {
    backend: AccountsBackend
    worldId: string
    holder: string
    rev: number
    savedAt: number | null
    now: number
    host: SessionHost
    timing: SessionTiming
  }) {
    this.backend = args.backend
    this.worldId = args.worldId
    this.holder = args.holder
    this.rev = args.rev
    this.at = args.savedAt
    this.lastStart = args.now
    this.host = args.host
    this.timing = args.timing
  }

  /** Something changed that the cloud copy must hold. The write starts at the next tick. */
  requestWrite(): void {
    this.needsWrite = true
  }

  /** Starts a write when one is due. `now` is the room's real clock. */
  tick(now: number): void {
    if (this.lost || this.closed || this.flight !== null) return
    const retryDue = this.retryAt === null || now >= this.retryAt
    if (!retryDue) return
    if (this.needsWrite || now - this.lastStart >= this.timing.intervalMs) {
      this.lastStart = now
      this.flight = this.write(now).then(() => undefined).finally(() => {
        this.flight = null
      })
    }
  }

  /** Writes now, after the write in flight. True when that write reached the cloud. Used when a member is removed. */
  async writeNow(now: number): Promise<boolean> {
    while (this.flight !== null) await this.flight
    if (this.lost || this.closed) return false
    this.retryAt = null
    this.lastStart = now
    const attempt = this.write(now)
    this.flight = attempt.then(() => undefined).finally(() => {
      this.flight = null
    })
    return attempt
  }

  private setState(state: CloudState): void {
    if (this.state === state) return
    this.state = state
    this.host.onState(state, this.at)
  }

  /** True when the write reached the cloud. */
  private async write(now: number): Promise<boolean> {
    const source = this.host.build()
    this.needsWrite = false
    // A failed state stays visible through the retries until one write works.
    if (this.state === 'saved') this.setState('saving')
    const input: WorldWrite = { worldId: this.worldId, holder: this.holder, expectedRev: this.rev, unconfirmed: this.unconfirmed, ...source }
    try {
      const result = await this.backend.saveWorld(input)
      if (result.kind === 'lost') {
        this.lost = true
        this.host.onLost()
        return false
      }
      this.rev = result.rev
      this.unconfirmed = false
      this.at = result.at
      this.retryAt = null
      this.setState(this.needsWrite ? 'saving' : 'saved')
      return true
    } catch {
      this.unconfirmed = true
      // The save goes on being wanted: whatever changed while this write ran is still unwritten (rule 6.2).
      this.needsWrite = true
      this.retryAt = now + this.timing.retryMs
      if (!this.closed) this.setState('failed')
      return false
    }
  }

  /**
   * Rule 6.2: the last write of a closing room, then the release, bounded by `closeWriteMs`. With `write` false (a
   * deleted world) only the release is tried.
   */
  async finish(write: boolean): Promise<void> {
    this.closed = true
    let timer: NodeJS.Timeout | undefined
    const bound = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.timing.closeWriteMs)
      timer.unref()
    })
    let expired = false
    const work = (async (): Promise<void> => {
      if (this.flight !== null) await this.flight
      // Tried again until it works or the bound is over; the 90 s lease runs out by itself if it never does.
      while (write && !this.lost && !expired) {
        try {
          const result = await this.backend.saveWorld({ worldId: this.worldId, holder: this.holder, expectedRev: this.rev, unconfirmed: this.unconfirmed, ...this.host.build() })
          if (result.kind === 'ok') {
            this.rev = result.rev
            this.at = result.at
          }
          break
        } catch {
          this.unconfirmed = true
          await new Promise<void>((resolve) => setTimeout(resolve, this.timing.closeRetryMs))
        }
      }
      // Also after the bound: a write that lands late renews the lease, which nobody else would give back.
      try {
        await this.backend.releaseWorld(this.worldId, this.holder)
      } catch {
        // As above.
      }
    })()
    try {
      await Promise.race([work, bound])
    } finally {
      expired = true
      clearTimeout(timer)
    }
  }
}
