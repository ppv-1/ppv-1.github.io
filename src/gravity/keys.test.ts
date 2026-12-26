import { describe, expect, it } from 'vitest'
import { DEFAULT_KEYS, keyName, parseKeys, rebind } from './keys.ts'
import { parseLook } from './storage.ts'
import { formatTime } from './time.ts'

describe('key bindings (rule 14)', () => {
  it('swaps when the new key is already in use', () => {
    const keys = rebind(DEFAULT_KEYS, 'jump', 'KeyE')
    expect([keys.jump, keys.superJump]).toEqual(['KeyE', 'Space'])
    expect(rebind(keys, 'jump', 'KeyE')).toEqual(keys)
  })
  it('reads back what was stored and rejects damaged or doubled bindings', () => {
    const keys = rebind(DEFAULT_KEYS, 'grapple', 'Mouse2')
    expect(parseKeys(JSON.stringify(keys))).toEqual(keys)
    for (const bad of [null, '{', 'null', JSON.stringify({ ...DEFAULT_KEYS, jump: 'KeyW' })]) expect(parseKeys(bad)).toEqual(DEFAULT_KEYS)
  })
  it('keeps the player\'s keys when a control is added', () => {
    const { tapStrafe, ...older } = rebind(DEFAULT_KEYS, 'jump', 'KeyJ')
    expect(parseKeys(JSON.stringify(older))).toEqual({ ...older, tapStrafe })
  })
  it('names keys for people', () => {
    expect(['KeyW', 'Digit1', 'ControlLeft', 'ArrowUp', 'Mouse3', 'BracketLeft'].map(keyName)).toEqual(['W', '1', 'Ctrl', 'Up arrow', 'Mouse 4', 'Bracket Left'])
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
