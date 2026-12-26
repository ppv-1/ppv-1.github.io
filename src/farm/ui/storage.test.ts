import { describe, expect, it } from 'vitest'
import { createFarm, fromSave, SAVE_VERSION, toSave } from '../engine/index.ts'
import type { FarmSave, FarmState } from '../engine/index.ts'
import {
  createSaveStore,
  dateLabel,
  DEFAULT_NAME,
  loadName,
  loadPlayerKey,
  normalizeName,
  saveName,
  STORAGE_KEYS,
} from './storage.ts'
import type { KeyValueStore } from './storage.ts'
import { loadTips, saveTips } from './storage.ts'

interface FakeStore extends KeyValueStore {
  data: Map<string, string>
  writes: string[]
  failGet: boolean
  failSet: (key: string) => boolean
}

function fakeStore(initial: Record<string, string> = {}): FakeStore {
  const store: FakeStore = {
    data: new Map(Object.entries(initial)),
    writes: [],
    failGet: false,
    failSet: () => false,
    getItem(key) {
      if (store.failGet) throw new Error('blocked')
      return store.data.get(key) ?? null
    },
    setItem(key, value) {
      if (store.failSet(key)) throw new Error('quota')
      store.writes.push(key)
      store.data.set(key, value)
    },
    removeItem(key) {
      store.writes.push(key)
      store.data.delete(key)
    },
  }
  return store
}

function sampleSave(): FarmSave {
  return toSave(createFarm(7))
}

describe('loadPlayerKey', () => {
  it('writes one 32-hex key and returns it again', () => {
    const kv = fakeStore()
    let calls = 0
    const gen = (): string => {
      calls += 1
      return 'ab'.repeat(16)
    }
    const first = loadPlayerKey(kv, gen)
    expect(first).toBe('ab'.repeat(16))
    expect(kv.writes).toEqual([STORAGE_KEYS.playerKey])
    expect(loadPlayerKey(kv, gen)).toBe(first)
    expect(calls).toBe(1)
    expect(kv.writes).toHaveLength(1)
  })

  it('replaces an invalid stored key', () => {
    for (const bad of ['', 'XYZ', 'AB'.repeat(16), 'ab'.repeat(15), 'ab'.repeat(17)]) {
      const kv = fakeStore({ [STORAGE_KEYS.playerKey]: bad })
      expect(loadPlayerKey(kv, () => '0'.repeat(32))).toBe('0'.repeat(32))
      expect(kv.data.get(STORAGE_KEYS.playerKey)).toBe('0'.repeat(32))
    }
  })

  it('makes a key with a null or throwing store and does not throw', () => {
    expect(loadPlayerKey(null, () => 'c'.repeat(32))).toBe('c'.repeat(32))
    const kv = fakeStore()
    kv.failGet = true
    kv.failSet = () => true
    expect(loadPlayerKey(kv, () => 'd'.repeat(32))).toBe('d'.repeat(32))
  })
})

describe('names', () => {
  it('normalizeName trims, collapses whitespace and checks length and control characters', () => {
    expect(normalizeName('  Ada   of  Hill ')).toBe('Ada of Hill')
    expect(normalizeName('')).toBeNull()
    expect(normalizeName('   ')).toBeNull()
    expect(normalizeName('a'.repeat(16))).toBe('a'.repeat(16))
    expect(normalizeName('a'.repeat(17))).toBeNull()
    expect(normalizeName('bad\u0001name')).toBeNull()
    expect(normalizeName('bad\u007fname')).toBeNull()
  })

  it('loadName falls back to Farmer', () => {
    expect(DEFAULT_NAME).toBe('Farmer')
    expect(loadName(null)).toBe('Farmer')
    expect(loadName(fakeStore())).toBe('Farmer')
    expect(loadName(fakeStore({ [STORAGE_KEYS.name]: 'a'.repeat(17) }))).toBe('Farmer')
    expect(loadName(fakeStore({ [STORAGE_KEYS.name]: ' Bo ' }))).toBe('Bo')
    const kv = fakeStore()
    kv.failGet = true
    expect(loadName(kv)).toBe('Farmer')
  })

  it('saveName writes the normalised name and reports failure', () => {
    const kv = fakeStore()
    expect(saveName(kv, '  Bo  Lee ')).toBe(true)
    expect(kv.data.get(STORAGE_KEYS.name)).toBe('Bo Lee')
    expect(saveName(kv, '')).toBe(false)
    expect(saveName(null, 'Bo')).toBe(false)
    kv.failSet = () => true
    expect(saveName(kv, 'Bo')).toBe(false)
  })
})

describe('dateLabel', () => {
  it('reads "Spring 3, year 1"', () => {
    expect(dateLabel('spring', 3, 1)).toBe('Spring 3, year 1')
    expect(dateLabel('winter', 7, 12)).toBe('Winter 7, year 12')
  })
})

