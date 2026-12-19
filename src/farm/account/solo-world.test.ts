import { describe, expect, it } from 'vitest'
import { WORLD_SAVE_RETRY_MS } from '../protocol/index.ts'
import type { WorldDoc } from '../protocol/index.ts'
import { createWorldCache } from './cache.ts'
import { convertToCoop, createFakeData, createFakeProvider } from './fake.ts'
import { openSoloWorld } from './solo-world.ts'
import type { CloudView, SoloWorldDeps } from './solo-world.ts'
import { makeSave, manualTimer, memoryKv, PID, settle } from './test-helpers.ts'

const UID = 'u1'

function setup() {
  const data = createFakeData()
  const provider = createFakeProvider(data, { signedInAs: UID })
  const kv = memoryKv()
  const cache = createWorldCache(kv)
  const timer = manualTimer()
  const clock = { t: 5000 }
  let n = 0
  const deps = (writer = `w${(n += 1)}`): SoloWorldDeps => ({ provider, cache, timer, now: () => clock.t, uid: UID, playerId: PID, writer })
  async function create(gold = 1): Promise<WorldDoc> {
    return provider.createSolo({ name: 'Home', playerId: PID, memberName: 'Ada', writer: 'creator', save: JSON.stringify(makeSave(gold)) })
  }
  async function open(doc: WorldDoc, d = deps()) {
    const r = openSoloWorld(d, doc.id, { kind: 'doc', doc })
    if (!r.ok) throw new Error(`open failed: ${r.error}`)
    await settle()
    return r.value
  }
  /** A second device of the same account. */
  const other = () => createFakeProvider(data, { signedInAs: UID })
  return { data, provider, kv, cache, timer, clock, deps, create, open, other }
}

const goldOf = (data: ReturnType<typeof setup>['data'], id: string): unknown =>
  (JSON.parse(data.worlds.get(id)?.save ?? '{}') as { gold?: number }).gold

