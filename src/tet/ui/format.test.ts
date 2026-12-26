import { describe, expect, it } from 'vitest'
import { DEFAULT_WS_URL, wsUrl } from './config.ts'
import { countdownLabel, formatClock, formatPps, formatTime, linesLeft } from './format.ts'
import { createSeedSource, devSeed, newSeed } from './seed.ts'

describe('formatTime (S-AC-1)', () => {
  it('formats the spec examples', () => {
    expect(formatTime(0)).toBe('0:00.000')
    expect(formatTime(3456)).toBe('0:03.456')
    expect(formatTime(61001)).toBe('1:01.001')
    expect(formatTime(3599999)).toBe('59:59.999')
    expect(formatTime(3600000)).toBe('1:00:00.000')
    expect(formatTime(725007)).toBe('12:05.007')
  })
  it('floors fractional input and clamps negatives', () => {
    expect(formatTime(3456.9)).toBe('0:03.456')
    expect(formatTime(-5)).toBe('0:00.000')
  })
})

describe('formatPps and linesLeft (S-AC-2, S-AC-3)', () => {
  it('formats with two decimals', () => {
    expect(formatPps(25 / 10)).toBe('2.50')
    expect(formatPps(0)).toBe('0.00')
  })
  it('counts lines left', () => {
    expect(linesLeft(40, 0)).toBe(40)
    expect(linesLeft(40, 23)).toBe(17)
    expect(linesLeft(40, 42)).toBe(0)
  })
})

describe('formatClock', () => {
  it('formats m:ss', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65999)).toBe('1:05')
  })
})

describe('countdownLabel (S-AC-4)', () => {
  it('maps remaining time to labels', () => {
    expect(countdownLabel(3000)).toBe('3')
    expect(countdownLabel(2001)).toBe('3')
    expect(countdownLabel(2000)).toBe('2')
    expect(countdownLabel(1001)).toBe('2')
    expect(countdownLabel(1000)).toBe('1')
    expect(countdownLabel(1)).toBe('1')
    expect(countdownLabel(0)).toBe('Go')
    expect(countdownLabel(-599)).toBe('Go')
    expect(countdownLabel(-600)).toBeNull()
  })
})

describe('seeds (S-AC-10, U-AC-41)', () => {
  it('newSeed uses the injected fill and gives u32 values', () => {
    expect(newSeed((a) => Uint32Array.of(4294967295, ...a.slice(1)))).toBe(4294967295)
    expect(newSeed((a) => a)).toBe(0)
  })
  it('seed source differs between calls and honours a fixed dev seed', () => {
    let n = 0
    const fill = (a: Uint32Array): Uint32Array => {
      a[0] = ++n * 1000003
      return a
    }
    const src = createSeedSource(fill, null)
    expect(src()).not.toBe(src())
    const fixed = createSeedSource(fill, 42)
    expect(fixed()).toBe(42)
    expect(fixed()).toBe(42)
  })
  it('devSeed parses only valid integers', () => {
    expect(devSeed('?seed=42')).toBe(42)
    expect(devSeed('?seed=4294967295')).toBe(4294967295)
    expect(devSeed('?seed=0')).toBe(0)
    for (const bad of ['?seed=-1', '?seed=1.5', '?seed=4294967296', '?seed=abc', '', '?other=1', '?seed=']) {
      expect(devSeed(bad)).toBeNull()
    }
  })
})

describe('wsUrl (U-AC-41)', () => {
  it('returns the env value or the default', () => {
    expect(wsUrl({ VITE_WS_URL: 'wss://example.test/x' })).toBe('wss://example.test/x')
    expect(wsUrl({})).toBe('ws://localhost:8787')
    expect(wsUrl({ VITE_WS_URL: '' })).toBe(DEFAULT_WS_URL)
    expect(wsUrl({ VITE_WS_URL: 5 })).toBe(DEFAULT_WS_URL)
  })
})