describe('save store load', () => {
  it('gives none, unavailable, corrupt, newer and ok, and never writes', () => {
    const none = fakeStore()
    expect(createSaveStore(none).load()).toEqual({ kind: 'none' })

    const blocked = fakeStore()
    blocked.failGet = true
    expect(createSaveStore(blocked).load()).toEqual({ kind: 'unavailable' })
    expect(createSaveStore(null).load()).toEqual({ kind: 'unavailable' })

    const badJson = fakeStore({ [STORAGE_KEYS.save]: '{"version": 1, "se' })
    expect(createSaveStore(badJson).load()).toEqual({ kind: 'corrupt', raw: '{"version": 1, "se' })

    const badShape = JSON.stringify({ ...sampleSave(), gold: -5 })
    const invalid = fakeStore({ [STORAGE_KEYS.save]: badShape })
    expect(createSaveStore(invalid).load()).toEqual({ kind: 'corrupt', raw: badShape })

    const newerRaw = JSON.stringify({ ...sampleSave(), version: SAVE_VERSION + 1 })
    const newer = fakeStore({ [STORAGE_KEYS.save]: newerRaw })
    expect(createSaveStore(newer).load()).toEqual({ kind: 'newer', raw: newerRaw, version: SAVE_VERSION + 1 })

    const save = sampleSave()
    const good = fakeStore({ [STORAGE_KEYS.save]: JSON.stringify(save) })
    const result = createSaveStore(good).load()
    expect(result.kind).toBe('ok')
    if (result.kind === 'ok') {
      expect(result.save).toEqual(save)
      expect(result.state.seed).toBe(7)
      expect(result.label).toBe(dateLabel(save.season, save.day, save.year))
    }

    for (const kv of [none, blocked, badJson, invalid, newer, good]) expect(kv.writes).toEqual([])
    expect(badJson.data.get(STORAGE_KEYS.save)).toBe('{"version": 1, "se')
  })

  it('hands on the normalised save, without unknown stored fields', () => {
    const stored = { ...sampleSave(), junk: 'x'.repeat(1000) }
    const kv = fakeStore({ [STORAGE_KEYS.save]: JSON.stringify(stored) })
    const result = createSaveStore(kv).load()
    expect(result.kind).toBe('ok')
    if (result.kind === 'ok') {
      expect(result.save).not.toHaveProperty('junk')
      expect(result.save).toEqual(toSave(fromSave(stored) as FarmState))
    }
  })
})

describe('save store write and replace', () => {
  it('write stores the JSON and returns false when setItem throws', () => {
    const kv = fakeStore()
    const store = createSaveStore(kv)
    const save = sampleSave()
    expect(store.write(save)).toBe(true)
    expect(kv.data.get(STORAGE_KEYS.save)).toBe(JSON.stringify(save))
    kv.failSet = () => true
    expect(() => store.write(save)).not.toThrow()
    expect(store.write(save)).toBe(false)
    expect(createSaveStore(null).write(save)).toBe(false)
  })

  it('replace copies the old raw text to the backup first', () => {
    const kv = fakeStore({ [STORAGE_KEYS.save]: 'old junk', [STORAGE_KEYS.backup]: 'older' })
    const save = sampleSave()
    expect(createSaveStore(kv).replace(save)).toBe(true)
    expect(kv.writes).toEqual([STORAGE_KEYS.backup, STORAGE_KEYS.save])
    expect(kv.data.get(STORAGE_KEYS.backup)).toBe('old junk')
    expect(kv.data.get(STORAGE_KEYS.save)).toBe(JSON.stringify(save))
  })

  it('replace writes nothing if the backup copy fails', () => {
    const kv = fakeStore({ [STORAGE_KEYS.save]: 'old junk' })
    kv.failSet = (key) => key === STORAGE_KEYS.backup
    expect(createSaveStore(kv).replace(sampleSave())).toBe(false)
    expect(kv.writes).toEqual([])
    expect(kv.data.get(STORAGE_KEYS.save)).toBe('old junk')
  })

  it('replace with no existing save just writes', () => {
    const kv = fakeStore()
    expect(createSaveStore(kv).replace(sampleSave())).toBe(true)
    expect(kv.writes).toEqual([STORAGE_KEYS.save])
  })

  it('every written key starts with farm.', () => {
    const kv = fakeStore({ [STORAGE_KEYS.save]: 'x', [STORAGE_KEYS.playerKey]: 'bad' })
    const store = createSaveStore(kv)
    store.replace(sampleSave())
    store.write(sampleSave())
    loadPlayerKey(kv, () => 'e'.repeat(32))
    saveName(kv, 'Bo')
    expect(kv.writes.length).toBeGreaterThan(0)
    for (const key of kv.writes) expect(key.startsWith('farm.')).toBe(true)
    for (const key of Object.values(STORAGE_KEYS)) expect(key.startsWith('farm.')).toBe(true)
  })
})

describe('tips memory (rule 2.8)', () => {
  it('round trips', () => {
    const kv = fakeStore()
    expect(saveTips(kv, { done: ['till'], hidden: true })).toBe(true)
    expect(loadTips(kv)).toEqual({ done: ['till'], hidden: true })
  })
  it('falls back to empty on missing, unparseable or wrongly typed values', () => {
    const empty = { done: [], hidden: false }
    expect(loadTips(null)).toEqual(empty)
    expect(loadTips(fakeStore())).toEqual(empty)
    expect(loadTips(fakeStore({ 'farm.tips': 'nope' }))).toEqual(empty)
    expect(loadTips(fakeStore({ 'farm.tips': '5' }))).toEqual(empty)
    expect(loadTips(fakeStore({ 'farm.tips': '{"done":"x","hidden":"yes"}' }))).toEqual(empty)
    expect(loadTips(fakeStore({ 'farm.tips': '{"done":["a",3,"b"],"hidden":true}' }))).toEqual({ done: ['a', 'b'], hidden: true })
  })
  it('save reports failure on a null or throwing store', () => {
    expect(saveTips(null, { done: [], hidden: false })).toBe(false)
    const kv = fakeStore()
    kv.failSet = () => true
    expect(saveTips(kv, { done: [], hidden: false })).toBe(false)
  })
})