describe('solo world sync (W-AC-13)', () => {
  it('writes the browser copy first, then the cloud, and reports saving then saved', async () => {
    const s = setup()
    const doc = await s.create()
    const world = await s.open(doc)
    expect(world.cloud().state).toBe('saved')
    expect(world.store.write(makeSave(7))).toBe(true)
    // before the cloud has answered the browser already has it
    const copy = s.cache.get(doc.id, PID)
    expect(copy?.dirty).toBe(true)
    expect(JSON.parse(copy?.save ?? '{}').gold).toBe(7)
    expect(world.cloud().state).toBe('saving')
    await settle()
    expect(world.cloud()).toEqual({ state: 'saved', at: s.data.worlds.get(doc.id)?.updatedAt })
    expect(s.data.worlds.get(doc.id)?.rev).toBe(2)
    expect(goldOf(s.data, doc.id)).toBe(7)
    expect(s.cache.get(doc.id, PID)).toMatchObject({ dirty: false, baseRev: 2 })
  })

  it('a failed browser write still tries the cloud', async () => {
    const s = setup()
    const world = await s.open(await s.create())
    s.kv.broken = true
    expect(world.store.write(makeSave(8))).toBe(false)
    await settle()
    expect(world.cloud().state).toBe('saved')
    expect(goldOf(s.data, world.id)).toBe(8)
  })

  it('keeps one write in flight and sends only the newest save after it', async () => {
    const s = setup()
    const world = await s.open(await s.create())
    world.store.write(makeSave(2))
    world.store.write(makeSave(3))
    world.store.write(makeSave(4))
    await settle()
    expect(s.provider.calls.saveSolo).toBe(2)
    expect(goldOf(s.data, world.id)).toBe(4)
    expect(s.data.worlds.get(world.id)?.rev).toBe(3)
    expect(world.cloud().state).toBe('saved')
  })

  it('goes offline without stopping play and retries after the delay', async () => {
    const s = setup()
    const world = await s.open(await s.create())
    s.provider.offline = true
    world.store.write(makeSave(2))
    await settle()
    expect(world.cloud().state).toBe('offline')
    expect(s.timer.pending()).toEqual([WORLD_SAVE_RETRY_MS])
    world.store.write(makeSave(3))
    await settle()
    expect(s.provider.calls.saveSolo).toBe(1) // waits for the retry
    expect(world.save().gold).toBe(3)
    s.provider.offline = false
    s.timer.fire(WORLD_SAVE_RETRY_MS)
    await settle()
    expect(world.cloud().state).toBe('saved')
    expect(goldOf(s.data, world.id)).toBe(3)
  })

  it('recognises its own write whose answer was lost, also after a reload', async () => {
    const s = setup()
    const doc = await s.create()
    const world = await s.open(doc)
    s.provider.loseAnswers = true
    world.store.write(makeSave(5))
    await settle()
    expect(world.cloud().state).toBe('offline')
    expect(s.data.worlds.get(doc.id)?.rev).toBe(2)
    // same session: the retry finds the cloud one ahead with our writer
    s.provider.loseAnswers = false
    s.timer.fire(WORLD_SAVE_RETRY_MS)
    await settle()
    expect(world.cloud().state).toBe('saved')
    expect(world.conflict()).toBeNull()
    expect(s.data.worlds.get(doc.id)?.rev).toBe(2)

    // after a page reload: a new session reads the browser copy, which still says rev 2 / our writer for this write
    const s2 = setup()
    const doc2 = await s2.create()
    const w2 = await s2.open(doc2)
    s2.provider.loseAnswers = true
    w2.store.write(makeSave(6))
    await settle()
    w2.close()
    s2.provider.loseAnswers = false
    const cloudNow = s2.data.worlds.get(doc2.id) as WorldDoc
    const reopened = openSoloWorld(s2.deps(), doc2.id, { kind: 'doc', doc: cloudNow })
    expect(reopened.ok).toBe(true)
    if (reopened.ok) {
      expect(reopened.value.conflict()).toBeNull()
      expect(reopened.value.save().gold).toBe(6)
      await settle()
      expect(reopened.value.cloud().state).toBe('saved')
      expect(s2.data.worlds.get(doc2.id)?.rev).toBe(2) // nothing sent twice
    }
  })

  it('N1 two tabs that opened the same unsent copy conflict, and neither overwrites the other', async () => {
    const s = setup()
    const doc = await s.create(1)
    // An earlier session left an unsent copy.
    const early = await s.open(doc)
    s.provider.offline = true
    early.store.write(makeSave(2))
    await settle()
    early.close()
    await settle()
    const openOffline = () => openSoloWorld(s.deps(), doc.id, { kind: 'unreachable' })
    const ra = openOffline()
    await settle()
    const rb = openOffline()
    await settle()
    if (!ra.ok || !rb.ok) throw new Error('open failed')
    const [a, b] = [ra.value, rb.value]
    // Back online: A sends the old copy, B finds it in the cloud.
    s.provider.offline = false
    s.timer.fire(WORLD_SAVE_RETRY_MS)
    await settle()
    a.store.write(makeSave(20))
    await settle()
    expect(goldOf(s.data, doc.id)).toBe(20)
    b.store.write(makeSave(30))
    await settle()
    expect(b.conflict()).not.toBeNull()
    expect(goldOf(s.data, doc.id)).toBe(20)
  })

  it('a write while another device wrote is a conflict: cloud writes stop, local writes go on', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    const dev2 = s.other()
    await dev2.saveSolo({ id: doc.id, expectedRev: 1, writer: 'dev2', save: JSON.stringify(makeSave(50)) })
    world.store.write(makeSave(9))
    await settle()
    expect(world.cloud().state).toBe('conflict')
    const c = world.conflict()
    expect(c?.canKeepMine).toBe(true)
    expect(c?.mine.date).toMatchObject({ day: 1 })
    expect(c?.theirs.savedAt).toBe(s.data.worlds.get(doc.id)?.updatedAt)
    const calls = s.provider.calls.saveSolo
    world.store.write(makeSave(10))
    await settle()
    expect(s.provider.calls.saveSolo).toBe(calls)
    expect(JSON.parse(s.cache.get(doc.id, PID)?.save ?? '{}').gold).toBe(10)
    expect(goldOf(s.data, doc.id)).toBe(50)
  })

  it('resolve(mine) keeps the cloud copy as a backup and writes ours over it', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    await s.other().saveSolo({ id: doc.id, expectedRev: 1, writer: 'dev2', save: JSON.stringify(makeSave(50)) })
    world.store.write(makeSave(9))
    await settle()
    const r = await world.resolve('mine')
    expect(r).toMatchObject({ ok: true, value: { gold: 9 } })
    await settle()
    expect(JSON.parse(s.cache.getBackup(doc.id)?.save ?? '{}').gold).toBe(50)
    expect(goldOf(s.data, doc.id)).toBe(9)
    expect(s.data.worlds.get(doc.id)?.rev).toBe(3)
    expect(world.conflict()).toBeNull()
    expect(world.cloud().state).toBe('saved')
  })

  it('resolve(theirs) takes the cloud save and keeps ours as a backup', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    await s.other().saveSolo({ id: doc.id, expectedRev: 1, writer: 'dev2', save: JSON.stringify(makeSave(50)) })
    world.store.write(makeSave(9))
    await settle()
    const r = await world.resolve('theirs')
    expect(r).toMatchObject({ ok: true, value: { gold: 50 } })
    expect(world.save().gold).toBe(50)
    expect(JSON.parse(s.cache.getBackup(doc.id)?.save ?? '{}').gold).toBe(9)
    expect(s.cache.get(doc.id, PID)).toMatchObject({ dirty: false, baseRev: 2 })
    expect(world.cloud().state).toBe('saved')
    expect(goldOf(s.data, doc.id)).toBe(50)
  })

  it('a world that turned co-op can only be taken from the cloud', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    convertToCoop(s.data, doc.id)
    world.store.write(makeSave(9))
    await settle()
    expect(world.conflict()?.canKeepMine).toBe(false)
    expect(await world.resolve('mine')).toEqual({ ok: false, error: 'denied' })
    expect(await world.resolve('theirs')).toEqual({ ok: false, error: 'notFound' })
    expect(JSON.parse(s.cache.getBackup(doc.id)?.save ?? '{}').gold).toBe(9)
    expect(s.data.worlds.get(doc.id)?.kind).toBe('coop')
  })

  it('flush waits for the cloud, gives up after its time, and is false in a conflict', async () => {
    const s = setup()
    const doc = await s.create()
    const world = await s.open(doc)
    expect(await world.flush(1000)).toBe(true)
    world.store.write(makeSave(2))
    expect(await world.flush(1000)).toBe(true)
    expect(goldOf(s.data, doc.id)).toBe(2)
    s.provider.offline = true
    world.store.write(makeSave(3))
    const waiting = world.flush(1500)
    await settle()
    s.timer.fire(1500)
    expect(await waiting).toBe(false)
    s.provider.offline = false
    await s.other().saveSolo({ id: doc.id, expectedRev: 2, writer: 'dev2', save: JSON.stringify(makeSave(50)) })
    expect(await world.flush(1000)).toBe(false)
    expect(world.cloud().state).toBe('conflict')
  })

  it('close stops the retry timer', async () => {
    const s = setup()
    const world = await s.open(await s.create())
    s.provider.offline = true
    world.store.write(makeSave(2))
    await settle()
    expect(s.timer.pending()).toHaveLength(1)
    world.close()
    expect(s.timer.pending()).toHaveLength(0)
  })
})

