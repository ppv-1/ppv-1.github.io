import { describe, expect, it } from 'vitest'
import {
  BINDABLE_ACTIONS,
  bindKey,
  clampHandling,
  controlsHint,
  defaultSettings,
  isReservedCode,
  loadSettings,
  resetHandling,
  resetKeys,
  saveSettings,
  swapKey,
} from './settings.ts'
import type { BindableAction, KeyBindings, Settings } from './settings.ts'
import { createMemoryStore } from './storage.ts'
import type { KeyValueStore } from './storage.ts'

const DEFAULT_KEYS_SPEC: KeyBindings = {
  moveLeft: 'ArrowLeft',
  moveRight: 'ArrowRight',
  softDrop: 'ArrowDown',
  hardDrop: 'Space',
  rotateCW: 'ArrowUp',
  rotateCCW: 'KeyZ',
  rotate180: 'KeyA',
  hold: 'KeyC',
  restart: 'KeyR',
}

function throwingStore(): KeyValueStore {
  return {
    getItem: () => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('denied')
    },
  }
}

describe('defaultSettings (U-AC-25)', () => {
  it('has the spec handling, key table and the given reduceMotion', () => {
    const s = defaultSettings(true)
    expect(s.handling).toEqual({ das: 133, arr: 10, sdf: 20 })
    expect(s.keys).toEqual(DEFAULT_KEYS_SPEC)
    expect(s.reduceMotion).toBe(true)
    expect(defaultSettings(false).reduceMotion).toBe(false)
  })
  it('returns fresh objects each call', () => {
    const a = defaultSettings(false)
    a.keys.hold = 'KeyX'
    expect(defaultSettings(false).keys.hold).toBe('KeyC')
  })
})

describe('bindKey (U-AC-26)', () => {
  const keys = defaultSettings(false).keys
  it('binds a free code and changes only that action', () => {
    const r = bindKey(keys, 'hold', 'KeyX')
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(r.keys).toEqual({ ...DEFAULT_KEYS_SPEC, hold: 'KeyX' })
  })
  it('returns same for the own code', () => {
    expect(bindKey(keys, 'hold', 'KeyC')).toEqual({ kind: 'same' })
  })
  it('returns reserved for reserved codes', () => {
    for (const code of ['Escape', 'Enter', 'Tab', 'F5', 'F12', 'ControlLeft', 'AltRight', 'MetaLeft', 'CapsLock', 'ContextMenu']) {
      expect(bindKey(keys, 'hold', code)).toEqual({ kind: 'reserved' })
    }
    expect(isReservedCode('ShiftLeft')).toBe(false)
  })
  it('names the other action on conflict and leaves keys unchanged', () => {
    const before = { ...keys }
    expect(bindKey(keys, 'hold', 'KeyZ')).toEqual({ kind: 'conflict', other: 'rotateCCW' })
    expect(keys).toEqual(before)
  })
})

describe('swapKey (U-AC-27)', () => {
  it('exchanges two codes', () => {
    const keys = defaultSettings(false).keys
    const next = swapKey(keys, 'hold', 'KeyZ')
    expect(next.hold).toBe('KeyZ')
    expect(next.rotateCCW).toBe('KeyC')
    expect(keys.hold).toBe('KeyC')
  })
  it('keeps 9 distinct non-reserved codes after 1000 random operations', () => {
    let keys = defaultSettings(false).keys
    let seed = 12345
    const rand = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed % n
    }
    const pool = ['KeyA', 'KeyB', 'KeyC', 'KeyZ', 'ArrowLeft', 'Space', 'KeyR', 'KeyQ', 'Digit1', 'ShiftLeft', 'Escape', 'F5', 'Enter', 'ControlLeft']
    for (let i = 0; i < 1000; i++) {
      const action = BINDABLE_ACTIONS[rand(BINDABLE_ACTIONS.length)] as BindableAction
      const code = pool[rand(pool.length)] as string
      if (rand(2) === 0) {
        const r = bindKey(keys, action, code)
        if (r.kind === 'ok') keys = r.keys
      } else {
        keys = swapKey(keys, action, code)
      }
      const codes = BINDABLE_ACTIONS.map((a) => keys[a])
      expect(new Set(codes).size).toBe(9)
      expect(codes.some(isReservedCode)).toBe(false)
    }
  })
})

