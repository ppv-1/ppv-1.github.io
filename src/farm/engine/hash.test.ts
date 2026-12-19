import { describe, expect, it } from 'vitest'
import { canonicalJson, fnv1a, hashState } from './hash.ts'
import { addPlayer, makeState, setCrop, setPlot } from './test-helpers.ts'

describe('hash (rule 18.4)', () => {
  it('G-AC-47 fnv1a matches the rule-18.4 vectors', () => {
    expect(fnv1a('')).toBe('811c9dc5')
    expect(fnv1a('abc')).toBe('1a47e90b')
    expect(fnv1a('{}')).toBe('5465b825')
  })

  it('G-AC-47 fnv1a always returns 8 lowercase hex digits', () => {
    for (const s of ['a', 'é', '\u{1F600}', 'x'.repeat(1000)]) expect(fnv1a(s)).toMatch(/^[0-9a-f]{8}$/)
  })

  it('canonicalJson sorts object keys at every level, keeps array order and has no whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}',
    )
    expect(canonicalJson('a"b')).toBe('"a\\"b"')
    expect(canonicalJson([])).toBe('[]')
    expect(canonicalJson({})).toBe('{}')
    expect(canonicalJson(true)).toBe('true')
    expect(canonicalJson({ B: 1, a: 2, _: 3 })).toBe('{"B":1,"_":3,"a":2}')
  })

  it('G-AC-47 hashState ignores key insertion order', () => {
    const s1 = makeState({ seed: 7 })
    setPlot(s1, 3, 10)
    setCrop(s1, 5, 12, { kind: 'dewbulb', days: 1 })
    addPlayer(s1, 'p1')
    addPlayer(s1, 'p2')
    const s2 = makeState({ seed: 7 })
    addPlayer(s2, 'p2', { spawnIndex: 1 })
    addPlayer(s2, 'p1', { spawnIndex: 0 })
    setCrop(s2, 5, 12, { kind: 'dewbulb', days: 1 })
    setPlot(s2, 3, 10)
    expect(JSON.stringify(s1)).not.toBe(JSON.stringify(s2))
    expect(hashState(s1)).toBe(hashState(s2))
    const reordered = Object.fromEntries(Object.entries(s1).reverse())
    expect(hashState(reordered as typeof s1)).toBe(hashState(s1))
  })

  it('G-AC-47 hashState changes when one plot changes, and reads only', () => {
    const s = makeState()
    setPlot(s, 3, 10)
    const before = JSON.stringify(s)
    const h = hashState(s)
    expect(JSON.stringify(s)).toBe(before)
    expect(h).toBe(fnv1a(canonicalJson(s)))
    setPlot(s, 3, 10, { watered: true, crop: null })
    expect(hashState(s)).not.toBe(h)
  })
})
