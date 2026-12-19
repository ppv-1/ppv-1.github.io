import { describe, expect, it } from 'vitest'
import { CROPS, FACINGS } from './manifest.ts'
import { BASE_PALETTE, PLAYER_COUNT, SEASONS, hexToRgb } from './palette.ts'
import { bake } from './pipeline.ts'
import type { Frame } from './variants.ts'

const { frames } = bake()
const byName = new Map<string, Frame>(frames.map((f) => [f.name, f]))

function get(name: string): Frame {
  const f = byName.get(name)
  if (f === undefined) throw new Error(`no frame ${name}`)
  return f
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i])

function pairwiseDifferent(names: readonly string[]): void {
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) expect(same(get(names[i]).rgba, get(names[j]).rgba), `${names[i]} vs ${names[j]}`).toBe(false)
  }
}

function mirror(f: Frame): Uint8Array {
  const out = new Uint8Array(f.rgba.length)
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) out.set(f.rgba.subarray((y * f.w + x) * 4, (y * f.w + x) * 4 + 4), (y * f.w + (f.w - 1 - x)) * 4)
  }
  return out
}

function luminance(f: Frame): number {
  let sum = 0
  let n = 0
  for (let i = 0; i < f.rgba.length; i += 4) {
    if (f.rgba[i + 3] === 0) continue
    sum += 0.2126 * f.rgba[i] + 0.7152 * f.rgba[i + 1] + 0.0722 * f.rgba[i + 2]
    n++
  }
  return sum / n
}

describe('season variants', () => {
  it('A-AC-9 ground and tree differ in every pair of seasons; water differs spring to winter', () => {
    pairwiseDifferent(SEASONS.map((s) => `ground.${s}.0`))
    pairwiseDifferent(SEASONS.map((s) => `tree.${s}`))
    pairwiseDifferent(['water.spring.0', 'water.winter.0'])
  })
})

describe('player variants', () => {
  it('A-AC-10 the four players differ in every frame; left mirrors right', () => {
    for (const f of frames.filter((x) => x.name.startsWith('player.0.'))) {
      pairwiseDifferent(Array.from({ length: PLAYER_COUNT }, (_, p) => f.name.replace('player.0.', `player.${p}.`)))
    }
    expect(FACINGS).toContain('left')
    for (const f of frames.filter((x) => /^player\.\d\.right\./.test(x.name))) {
      expect(same(get(f.name.replace('.right.', '.left.')).rgba, mirror(f)), f.name).toBe(true)
    }
  })
})

describe('readability', () => {
  it('A-AC-13 wet soil is clearly darker than dry soil and carries a sheen', () => {
    const dry = get('soil.tilled.dry')
    const wet = get('soil.tilled.wet')
    expect(luminance(wet)).toBeLessThanOrEqual(luminance(dry) * 0.75)
    const [r, g, b] = hexToRgb(BASE_PALETTE['water-light'])
    let sheen = 0
    for (let i = 0; i < wet.rgba.length; i += 4) if (wet.rgba[i] === r && wet.rgba[i + 1] === g && wet.rgba[i + 2] === b) sheen++
    expect(sheen).toBeGreaterThanOrEqual(3)
  })

  it('A-AC-14 the six ripe crops have different silhouettes', () => {
    const masks = CROPS.map((c) => {
      const f = get(`crop.${c}.3`)
      return Uint8Array.from({ length: f.w * f.h }, (_, i) => (f.rgba[i * 4 + 3] > 0 ? 1 : 0))
    })
    for (let i = 0; i < masks.length; i++) for (let j = i + 1; j < masks.length; j++) expect(same(masks[i], masks[j])).toBe(false)
  })
})
