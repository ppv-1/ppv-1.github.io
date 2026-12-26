import { describe, expect, it } from 'vitest'
import { isNewBest, loadBest, recordFinish } from './best.ts'
import { createMemoryStore } from './storage.ts'
import type { KeyValueStore } from './storage.ts'

const KEY = 'tet.sprint.best'
const run = { timeMs: 60000, pieces: 100, finesseFaults: 5 }

describe('recordFinish (S-AC-11)', () => {
  it('stores when no best exists', () => {
    const store = createMemoryStore()
    const out = recordFinish(store, run, 1000)
    expect(out.newBest).toBe(true)
    expect(out.saved).toBe(true)
    expect(JSON.parse(store.dump()[KEY] as string)).toEqual({ v: 1, timeMs: 60000, pieces: 100, finesseFaults: 5, setAt: 1000 })
  })
  it('stores a faster time', () => {
    const store = createMemoryStore()
    recordFinish(store, run, 1000)
    const out = recordFinish(store, { ...run, timeMs: 59999 }, 2000)
    expect(out.newBest).toBe(true)
    expect(loadBest(store)?.timeMs).toBe(59999)
  })
  it('leaves storage byte-identical for equal or slower times', () => {
    const store = createMemoryStore()
    recordFinish(store, run, 1000)
    const before = store.dump()[KEY]
    expect(recordFinish(store, run, 2000).newBest).toBe(false)
    expect(recordFinish(store, { ...run, timeMs: 70000 }, 3000).newBest).toBe(false)
    expect(store.dump()[KEY]).toBe(before)
  })
  it('isNewBest is strict', () => {
    const best = { timeMs: 500, pieces: 1, finesseFaults: 0, setAt: 0 }
    expect(isNewBest(best, 500)).toBe(false)
    expect(isNewBest(best, 499)).toBe(true)
    expect(isNewBest(null, 99999999)).toBe(true)
  })
})

describe('loadBest (S-AC-12)', () => {
  const valid = { v: 1, timeMs: 1000, pieces: 10, finesseFaults: 0, setAt: 5 }
  const cases: Record<string, string> = {
    'not JSON': 'x{',
    'v 2': JSON.stringify({ ...valid, v: 2 }),
    'negative timeMs': JSON.stringify({ ...valid, timeMs: -1 }),
    'fractional timeMs': JSON.stringify({ ...valid, timeMs: 1.5 }),
    'string timeMs': JSON.stringify({ ...valid, timeMs: '1000' }),
    'zero pieces': JSON.stringify({ ...valid, pieces: 0 }),
    'missing field': JSON.stringify({ v: 1, timeMs: 1000, pieces: 10, finesseFaults: 0 }),
    'null': 'null',
  }
  for (const [name, text] of Object.entries(cases)) {
    it(`reads ${name} as no best`, () => {
      expect(loadBest(createMemoryStore({ [KEY]: text }))).toBeNull()
    })
  }
  it('reads a valid value', () => {
    expect(loadBest(createMemoryStore({ [KEY]: JSON.stringify(valid) }))).toEqual({ timeMs: 1000, pieces: 10, finesseFaults: 0, setAt: 5 })
  })
})

describe('throwing storage (S-AC-14, U-AC-31)', () => {
  it('finishes with saved false and newBest true when setItem throws', () => {
    const store: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
    }
    const out = recordFinish(store, run, 1)
    expect(out.newBest).toBe(true)
    expect(out.saved).toBe(false)
  })
  it('reads as no best when getItem throws', () => {
    const store: KeyValueStore = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {},
    }
    expect(loadBest(store)).toBeNull()
  })
})
