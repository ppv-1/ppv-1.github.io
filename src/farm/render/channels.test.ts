import { describe, expect, it } from 'vitest'
import { MAP_H, MAP_W, tileAt, tileIndex } from '../engine/index.ts'
import { CHANNEL_NONE, channelCode, encodeChannels } from './channels.ts'

function run(laid: number[], fed: number[], frozen = false) {
  const codes = new Uint8Array(MAP_W * MAP_H)
  const changed = new Uint16Array(MAP_W * MAP_H)
  const n = encodeChannels(new Set(laid), new Set(fed), frozen, codes, changed, new Set())
  return { codes, changed, n }
}

// A soil tile whose four neighbours are soil, so arms depend only on the channels laid.
function inland(): { x: number; y: number } {
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => tileAt(x + dx, y + dy) === 'soil')) return { x, y }
    }
  }
  throw new Error('no inland soil')
}

describe('encodeChannels (almanac.md rule 5, art.md rule 10)', () => {
  it('draws a lone dry channel as a closed hub and a joined run with arms toward each other', () => {
    const { x, y } = inland()
    const a = tileIndex(x, y)
    const b = tileIndex(x + 1, y)
    expect(run([a], []).codes[a]).toBe(channelCode(0, 0))
    const pair = run([a, b], [])
    expect(pair.codes[a]).toBe(channelCode(0, 2)) // east arm
    expect(pair.codes[b]).toBe(channelCode(0, 8)) // west arm
    expect(pair.n).toBe(2)
  })

  it('shows fed channels wet, and frozen on a frost day; unfed ones stay dry', () => {
    const { x, y } = inland()
    const a = tileIndex(x, y)
    const b = tileIndex(x + 1, y)
    expect(run([a, b], [a]).codes[a]).toBe(channelCode(1, 2))
    expect(run([a, b], [a]).codes[b]).toBe(channelCode(0, 8))
    expect(run([a, b], [a], true).codes[a]).toBe(channelCode(2, 2))
    expect(run([a, b], [a], true).codes[b]).toBe(channelCode(0, 8))
  })

  it('opens an arm toward the pond', () => {
    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) {
        if (tileAt(x, y) !== 'soil' && tileAt(x, y) !== 'path') continue
        if (tileAt(x + 1, y) !== 'water') continue
        const i = tileIndex(x, y)
        expect(run([i], [i]).codes[i] & 0xff).toBeGreaterThan(channelCode(1, 0) - 1)
        expect((run([i], [i]).codes[i] - 1) % 16 & 2).toBe(2)
        return
      }
    }
    throw new Error('no tile beside the pond')
  })

  it('reports only what changed and clears a lifted channel', () => {
    const { x, y } = inland()
    const a = tileIndex(x, y)
    const codes = new Uint8Array(MAP_W * MAP_H)
    const changed = new Uint16Array(MAP_W * MAP_H)
    const used = new Set<number>()
    expect(encodeChannels(new Set([a]), new Set(), false, codes, changed, used)).toBe(1)
    expect(encodeChannels(new Set([a]), new Set(), false, codes, changed, used)).toBe(0)
    expect(encodeChannels(new Set(), new Set(), false, codes, changed, used)).toBe(1)
    expect(codes[a]).toBe(CHANNEL_NONE)
  })

  it('gives the codes and changed tiles of a full scan over 200 random edits (CL-AC-7)', () => {
    const codes = new Uint8Array(MAP_W * MAP_H)
    const changed = new Uint16Array(MAP_W * MAP_H)
    const used = new Set<number>()
    const laid = new Set<number>()
    let r = 1
    for (let edit = 0; edit < 200; edit++) {
      r = (r * 48271) % 2147483647
      const i = tileIndex(r % 8, 8 + ((r >> 8) % 8))
      if (!laid.delete(i)) laid.add(i)
      const prev = codes.slice()
      const n = encodeChannels(laid, new Set(), false, codes, changed, used)
      const fresh = run([...laid], []).codes
      expect(codes).toEqual(fresh)
      expect(Array.from(changed.subarray(0, n))).toEqual([...fresh.keys()].filter((t) => fresh[t] !== prev[t]))
    }
  })
})
