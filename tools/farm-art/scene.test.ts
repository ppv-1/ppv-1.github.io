import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import { PREVIEW_H, PREVIEW_SCENE, PREVIEW_W } from './art/preview.ts'
import { bake, PREVIEW_FILE } from './pipeline.ts'
import { BASE_PALETTE, hexToRgb } from './palette.ts'
import { PNG_SIGNATURE } from './png.ts'
import { composeScene, type Scene } from './scene.ts'
import type { Frame } from './variants.ts'

const result = bake()
const BAKE_CLI = fileURLToPath(new URL('./bake.ts', import.meta.url))
// Each run starts a new Node process; on a busy machine several of them outlast the default 5 s.
const CLI_TEST_TIMEOUT_MS = 30_000

/** Decodes the encoder's own PNG shape: one IDAT, filter 0 on every scanline. */
function decode(png: Buffer): { w: number; h: number; rgba: Buffer } {
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true)
  let at = 8
  let w = 0
  let h = 0
  const idat: Buffer[] = []
  while (at < png.length) {
    const len = png.readUInt32BE(at)
    const type = png.toString('ascii', at + 4, at + 8)
    const data = png.subarray(at + 8, at + 8 + len)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
    }
    if (type === 'IDAT') idat.push(data)
    at += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const rgba = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) {
    expect(raw[y * (w * 4 + 1)]).toBe(0)
    raw.copy(rgba, y * w * 4, y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1))
  }
  return { w, h, rgba }
}

function solid(name: string, w: number, h: number, rgb: readonly [number, number, number], alpha = 255): Frame {
  const rgba = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) rgba.set([...rgb, alpha], i * 4)
  return { name, id: name, w, h, entry: { template: name, w, h, frames: 1, anchor: 'b' }, rgba }
}

describe('preview scene', () => {
  const png = result.files.get(PREVIEW_FILE)

  it('A-AC-15 is 160 x 96, fully opaque and uses only palette colours', () => {
    expect(png).toBeDefined()
    const { w, h, rgba } = decode(png ?? Buffer.alloc(0))
    expect([w, h]).toEqual([160, 96])
    expect([PREVIEW_W, PREVIEW_H]).toEqual([160, 96])
    const palette = new Set(Object.values(BASE_PALETTE).map((hex) => hexToRgb(hex).join(',')))
    const used = new Set<string>()
    for (let i = 0; i < w * h; i++) {
      expect(rgba[i * 4 + 3], `pixel ${i}`).toBe(255)
      used.add(`${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`)
    }
    for (const c of used) expect(palette.has(c), c).toBe(true)
  })

  it('A-AC-15 is byte-identical across two bakes', () => {
    expect(bake().files.get(PREVIEW_FILE)?.equals(png ?? Buffer.alloc(0))).toBe(true)
  })

  it('holds the brief: spring sprites only, a tilled patch with dry and wet soil, ripe crops of 2 or 3 kinds, one player', () => {
    const names = PREVIEW_SCENE.map((op) => op.sprite)
    for (const n of names) expect(n, n).not.toMatch(/summer|autumn|winter/)
    expect(names).toContain('tree.spring')
    expect(names.some((n) => n.startsWith('water.spring'))).toBe(true)
    expect(names.some((n) => n.startsWith('shore.spring.'))).toBe(true)
    expect(names).toContain('path')
    expect(names).toContain('fence.post')
    const dry = names.filter((n) => n === 'soil.tilled.dry').length
    const wet = names.filter((n) => n === 'soil.tilled.wet').length
    expect(dry).toBeGreaterThan(0)
    expect(wet).toBeGreaterThan(0)
    expect(dry + wet).toBeGreaterThanOrEqual(10)
    const ripe = new Set(names.filter((n) => /^crop\.\w+\.3$/.test(n)).map((n) => n.split('.')[1]))
    expect(ripe.size).toBeGreaterThanOrEqual(2)
    expect(ripe.size).toBeLessThanOrEqual(3)
    expect(new Set(names.filter((n) => /^crop\.\w+\.[0-2]$/.test(n)).map((n) => n.split('.')[2])).size).toBeGreaterThanOrEqual(2)
    expect(names.filter((n) => n.startsWith('player.')).length).toBe(1)
  })

  const dir = mkdtempSync(join(tmpdir(), 'farm-preview-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const run = (...args: string[]): number | null => spawnSync(process.execPath, [BAKE_CLI, ...args, '--out', dir], { encoding: 'utf8' }).status

  it('A-AC-15 is written by the bake and covered by --check', () => {
    expect(run()).toBe(0)
    expect(readFileSync(join(dir, PREVIEW_FILE)).equals(png ?? Buffer.alloc(0))).toBe(true)
    expect(run('--check')).toBe(0)
    const bytes = readFileSync(join(dir, PREVIEW_FILE))
    bytes[bytes.length - 20] ^= 1
    writeFileSync(join(dir, PREVIEW_FILE), bytes)
    expect(run('--check')).toBe(1)
  }, CLI_TEST_TIMEOUT_MS)
})

describe('composeScene', () => {
  const red = hexToRgb(BASE_PALETTE.berry)
  const green = hexToRgb(BASE_PALETTE['leaf-mid'])
  const frames = [solid('a', 2, 2, red), solid('b', 1, 1, green), solid('hole', 1, 1, red, 0), solid('sh', 1, 1, [0, 0, 0])]

  it('draws in order, later sprites over earlier ones, clipped to the canvas', () => {
    const scene: Scene = { w: 2, h: 2, ops: [{ sprite: 'a', x: 0, y: 0 }, { sprite: 'b', x: 1, y: 1 }, { sprite: 'b', x: 5, y: 5 }] }
    const { rgba } = composeScene(frames, scene, {})
    expect([...rgba.subarray(0, 4)]).toEqual([...red, 255])
    expect([...rgba.subarray(12, 16)]).toEqual([...green, 255])
  })

  it('shade ops remap the colours under the sprite mask through the role map', () => {
    const scene: Scene = { w: 2, h: 2, ops: [{ sprite: 'a', x: 0, y: 0 }, { sprite: 'b', x: 1, y: 1 }, { sprite: 'sh', x: 1, y: 1, shade: true }] }
    const { rgba } = composeScene(frames, scene, { 'leaf-mid': 'leaf-dark' })
    expect([...rgba.subarray(12, 16)]).toEqual([...hexToRgb(BASE_PALETTE['leaf-dark']), 255])
    expect([...rgba.subarray(0, 4)]).toEqual([...red, 255])
  })

  it('rejects an unknown sprite and a pixel left transparent', () => {
    expect(() => composeScene(frames, { w: 1, h: 1, ops: [{ sprite: 'nope', x: 0, y: 0 }] }, {})).toThrow(/nope/)
    expect(() => composeScene(frames, { w: 1, h: 1, ops: [{ sprite: 'hole', x: 0, y: 0 }] }, {})).toThrow(/transparent/)
  })
})