describe('opening a solo world (rule 6.4)', () => {
  async function withCopy(over: { dirty: boolean; baseRev?: number; writer?: string; gold?: number }) {
    const s = setup()
    const doc = await s.create(1)
    s.cache.put(doc.id, {
      playerId: PID,
      name: 'Home',
      memberName: 'Ada',
      baseRev: over.baseRev ?? 1,
      writers: [over.writer ?? 'old'],
      dirty: over.dirty,
      save: JSON.stringify(makeSave(over.gold ?? 20)),
      savedAt: 99,
    })
    return { s, doc }
  }
  const asView = (doc: WorldDoc): CloudView => ({ kind: 'doc', doc })

  it('takes the cloud copy when ours is clean and older', async () => {
    const { s, doc } = await withCopy({ dirty: false })
    const next = await s.other().saveSolo({ id: doc.id, expectedRev: 1, writer: 'dev2', save: JSON.stringify(makeSave(30)) })
    expect(next.kind).toBe('ok')
    const r = openSoloWorld(s.deps(), doc.id, asView(s.data.worlds.get(doc.id) as WorldDoc))
    expect(r.ok && r.value.save().gold).toBe(30)
    expect(s.cache.get(doc.id, PID)).toMatchObject({ dirty: false, baseRev: 2 })
  })

  it('keeps ours and sends it when it is dirty on top of the cloud revision', async () => {
    const { s, doc } = await withCopy({ dirty: true })
    const r = openSoloWorld(s.deps(), doc.id, asView(doc))
    await settle()
    expect(r.ok && r.value.save().gold).toBe(20)
    expect(goldOf(s.data, doc.id)).toBe(20)
    expect(s.data.worlds.get(doc.id)?.rev).toBe(2)
  })

  it('a copy of a deleted world never replaces the new world in its slot (rule 8a.5)', async () => {
    const s = setup()
    const doc = await s.create(1)
    const old = JSON.stringify(makeSave(99, 2))
    s.cache.put(doc.id, { playerId: PID, name: 'Old', memberName: 'Ada', baseRev: doc.rev, writers: ['x'], dirty: true, save: old, savedAt: 1 })
    const world = await s.open(doc)
    expect(world.name).toBe('Home')
    expect(world.conflict()).toBeNull()
    expect(world.save().gold).toBe(1)
    expect(goldOf(s.data, doc.id)).toBe(1)
    expect(s.cache.getBackup(doc.id)?.save).toBe(old)
  })

  it('is a conflict when both sides changed, with nothing written', async () => {
    const { s, doc } = await withCopy({ dirty: true })
    await s.other().saveSolo({ id: doc.id, expectedRev: 1, writer: 'dev2', save: JSON.stringify(makeSave(30)) })
    const r = openSoloWorld(s.deps(), doc.id, asView(s.data.worlds.get(doc.id) as WorldDoc))
    await settle()
    expect(r.ok && r.value.conflict()?.canKeepMine).toBe(true)
    expect(r.ok && r.value.cloud().state).toBe('conflict')
    expect(r.ok && r.value.save().gold).toBe(20)
    expect(s.provider.calls.saveSolo).toBe(0)
    expect(goldOf(s.data, doc.id)).toBe(30)
  })

  it('refuses an unreadable or newer cloud save and writes nothing', async () => {
    const { s, doc } = await withCopy({ dirty: true })
    const bad = { ...doc, save: '{broken', rev: 2 }
    expect(openSoloWorld(s.deps(), doc.id, asView(bad))).toEqual({ ok: false, error: 'unreadable' })
    const newer = { ...doc, save: JSON.stringify({ ...makeSave(1), version: 99 }), rev: 2 }
    expect(openSoloWorld(s.deps(), doc.id, asView(newer))).toEqual({ ok: false, error: 'newerSave' })
    await settle()
    expect(s.provider.calls.saveSolo).toBe(0)
    expect(s.cache.get(doc.id, PID)).toMatchObject({ dirty: true, baseRev: 1 })
  })

  it('plays from the browser copy when the cloud cannot be reached', async () => {
    const { s, doc } = await withCopy({ dirty: true })
    const r = openSoloWorld(s.deps(), doc.id, { kind: 'unreachable' })
    expect(r.ok && r.value.save().gold).toBe(20)
    expect(r.ok && r.value.cloud().state).toBe('offline')
    expect(s.timer.pending()).toEqual([WORLD_SAVE_RETRY_MS])
    expect(openSoloWorld(s.deps(), 'nope-0', { kind: 'unreachable' })).toEqual({ ok: false, error: 'offline' })
  })

  it('never opens another account copy', async () => {
    const s = setup()
    const doc = await s.create()
    s.cache.put(doc.id, { playerId: 'e'.repeat(32), name: 'x', memberName: '', baseRev: 1, writers: ['w'], dirty: true, save: JSON.stringify(makeSave(77)), savedAt: 1 })
    expect(openSoloWorld(s.deps(), doc.id, { kind: 'unreachable' })).toEqual({ ok: false, error: 'offline' })
    const r = openSoloWorld(s.deps(), doc.id, asView(doc))
    expect(r.ok && r.value.save().gold).toBe(1)
  })

  it('a co-op world does not open as a solo world, and a missing one is not found', async () => {
    const s = setup()
    const doc = await s.create()
    const coop = convertToCoop(s.data, doc.id)
    expect(openSoloWorld(s.deps(), doc.id, asView(coop))).toEqual({ ok: false, error: 'notFound' })
    expect(openSoloWorld(s.deps(), doc.id, { kind: 'missing' })).toEqual({ ok: false, error: 'notFound' })
  })
})

