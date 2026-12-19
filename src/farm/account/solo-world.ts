// An opened solo world: browser copy first, then one cloud write at a time (specs/farm/accounts.md rules 6.4, 6.5).
// Pure apart from the injected provider, cache, timer and clock, so tests drive it with fakes.
import type { FarmSave } from '../engine/index.ts'
import { WORLD_SAVE_RETRY_MS, readSaveText } from '../protocol/index.ts'
import type { CloudStatus, WorldDoc } from '../protocol/index.ts'
import type { WorldCache } from './cache.ts'
import { AccountError } from './types.ts'
import type { AccountErrorKind, AccountProvider, Conflict, CopyInfo, Result, SoloWorld } from './types.ts'

/** The one timer service; tests pass a manual one. */
export interface Timer {
  set(fn: () => void, ms: number): unknown
  clear(handle: unknown): void
}

export interface SoloWorldDeps {
  provider: Pick<AccountProvider, 'saveSolo'>
  cache: WorldCache
  timer: Timer
  /** Wall-clock ms. */
  now(): number
  /** The account's provider uid and engine player id. */
  uid: string
  playerId: string
  /** Random id of this session; stored with every write so a write whose answer was lost is recognised. */
  writer: string
  onClose?(world: SoloWorld): void
  /** False once the account is gone or signed out: nothing may be written to the browser any more. */
  alive?(): boolean
}

/** What the cloud said when the world was asked for. */
export type CloudView = { kind: 'doc'; doc: WorldDoc } | { kind: 'missing' } | { kind: 'unreachable' }

type SaveDate = Pick<FarmSave, 'season' | 'day' | 'year'>

function dateOf(save: FarmSave): SaveDate {
  return { season: save.season, day: save.day, year: save.year }
}

function copyInfo(text: string, savedAt: number): CopyInfo {
  const read = readSaveText(text)
  return { date: read.kind === 'ok' ? dateOf(read.save) : null, savedAt }
}

interface Init {
  name: string
  memberName: string
  text: string
  save: FarmSave
  baseRev: number
  dirty: boolean
  /** Writer ids of cloud writes of earlier sessions that were never confirmed. */
  writers: string[]
  savedAt: number
  conflictDoc: WorldDoc | null
  /** The cloud could not be reached when the world was opened. */
  offline: boolean
  /** Wall-clock ms of the newest cloud write we know of. */
  lastGood: number | null
}

function fail<T>(error: AccountErrorKind): Result<T> {
  return { ok: false, error }
}

/** Rule 6.4: compares the browser copy with the cloud and decides which one to play. */
export function openSoloWorld(deps: SoloWorldDeps, id: string, cloud: CloudView): Result<SoloWorld> {
  const mine = deps.cache.get(id, deps.playerId)
  const mineRead = mine === null ? null : readSaveText(mine.save)
  const mineSave = mineRead !== null && mineRead.kind === 'ok' ? mineRead.save : null

  if (cloud.kind === 'unreachable') {
    if (mine === null || mineSave === null) return fail('offline')
    return ok(deps, id, {
      name: mine.name,
      memberName: mine.memberName,
      text: mine.save,
      save: mineSave,
      baseRev: mine.baseRev,
      dirty: mine.dirty,
      writers: mine.writers,
      savedAt: mine.savedAt,
      conflictDoc: null,
      offline: true,
      lastGood: null,
    })
  }
  if (cloud.kind === 'missing') return fail('notFound')

  const doc = cloud.doc
  const keepMineForConflict = mine !== null && mine.dirty && mineSave !== null
  if (doc.kind !== 'solo' && !keepMineForConflict) return fail('notFound')
  const theirs = readSaveText(doc.save)
  // Never write over a save that cannot be read here (rule 6.1).
  if (theirs.kind === 'corrupt') return fail('unreadable')
  if (theirs.kind === 'newer') return fail('newerSave')

  const memberName = doc.members[deps.uid]?.name ?? mine?.memberName ?? ''
  const takeCloud: Init = {
    name: doc.name,
    memberName,
    text: doc.save,
    save: theirs.save,
    baseRev: doc.rev,
    dirty: false,
    writers: [],
    savedAt: doc.updatedAt,
    conflictDoc: null,
    offline: false,
    lastGood: doc.updatedAt,
  }
  if (mine === null || mineSave === null) return ok(deps, id, takeCloud)
  // Another farm: our copy is of a deleted world whose slot was used again (rule 8a.5). Unsent changes go to the backup.
  if (mineSave.seed !== theirs.save.seed) return ok(deps, id, takeCloud)

  const keepMine: Init = {
    ...takeCloud,
    text: mine.save,
    save: mineSave,
    baseRev: doc.rev,
    dirty: true,
    writers: mine.writers,
    savedAt: mine.savedAt,
  }
  if (doc.kind !== 'solo') return ok(deps, id, { ...keepMine, baseRev: mine.baseRev, conflictDoc: doc })
  if (doc.rev === mine.baseRev) return ok(deps, id, mine.dirty ? keepMine : takeCloud)
  // Our own write landed and its answer was lost: carry on from there. Only a copy that still holds unconfirmed
  // changes can say so; a clean one is simply older than the cloud.
  if (mine.dirty && doc.rev === mine.baseRev + 1 && mine.writers.includes(doc.writer)) {
    return ok(deps, id, { ...keepMine, writers: [], dirty: mine.save !== doc.save })
  }
  if (doc.rev > mine.baseRev && !mine.dirty) return ok(deps, id, takeCloud)
  return ok(deps, id, { ...keepMine, baseRev: mine.baseRev, conflictDoc: doc })
}

