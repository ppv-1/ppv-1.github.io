import { describe, expect, it } from 'vitest'
import { DRAWINGS } from './art/index.ts'
import { expandManifest, MANIFEST } from './manifest.ts'
import { KEY_ROLES, ROLES, ROLE_KEYS, TRANSPARENT_KEY } from './palette.ts'
import { parseDrawing } from './sprite.ts'

describe('palette keys', () => {
  it('gives each of the 30 roles one distinct key, never the transparent key', () => {
    expect(ROLES.length).toBe(30)
    expect(KEY_ROLES.size).toBe(30)
    for (const role of ROLES) expect(ROLE_KEYS[role]).not.toBe(TRANSPARENT_KEY)
  })
})

describe('parseDrawing', () => {
  it('A-AC-5 rejects an unknown key, a wrong width and a wrong row or frame count, naming the id', () => {
    expect(() => parseDrawing('x.key', [['k#']], 2, 1, 1)).toThrow(/x\.key.*unknown key '#'/)
    expect(() => parseDrawing('x.width', [['kkk']], 2, 1, 1)).toThrow(/x\.width.*width/)
    expect(() => parseDrawing('x.rows', [['kk', 'kk']], 2, 1, 1)).toThrow(/x\.rows.*rows/)
    expect(() => parseDrawing('x.frames', [['kk'], ['kk']], 2, 1, 1)).toThrow(/x\.frames.*frame/)
  })

  it('maps keys to roles and dots to null', () => {
    expect(parseDrawing('x', [['k.', 'Gq']], 2, 2, 1)).toEqual([['ink', null, 'leaf-dark', 'water-mid']])
  })

  it('A-AC-6 every drawing parses at its declared size and frame count', () => {
    const templates = new Set(MANIFEST.map((m) => m.template))
    expect(new Set(Object.keys(DRAWINGS))).toEqual(templates)
    for (const m of MANIFEST) {
      const drawing = DRAWINGS[m.template]
      expect(drawing, m.template).toBeDefined()
      expect(() => parseDrawing(m.template, drawing, m.w, m.h, m.frames)).not.toThrow()
    }
  })

  it('the bin is a 16 x 32 crate, bottom-anchored, so its open lid shows above a player in front (art.md rule 5)', () => {
    const bin = MANIFEST.find((m) => m.template === 'bin')
    expect(bin).toMatchObject({ w: 16, h: 32, frames: 1, anchor: 'b' })
    const rows = DRAWINGS.bin[0]
    expect(rows.slice(0, 16).some((r) => r.replace(/\./g, '') !== '')).toBe(true)
  })

  it('expands the manifest to 529 ids', () => {
    expect(expandManifest().length).toBe(529)
  })
})
