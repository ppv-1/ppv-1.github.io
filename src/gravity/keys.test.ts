import { describe, expect, it } from 'vitest'
import { DEFAULT_KEYS, keyName, parseKeys, rebind } from './keys.ts'
import { parseLook } from './storage.ts'
import { formatTime } from './time.ts'

describe('key bindings (rule 14)', () => {
  it('starts with one key per control', () => {
    expect(Object.values(DEFAULT_KEYS).every(([first, second]) => first !== '' && second === '')).toBe(true)
  })
  it('swaps when the new key is already in use, across first and second keys', () => {
    const keys = rebind(DEFAULT_KEYS, 'jump', 0, 'KeyE')!
    expect([keys.jump, keys.superJump]).toEqual([['KeyE', ''], ['Space', '']])
    expect(rebind(keys, 'jump', 0, 'KeyE')).toEqual(keys)
    const two = rebind(rebind(DEFAULT_KEYS, 'jump', 1, 'KeyJ')!, 'dive', 1, 'KeyK')!
    const swapped = rebind(two, 'dive', 1, 'KeyJ')!
    expect([swapped.jump, swapped.dive]).toEqual([['Space', 'KeyK'], ['KeyC', 'KeyJ']])
    expect(rebind(two, 'jump', 0, 'KeyJ')!.jump).toEqual(['KeyJ', 'Space'])
    expect(rebind(DEFAULT_KEYS, 'jump', 1, 'Space')).toEqual(DEFAULT_KEYS)
  })
  it('clears a second key, and never leaves a control without any', () => {
    const two = rebind(DEFAULT_KEYS, 'jump', 1, 'KeyJ')!
    expect(rebind(two, 'jump', 1, '')).toEqual(DEFAULT_KEYS)
    expect(rebind(DEFAULT_KEYS, 'jump', 1, 'KeyW')).toBeNull()
    // Forward has a second key here, which moves up.
    const spare = rebind(DEFAULT_KEYS, 'forward', 1, 'ArrowUp')!
    expect(rebind(spare, 'jump', 1, 'KeyW')).toMatchObject({ jump: ['Space', 'KeyW'], forward: ['ArrowUp', ''] })
  })
  it('reads back what was stored and rejects damaged or doubled bindings', () => {
    const keys = rebind(DEFAULT_KEYS, 'grapple', 1, 'Mouse2')!
    expect(parseKeys(JSON.stringify(keys))).toEqual(keys)
    const damaged = [['KeyW', ''], ['', 'KeyJ'], ['KeyJ'], ['KeyJ', 5], 7].map((jump) => JSON.stringify({ ...DEFAULT_KEYS, jump }))
    for (const bad of [null, '{', 'null', ...damaged]) expect(parseKeys(bad)).toEqual(DEFAULT_KEYS)
  })
  it('keeps bindings stored before second keys, and before a control was added', () => {
    const { tapStrafe, ...older } = Object.fromEntries(Object.entries(DEFAULT_KEYS).map(([action, [code]]) => [action, code]))
    const read = parseKeys(JSON.stringify({ ...older, jump: 'KeyJ' }))
    expect(read).toEqual({ ...DEFAULT_KEYS, jump: ['KeyJ', ''], tapStrafe: [tapStrafe, ''] })
  })
  it('names keys for people', () => {
    expect(['KeyW', 'Digit1', 'ControlLeft', 'ArrowUp', 'Mouse3', 'BracketLeft', ''].map(keyName)).toEqual(['W', '1', 'Ctrl', 'Up arrow', 'Mouse 4', 'Bracket Left', 'None'])
  })
})

describe('stored sensitivity and shown times', () => {
  it('falls back to the standard speed outside the range', () => {
    expect([null, '0.5', '9', '', 'x'].map(parseLook)).toEqual([1, 0.5, 1, 1, 1])
  })
  it('shows times to the millisecond, with minutes only when there are any', () => {
    expect([0, 27_725, 59_999, 60_000, 600_010].map(formatTime)).toEqual(['0.000', '27.725', '59.999', '1:00.000', '10:00.010'])
  })
})
