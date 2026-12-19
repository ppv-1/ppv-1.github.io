import { describe, expect, it } from 'vitest'
import type { Season, Weather } from '../engine/index.ts'
import { TILE_PX } from './sprites.ts'
import { ART_LEAN, DROP_STYLES, MAX_DROPS, dropCount, dropKind, placeDrop, skyTint } from './weather-fx.ts'
import type { DropKind, DropPos } from './weather-fx.ts'

const WEATHERS: Weather[] = ['clear', 'rain', 'storm', 'bright', 'frost']
const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter']
const KINDS: DropKind[] = ['rain', 'storm', 'snow']

describe('dropKind', () => {
  it('rain is snow in winter, a storm is always a storm, other weather has no drops', () => {
    expect(dropKind('rain', 'spring')).toBe('rain')
    expect(dropKind('rain', 'winter')).toBe('snow')
    expect(dropKind('storm', 'summer')).toBe('storm')
    for (const w of ['clear', 'bright', 'frost'] as const) for (const s of SEASONS) expect(dropKind(w, s)).toBeNull()
  })
})

describe('dropCount (AL-AC-27)', () => {
  it('reduced motion makes no drops, and no kind exceeds MAX_DROPS', () => {
    for (const k of [...KINDS, null]) expect(dropCount(k, true)).toBe(0)
    for (const k of KINDS) expect(dropCount(k, false)).toBeLessThanOrEqual(MAX_DROPS)
    expect(MAX_DROPS).toBe(160)
    expect(dropCount(null, false)).toBe(0)
  })
  it('a storm is heavier than rain', () => {
    expect(dropCount('storm', false)).toBeGreaterThan(dropCount('rain', false))
    expect(DROP_STYLES.storm.slant).toBeGreaterThan(DROP_STYLES.rain.slant)
    expect(DROP_STYLES.storm.speed).toBeGreaterThan(DROP_STYLES.rain.speed)
  })
})

describe('drop angle', () => {
  it('a streak leans as far as it travels, with the lean of the art counted in', () => {
    for (const kind of ['rain', 'storm'] as const) expect(Math.tan(DROP_STYLES[kind].angle + ART_LEAN)).toBeCloseTo(DROP_STYLES[kind].slant)
    expect(DROP_STYLES.snow.angle).toBe(0)
  })
})

describe('placeDrop', () => {
  const W = 400
  const H = 220
  const out: DropPos = { x: 0, y: 0 }

  it('keeps every drop inside the view plus one tile of margin, for every kind and time', () => {
    for (const kind of KINDS) {
      for (const now of [0, 333, 5000, 123456]) {
        for (let i = 0; i < MAX_DROPS; i++) {
          placeDrop(i, now, W, H, kind, out)
          expect(out.x).toBeGreaterThanOrEqual(-TILE_PX)
          expect(out.x).toBeLessThanOrEqual(W + TILE_PX)
          expect(out.y).toBeGreaterThanOrEqual(-TILE_PX)
          expect(out.y).toBeLessThanOrEqual(H + TILE_PX)
        }
      }
    }
  })
  it('is a pure function of its arguments, on whole art pixels', () => {
    const a: DropPos = { x: 0, y: 0 }
    placeDrop(7, 1234, W, H, 'storm', out)
    placeDrop(7, 1234, W, H, 'storm', a)
    expect(a).toEqual(out)
    expect(Number.isInteger(out.x) && Number.isInteger(out.y)).toBe(true)
  })
  it('falls: y grows with time until the drop wraps, and the drops are spread out', () => {
    placeDrop(3, 0, W, H, 'rain', out)
    const y0 = out.y
    placeDrop(3, 100, W, H, 'rain', out)
    expect(out.y).toBeGreaterThan(y0)
    const xs = new Set<number>()
    for (let i = 0; i < 100; i++) {
      placeDrop(i, 0, W, H, 'rain', out)
      xs.add(out.x)
    }
    expect(xs.size).toBeGreaterThan(60)
  })
})

describe('skyTint', () => {
  it('has a tint for every weather but clear, storm darkest, bright warm and frost cool', () => {
    expect(skyTint('clear', 'spring').alpha).toBe(0)
    for (const w of WEATHERS.filter((x) => x !== 'clear')) expect(skyTint(w, 'spring').alpha).toBeGreaterThan(0)
    const red = (c: number): number => c >> 16
    const blue = (c: number): number => c & 0xff
    expect(skyTint('bright', 'summer').alpha).toBeLessThan(0.3)
    expect(red(skyTint('bright', 'summer').color)).toBeGreaterThan(blue(skyTint('bright', 'summer').color))
    expect(blue(skyTint('frost', 'winter').color)).toBeGreaterThan(red(skyTint('frost', 'winter').color))
    expect(skyTint('storm', 'summer').alpha).toBeGreaterThan(skyTint('rain', 'spring').alpha)
  })
})
