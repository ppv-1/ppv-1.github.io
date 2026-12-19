import { describe, expect, it } from 'vitest'
import { resolveFarmUrl } from './url.ts'

describe('resolveFarmUrl (N-AC-22)', () => {
  it.each([
    [undefined, 'http://localhost:2567'],
    ['', 'http://localhost:2567'],
    ['   ', 'http://localhost:2567'],
    [' https://tet-relay.onrender.com/farm/ ', 'https://tet-relay.onrender.com/farm'],
    ['wss://h/farm', 'https://h/farm'],
    ['ws://localhost:2567', 'http://localhost:2567'],
    ['http://a:1///', 'http://a:1'],
    ['ftp://x', 'http://localhost:2567'],
    ['no-scheme.example', 'http://localhost:2567'],
    ['https://', 'http://localhost:2567'],
  ])('%j -> %s', (raw, want) => {
    expect(resolveFarmUrl(raw)).toBe(want)
  })
})
