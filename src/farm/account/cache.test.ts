import { describe, expect, it } from 'vitest'
import { createWorldCache, WORLD_INDEX_KEY } from './cache.ts'
import type { CacheEntry } from './cache.ts'
import { makeSave, memoryKv, PID } from './test-helpers.ts'

const entry = (over: Partial<CacheEntry> = {}): CacheEntry => ({
  playerId: PID,
  name: 'Home',
  memberName: 'Ada',
  baseRev: 3,
  writers: ['w1'],
  dirty: true,
  save: JSON.stringify(makeSave(5)),
  savedAt: 10,
  ...over,
})

describe('world cache (W-AC-13)', () => {
  it('stores copies under farm.world.<id> and an index, and lists only the owner own copies', () => {
    const kv = memoryKv()
    const cache = createWorldCache(kv)
    expect(cache.put('u1-0', entry())).toBe(true)
    cache.put('u2-0', entry({ playerId: 'd'.repeat(32) }))
    expect(kv.data.has('farm.world.u1-0')).toBe(true)
    expect(JSON.parse(kv.data.get(WORLD_INDEX_KEY) ?? '[]')).toEqual(['u1-0', 'u2-0'])
    expect(cache.list(PID).map((x) => x.id)).toEqual(['u1-0'])
    expect(cache.get('u2-0', PID)).toBeNull()
    expect(cache.get('u1-0', PID)?.baseRev).toBe(3)
  })

  it('keeps a backup beside the copy and removes everything of one account', () => {
    const kv = memoryKv()
    const cache = createWorldCache(kv)
    cache.put('u1-0', entry())
    expect(cache.putBackup('u1-0', { save: 'x', savedAt: 4 })).toBe(true)
    expect(kv.data.has('farm.world.u1-0.backup')).toBe(true)
    expect(cache.getBackup('u1-0')).toEqual({ save: 'x', savedAt: 4 })
    cache.removeAllFor(PID)
    expect([...kv.data.keys()].filter((k) => k.startsWith('farm.world.'))).toEqual([])
    expect(cache.list(PID)).toEqual([])
  })

  it('never throws on a null, broken or garbled store', () => {
    const none = createWorldCache(null)
    expect(none.put('a-0', entry())).toBe(false)
    expect(none.list(PID)).toEqual([])
    expect(none.get('a-0', PID)).toBeNull()
    none.remove('a-0')
    none.removeAllFor(PID)
    const kv = memoryKv()
    const cache = createWorldCache(kv)
    cache.put('a-0', entry())
    kv.broken = true
    expect(cache.put('a-0', entry())).toBe(false)
    expect(cache.list(PID)).toEqual([])
    cache.removeAllFor(PID)
    kv.broken = false
    kv.data.set('farm.world.a-0', '{nope')
    kv.data.set(WORLD_INDEX_KEY, 'nope')
    expect(cache.get('a-0', PID)).toBeNull()
    expect(cache.list(PID)).toEqual([])
  })
})