describe('browser copy safety (review fixes)', () => {
  it('a full browser store never lets a stale copy roll the cloud back', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    world.store.write(makeSave(5))
    await settle()
    s.kv.full = true
    world.store.write(makeSave(9))
    await settle()
    expect(goldOf(s.data, doc.id)).toBe(9)
    expect(s.cache.get(doc.id, PID)).toBeNull()
    s.kv.full = false
    world.close()
    const reopened = openSoloWorld(s.deps(), doc.id, { kind: 'doc', doc: s.data.worlds.get(doc.id) as WorldDoc })
    expect(reopened.ok && reopened.value.save().gold).toBe(9)
    expect(reopened.ok && reopened.value.conflict()).toBeNull()
  })

  it('a clean copy is never taken for our own write just because the writer matches', async () => {
    const s = setup()
    const doc = await s.create(1)
    s.cache.put(doc.id, { playerId: PID, name: 'Home', memberName: 'Ada', baseRev: 1, writers: ['w1'], dirty: false, save: JSON.stringify(makeSave(20)), savedAt: 9 })
    await s.other().saveSolo({ id: doc.id, expectedRev: 1, writer: 'w1', save: JSON.stringify(makeSave(30)) })
    const r = openSoloWorld(s.deps(), doc.id, { kind: 'doc', doc: s.data.worlds.get(doc.id) as WorldDoc })
    expect(r.ok && r.value.save().gold).toBe(30)
  })

  it('remembers the writers of unconfirmed writes across sessions', async () => {
    const s = setup()
    const doc = await s.create(1)
    const first = await s.open(doc, s.deps('s1'))
    s.provider.offline = true
    first.store.write(makeSave(2))
    await settle()
    first.close()
    s.provider.offline = false
    s.provider.loseAnswers = true
    const second = await s.open(doc, s.deps('s2'))
    s.provider.loseAnswers = false
    second.close()
    const cloudNow = s.data.worlds.get(doc.id) as WorldDoc
    expect(cloudNow.writer).toBe('s2')
    const third = openSoloWorld(s.deps('s3'), doc.id, { kind: 'doc', doc: cloudNow })
    expect(third.ok && third.value.conflict()).toBeNull()
    expect(third.ok && third.value.save().gold).toBe(2)
  })

  it('moves unsent changes of another tab to the backup before replacing them', async () => {
    const s = setup()
    const doc = await s.create(1)
    const a = await s.open(doc, s.deps('tabA'))
    const b = await s.open(doc, s.deps('tabB'))
    s.provider.offline = true
    a.store.write(makeSave(2))
    await settle()
    expect(b.store.write(makeSave(3))).toBe(true)
    expect(JSON.parse(s.cache.getBackup(doc.id)?.save ?? '{}').gold).toBe(2)
    expect(JSON.parse(s.cache.get(doc.id, PID)?.save ?? '{}').gold).toBe(3)
  })

  it('refuses to overwrite another tab copy when its backup cannot be kept', async () => {
    const s = setup()
    const doc = await s.create(1)
    const a = await s.open(doc, s.deps('tabA'))
    const b = await s.open(doc, s.deps('tabB'))
    s.provider.offline = true
    a.store.write(makeSave(2))
    await settle()
    s.cache.putBackup = () => false
    expect(b.store.write(makeSave(3))).toBe(false)
    expect(JSON.parse(s.cache.get(doc.id, PID)?.save ?? '{}').gold).toBe(2)
  })

  it('resolve changes nothing when the backup cannot be written', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    await s.other().saveSolo({ id: doc.id, expectedRev: 1, writer: 'dev2', save: JSON.stringify(makeSave(50)) })
    world.store.write(makeSave(9))
    await settle()
    s.kv.full = true
    expect(await world.resolve('mine')).toEqual({ ok: false, error: 'backupFailed' })
    expect(await world.resolve('theirs')).toEqual({ ok: false, error: 'backupFailed' })
    expect(world.cloud().state).toBe('conflict')
    expect(world.save().gold).toBe(9)
  })

  it('a closed world with nothing left to send does not touch the browser copy again', async () => {
    const s = setup()
    const doc = await s.create(1)
    const world = await s.open(doc)
    world.close()
    const before = s.kv.data.get(`farm.world.${doc.id}`)
    expect(world.store.write(makeSave(5))).toBe(false)
    expect(s.kv.data.get(`farm.world.${doc.id}`)).toBe(before)
  })

  it('writes nothing to the browser once the account is gone', async () => {
    const s = setup()
    const doc = await s.create(1)
    let alive = true
    const world = await s.open(doc, { ...s.deps(), alive: () => alive })
    alive = false
    s.cache.remove(doc.id)
    expect(world.store.write(makeSave(5))).toBe(false)
    await settle()
    expect(s.cache.get(doc.id, PID)).toBeNull()
  })
})