function ok(deps: SoloWorldDeps, id: string, init: Init): Result<SoloWorld> {
  return { ok: true, value: makeWorld(deps, id, init) }
}

function makeWorld(deps: SoloWorldDeps, id: string, init: Init): SoloWorld {
  const { cache, timer, provider } = deps
  let text = init.text
  let latest = init.save
  let baseRev = init.baseRev
  let dirty = init.dirty
  /** Writers of unconfirmed writes: those of earlier sessions plus ours. */
  let unconfirmed = [...init.writers]
  /**
   * Our own write, or one of an earlier session of this copy whose answer was lost. Another open tab may have started
   * from the same copy, so an earlier writer counts only while the cloud holds exactly that copy.
   */
  const isOurs = (doc: WorldDoc): boolean =>
    doc.writer === deps.writer || (unconfirmed.includes(doc.writer) && doc.save === init.text)
  /** The browser copy is the one this session wrote last (its writer is always the last one) or started from. */
  const isOurCopy = (copy: { writers: string[]; save: string }): boolean =>
    copy.writers.at(-1) === deps.writer || copy.save === init.text
  let localSavedAt = init.savedAt
  let confirmedText: string | null = init.conflictDoc === null && !init.dirty ? init.text : null
  let conflictDoc: WorldDoc | null = init.conflictDoc
  let inConflict = init.conflictDoc !== null
  let lastGood = init.lastGood
  let state: CloudStatus['state'] = inConflict ? 'conflict' : init.offline ? 'offline' : dirty ? 'saving' : 'saved'
  let inFlight = false
  let closed = false
  let retry: unknown = null
  const waiters: { resolve(v: boolean): void; handle: unknown }[] = []

  function persist(): boolean {
    if (deps.alive !== undefined && !deps.alive()) return false
    const existing = cache.get(id, deps.playerId)
    // Another tab of this browser left unsent changes here: keep them before replacing them (rule 6.4).
    if (existing !== null && existing.dirty && existing.save !== text && !isOurCopy(existing)) {
      if (!cache.putBackup(id, { save: existing.save, savedAt: existing.savedAt })) return false
    }
    return cache.put(id, {
      playerId: deps.playerId,
      name: init.name,
      memberName: init.memberName,
      baseRev,
      writers: dirty ? [...new Set([...unconfirmed, deps.writer])] : [],
      dirty,
      save: text,
      savedAt: localSavedAt,
    })
  }

  /** After the cloud confirmed a write: a copy that could not be updated must not survive to beat the cloud later. */
  function persistConfirmed(): void {
    unconfirmed = []
    if (persist() || (deps.alive !== undefined && !deps.alive())) return
    const left = cache.get(id, deps.playerId)
    if (left !== null && (!left.dirty || isOurCopy(left))) cache.remove(id)
  }

  function settleWaiters(): void {
    if (waiters.length === 0) return
    const value = inConflict ? false : !dirty && !inFlight ? true : null
    if (value === null) return
    for (const w of waiters.splice(0)) {
      timer.clear(w.handle)
      w.resolve(value)
    }
  }

  function setState(next: CloudStatus['state']): void {
    state = next
    settleWaiters()
  }

  function scheduleRetry(): void {
    if (closed || retry !== null) return
    retry = timer.set(() => {
      retry = null
      pump()
    }, WORLD_SAVE_RETRY_MS)
  }

  function pump(): void {
    if (inConflict || inFlight || !dirty || retry !== null) return
    void send()
  }

  async function send(): Promise<void> {
    inFlight = true
    const sent = text
    const rev = baseRev
    setState('saving')
    persist()
    let result
    try {
      result = await provider.saveSolo({ id, expectedRev: rev, writer: deps.writer, save: sent })
    } catch (e) {
      inFlight = false
      setState(e instanceof AccountError && e.kind === 'offline' ? 'offline' : 'failed')
      scheduleRetry()
      return
    }
    inFlight = false
    if (result.kind === 'ok') {
      baseRev = result.rev
      confirmedText = sent
      lastGood = result.updatedAt
      if (text === sent) dirty = false
      persistConfirmed()
      setState(dirty ? 'saving' : 'saved')
      pump()
      return
    }
    const doc = result.doc
    if (doc === null) {
      // The document is not there: neither ours nor a conflict. Treated like a failed write.
      setState('failed')
      scheduleRetry()
      return
    }
    if (doc.kind === 'solo' && doc.rev === rev + 1 && isOurs(doc)) {
      baseRev = doc.rev
      confirmedText = doc.save
      lastGood = doc.updatedAt
      dirty = text !== doc.save
      persistConfirmed()
      setState(dirty ? 'saving' : 'saved')
      pump()
      return
    }
    conflictDoc = doc
    inConflict = true
    persist()
    setState('conflict')
  }

  const world: SoloWorld = {
    id,
    name: init.name,
    save: () => latest,
    store: {
      write(save: FarmSave): boolean {
        // A closed world has sent its last save; its browser copy now belongs to whoever opens the world next.
        if (closed && !inFlight && !dirty) return false
        const next = JSON.stringify(save)
        latest = save
        localSavedAt = deps.now()
        text = next
        dirty = inConflict || inFlight || next !== confirmedText
        const stored = persist()
        pump()
        return stored
      },
    },
    cloud: () => ({ state, at: lastGood }),
    conflict(): Conflict | null {
      if (!inConflict || conflictDoc === null) return null
      return {
        mine: copyInfo(text, localSavedAt),
        theirs: copyInfo(conflictDoc.save, conflictDoc.updatedAt),
        canKeepMine: conflictDoc.kind === 'solo',
      }
    },
    async resolve(pick): Promise<Result<FarmSave>> {
      if (!inConflict || conflictDoc === null) return { ok: true, value: latest }
      const theirs = conflictDoc
      if (pick === 'mine') {
        if (theirs.kind !== 'solo') return fail('denied')
        // Nothing changes unless the other copy is safe.
        if (!cache.putBackup(id, { save: theirs.save, savedAt: theirs.updatedAt })) return fail('backupFailed')
        baseRev = theirs.rev
        conflictDoc = null
        inConflict = false
        dirty = true
        persist()
        setState('saving')
        pump()
        return { ok: true, value: latest }
      }
      if (!cache.putBackup(id, { save: text, savedAt: localSavedAt })) return fail('backupFailed')
      if (theirs.kind !== 'solo') {
        // The world is a co-op world now: it opens through the server, not from this browser.
        cache.remove(id)
        return fail('notFound')
      }
      const read = readSaveText(theirs.save)
      if (read.kind === 'corrupt') return fail('unreadable')
      if (read.kind === 'newer') return fail('newerSave')
      text = theirs.save
      latest = read.save
      baseRev = theirs.rev
      confirmedText = text
      lastGood = theirs.updatedAt
      localSavedAt = deps.now()
      dirty = false
      conflictDoc = null
      inConflict = false
      persistConfirmed()
      setState('saved')
      return { ok: true, value: latest }
    },
    flush(ms: number): Promise<boolean> {
      if (inConflict) return Promise.resolve(false)
      if (!dirty && !inFlight) return Promise.resolve(true)
      if (retry !== null) {
        timer.clear(retry)
        retry = null
      }
      return new Promise<boolean>((resolve) => {
        const waiter = {
          resolve,
          handle: timer.set(() => {
            const at = waiters.indexOf(waiter)
            if (at >= 0) waiters.splice(at, 1)
            resolve(false)
          }, ms),
        }
        waiters.push(waiter)
        pump()
      })
    },
    close(): void {
      if (closed) return
      closed = true
      if (retry !== null) {
        timer.clear(retry)
        retry = null
      }
      pump()
      deps.onClose?.(world)
    },
  }

  persist()
  if (!inConflict && dirty) {
    if (init.offline) scheduleRetry()
    else pump()
  }
  return world
}