describe('loadSettings and saveSettings (U-AC-28, U-AC-31)', () => {
  const fallback = defaultSettings(false)
  it('returns defaults for missing, invalid JSON and v 2', () => {
    expect(loadSettings(createMemoryStore(), false)).toEqual(fallback)
    expect(loadSettings(createMemoryStore({ 'tet.settings': '{nope' }), false)).toEqual(fallback)
    const v2 = JSON.stringify({ v: 2, handling: { das: 200, arr: 0, sdf: 'instant' }, keys: DEFAULT_KEYS_SPEC, reduceMotion: true })
    expect(loadSettings(createMemoryStore({ 'tet.settings': v2 }), false)).toEqual(fallback)
  })
  it('DAS 501 resets only the handling', () => {
    const bad = { v: 1, handling: { das: 501, arr: 10, sdf: 20 }, keys: { ...DEFAULT_KEYS_SPEC, hold: 'KeyX' }, reduceMotion: true }
    const s = loadSettings(createMemoryStore({ 'tet.settings': JSON.stringify(bad) }), false)
    expect(s.handling).toEqual({ das: 133, arr: 10, sdf: 20 })
    expect(s.keys.hold).toBe('KeyX')
    expect(s.reduceMotion).toBe(true)
  })
  it('two equal key codes reset only the keys', () => {
    const bad = { v: 1, handling: { das: 200, arr: 0, sdf: 'instant' }, keys: { ...DEFAULT_KEYS_SPEC, hold: 'KeyZ' }, reduceMotion: false }
    const s = loadSettings(createMemoryStore({ 'tet.settings': JSON.stringify(bad) }), true)
    expect(s.keys).toEqual(DEFAULT_KEYS_SPEC)
    expect(s.handling).toEqual({ das: 200, arr: 0, sdf: 'instant' })
  })
  it('rejects reserved, malformed and non-integer values', () => {
    const base = { v: 1, handling: { das: 133, arr: 10, sdf: 20 }, keys: DEFAULT_KEYS_SPEC, reduceMotion: false }
    const reserved = { ...base, keys: { ...DEFAULT_KEYS_SPEC, hold: 'Escape' } }
    expect(loadSettings(createMemoryStore({ 'tet.settings': JSON.stringify(reserved) }), false).keys).toEqual(DEFAULT_KEYS_SPEC)
    const frac = { ...base, handling: { das: 133.5, arr: 10, sdf: 20 } }
    expect(loadSettings(createMemoryStore({ 'tet.settings': JSON.stringify(frac) }), false).handling.das).toBe(133)
    const badSdf = { ...base, handling: { das: 133, arr: 10, sdf: 41 } }
    expect(loadSettings(createMemoryStore({ 'tet.settings': JSON.stringify(badSdf) }), false).handling.sdf).toBe(20)
    const badCode = { ...base, keys: { ...DEFAULT_KEYS_SPEC, hold: '1bad' } }
    expect(loadSettings(createMemoryStore({ 'tet.settings': JSON.stringify(badCode) }), false).keys).toEqual(DEFAULT_KEYS_SPEC)
  })
  it('does not rewrite corrupt data on load', () => {
    const store = createMemoryStore({ 'tet.settings': 'garbage' })
    loadSettings(store, false)
    expect(store.dump()).toEqual({ 'tet.settings': 'garbage' })
  })
  it('save then load round-trips and writes tet. keys with v 1', () => {
    const store = createMemoryStore()
    const s: Settings = {
      handling: { das: 200, arr: 0, sdf: 'instant' },
      keys: { ...DEFAULT_KEYS_SPEC, hold: 'KeyX' },
      reduceMotion: true,
    }
    expect(saveSettings(store, s)).toBe(true)
    expect(loadSettings(store, false)).toEqual(s)
    const dump = store.dump()
    for (const [k, v] of Object.entries(dump)) {
      expect(k.startsWith('tet.')).toBe(true)
      expect((JSON.parse(v) as { v: number }).v).toBe(1)
    }
  })
  it('survives a store that throws', () => {
    const store = throwingStore()
    expect(loadSettings(store, true)).toEqual(defaultSettings(true))
    expect(saveSettings(store, fallback)).toBe(false)
  })
})

describe('clampHandling (U-AC-29)', () => {
  it('rounds and clamps', () => {
    expect(clampHandling({ das: 600.4, arr: -3, sdf: 0 })).toEqual({ das: 500, arr: 0, sdf: 1 })
    expect(clampHandling({ das: 133.6, arr: 250, sdf: 99 })).toEqual({ das: 134, arr: 200, sdf: 40 })
    expect(clampHandling({ das: 10, arr: 5, sdf: 'instant' }).sdf).toBe('instant')
  })
})

describe('resets (U-AC-30)', () => {
  const custom: Settings = {
    handling: { das: 200, arr: 0, sdf: 'instant' },
    keys: { ...DEFAULT_KEYS_SPEC, hold: 'KeyX' },
    reduceMotion: true,
  }
  it('reset keys leaves handling and reduceMotion', () => {
    const r = resetKeys(custom)
    expect(r.keys).toEqual(DEFAULT_KEYS_SPEC)
    expect(r.handling).toEqual(custom.handling)
    expect(r.reduceMotion).toBe(true)
  })
  it('reset handling leaves keys and reduceMotion', () => {
    const r = resetHandling(custom)
    expect(r.handling).toEqual({ das: 133, arr: 10, sdf: 20 })
    expect(r.keys).toEqual(custom.keys)
    expect(r.reduceMotion).toBe(true)
  })
})

describe('controlsHint (U-AC-51)', () => {
  it('is the rule 15.11 line for the default keys', () => {
    expect(controlsHint(DEFAULT_KEYS_SPEC)).toBe(
      'Move \u2190 \u2192  \u00b7  Soft drop \u2193  \u00b7  Hard drop Space  \u00b7  Rotate \u2191 Z A  \u00b7  Hold C  \u00b7  Restart R',
    )
  })
  it('follows a rebind', () => {
    expect(controlsHint({ ...DEFAULT_KEYS_SPEC, hold: 'KeyX' })).toContain('Hold X')
  })
  it('shows every bindable action once', () => {
    const keys = Object.fromEntries(BINDABLE_ACTIONS.map((a, i) => [a, `Digit${i + 1}`])) as KeyBindings
    const hint = controlsHint(keys)
    for (const code of Object.values(keys)) expect(hint.split(code.slice(5)).length).toBe(2)
  })
})
