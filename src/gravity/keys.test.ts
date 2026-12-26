import { describe, expect, it } from 'vitest'
import { DEFAULT_KEYS, keyName, parseKeys, rebind } from './keys.ts'

describe('key bindings (rule 14)', () => {
  it('swaps when the new key is already in use', () => {
    const keys = rebind(DEFAULT_KEYS, 'jump', 'KeyE')
    expect([keys.jump, keys.superJump]).toEqual(['KeyE', 'Space'])
    expect(rebind(keys, 'jump', 'KeyE')).toEqual(keys)
  })
  it('reads back what was stored and rejects damaged or doubled bindings', () => {
    const keys = rebind(DEFAULT_KEYS, 'grapple', 'Mouse2')
    expect(parseKeys(JSON.stringify(keys))).toEqual(keys)
    for (const bad of [null, '{', 'null', '{"jump":"KeyJ"}', JSON.stringify({ ...DEFAULT_KEYS, jump: 'KeyW' })]) expect(parseKeys(bad)).toEqual(DEFAULT_KEYS)
  })
  it('names keys for people', () => {
    expect(['KeyW', 'Digit1', 'ControlLeft', 'ArrowUp', 'Mouse3', 'BracketLeft'].map(keyName)).toEqual(['W', '1', 'Ctrl', 'Up arrow', 'Mouse 4', 'Bracket Left'])
  })
})
