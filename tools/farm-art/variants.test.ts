import { describe, expect, it } from 'vitest'
import { CROPS, CROP_STAGES, FACINGS, PACK_CROPS, RARITIES, UPGRADE_LEVELS, WEATHER_ICONS } from './manifest.ts'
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

  /** Alpha mask of a frame: its silhouette. */
  const mask = (name: string): Uint8Array => {
    const f = get(name)
    return Uint8Array.from({ length: f.w * f.h }, (_, i) => (f.rgba[i * 4 + 3] > 0 ? 1 : 0))
  }
  const differentMasks = (names: readonly string[]): void => {
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) expect(same(mask(names[i]), mask(names[j])), `${names[i]} vs ${names[j]}`).toBe(false)
    }
  }

  it('A-AC-14 the twelve ripe crops have different silhouettes, and so do the pack crops at every stage', () => {
    differentMasks(CROPS.map((c) => `crop.${c}.3`))
    for (let s = 0; s < CROP_STAGES; s++) differentMasks(PACK_CROPS.map((c) => `crop.${c}.${s}`))
  })

  it('A-AC-16 weather icons, rarity markers and upgrade levels differ in silhouette', () => {
    differentMasks(WEATHER_ICONS.map((w) => `icon.weather.${w}`))
    differentMasks(RARITIES.map((r) => `rarity.${r}`))
    for (const u of ['icon.basket', 'item.hoe', 'item.wateringCan']) {
      differentMasks(UPGRADE_LEVELS.map((l) => (u.startsWith('item.') && l === 1 ? u : `${u}.${l}`)))
    }
    // The sluice frame never changes; its gate does.
    pairwiseDifferent(UPGRADE_LEVELS.map((l) => `icon.sluice.${l}`))
  })
})

describe('channels', () => {
  const ARMS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] } as const
  const hex = (f: Frame, x: number, y: number): string => [...f.rgba.subarray((y * f.w + x) * 4, (y * f.w + x) * 4 + 4)].join()
  const compose = (names: readonly string[]): Frame => {
    const base = { ...get(names[0]), rgba: get(names[0]).rgba.slice() }
    for (const f of names.slice(1).map(get)) {
      for (let i = 0; i < f.rgba.length; i += 4) if (f.rgba[i + 3] > 0) base.rgba.set(f.rgba.subarray(i, i + 4), i)
    }
    return base
  }

  it('A-AC-17 the hub and any arms join without a gap, in any draw order, and lips close the other sides', () => {
    const lips = new Set((['skin-light', 'skin-mid', 'skin-dark'] as const).map((r) => [...hexToRgb(BASE_PALETTE[r]), 255].join()))
    for (const state of ['dry', 'wet', 'frozen']) {
      for (let set = 0; set < 16; set++) {
        const arms = (['n', 'e', 's', 'w'] as const).filter((_, i) => (set >> i) & 1)
        const ids = arms.map((a) => `channel.${state}.${a}`)
        const tile = compose([`channel.${state}.hub`, ...ids])
        expect(same(tile.rgba, compose([`channel.${state}.hub`, ...ids.slice().reverse()]).rgba)).toBe(true)
        for (const [arm, [dx, dy]] of Object.entries(ARMS)) {
          // Walk from the hub's bed to the tile edge over the 6 px wide bed.
          for (let across = 5; across < 11; across++) {
            for (let d = 3; d < 8; d++) {
              const x = dx === 0 ? across : dx < 0 ? 7 - d : 8 + d
              const y = dy === 0 ? across : dy < 0 ? 7 - d : 8 + d
              const key = hex(tile, x, y)
              const label = `${state} ${set} ${arm} ${x},${y}`
              if ((arms as readonly string[]).includes(arm)) expect(key.endsWith(',255') && !lips.has(key), label).toBe(true)
              else expect(lips.has(key) || key.endsWith(',0'), label).toBe(true)
            }
          }
        }
      }
    }
  })
})
