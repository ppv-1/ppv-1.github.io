import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { ATLAS_FILE } from './atlas.ts'
import { expandManifest, frameNames } from './manifest.ts'
import { bake, diffOutputs, writeOutputs } from './pipeline.ts'
import { MAX_SHEET } from './pack.ts'

const result = bake()
const BAKE_CLI = fileURLToPath(new URL('./bake.ts', import.meta.url))
// Each run starts a new Node process; on a busy machine several of them outlast the default 5 s.
const CLI_TEST_TIMEOUT_MS = 30_000

describe('atlas', () => {
  it('A-AC-7 holds every manifest id at its declared size and frame count', () => {
    const ids = expandManifest()
    expect(ids.length).toBe(529)
    let frames = 0
    for (const { id, entry } of ids) {
      const names = frameNames(id, entry.frames)
      frames += names.length
      for (const name of names) {
        const f = result.atlas.frames[name]
        expect(f, name).toBeDefined()
        expect([f.frame.w, f.frame.h]).toEqual([entry.w, entry.h])
        expect(f.sourceSize).toEqual({ w: entry.w, h: entry.h })
      }
      if (entry.frames > 1) expect(result.atlas.animations[id]).toEqual(names)
      else expect(result.atlas.animations[id]).toBeUndefined()
    }
    expect(frames).toBe(743)
    expect(Object.keys(result.atlas.frames).length).toBe(743)
    expect(result.atlas.meta.image).toBe('sheet.png')
    expect(result.atlas.meta.size).toEqual({ w: result.packed.width, h: result.packed.height })
  })

  it('A-AC-8 keeps every frame inside the sheet with no two overlapping', () => {
    const { w: W, h: H } = result.atlas.meta.size
    expect(W).toBeLessThanOrEqual(MAX_SHEET)
    expect(H).toBeLessThanOrEqual(MAX_SHEET)
    const rects = Object.values(result.atlas.frames).map((f) => f.frame)
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0)
      expect(r.y).toBeGreaterThanOrEqual(0)
      expect(r.x + r.w).toBeLessThanOrEqual(W)
      expect(r.y + r.h).toBeLessThanOrEqual(H)
    }
    // One assertion for all pairs: an `expect` for each of the 275,000 took seconds and timed out in a full run.
    const overlaps: unknown[] = []
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]
        const b = rects[j]
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps.push([a, b])
      }
    }
    expect(overlaps).toEqual([])
  })
})

describe('bake', () => {
  it('A-AC-11 two bakes give byte-identical files', () => {
    const again = bake()
    expect([...again.files.keys()]).toEqual(['sheet.png', 'atlas.json', 'ids.ts', 'preview.png', 'overgrowth-off.png', 'overgrowth-light.png', 'overgrowth-wild.png'])
    for (const [name, bytes] of result.files) expect(again.files.get(name)?.equals(bytes), name).toBe(true)
  })

  const dir = mkdtempSync(join(tmpdir(), 'farm-art-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const run = (...args: string[]): number | null => spawnSync(process.execPath, [BAKE_CLI, ...args, '--out', dir], { encoding: 'utf8' }).status

  it('A-AC-12 --check passes after a bake and fails after one byte changes', () => {
    expect(run('--check')).toBe(1)
    expect(run()).toBe(0)
    expect(run('--check')).toBe(0)
    const atlasPath = join(dir, ATLAS_FILE)
    const bytes = readFileSync(atlasPath)
    bytes[bytes.length - 2] = bytes[bytes.length - 2] === 0x20 ? 0x21 : 0x20
    writeFileSync(atlasPath, bytes)
    expect(run('--check')).toBe(1)
  }, CLI_TEST_TIMEOUT_MS)

  it('--check ignores CRLF in text outputs but still sees real changes', () => {
    const crlfDir = mkdtempSync(join(tmpdir(), 'farm-art-crlf-'))
    try {
      writeOutputs(crlfDir, result)
      for (const name of ['atlas.json', 'ids.ts']) {
        const path = join(crlfDir, name)
        writeFileSync(path, readFileSync(path, 'utf8').replace(/\n/g, '\r\n'))
      }
      expect(diffOutputs(crlfDir, result)).toEqual([])
      const idsPath = join(crlfDir, 'ids.ts')
      writeFileSync(idsPath, `${readFileSync(idsPath, 'utf8')}// stale\r\n`)
      expect(diffOutputs(crlfDir, result)).toEqual(['ids.ts'])
    } finally {
      rmSync(crlfDir, { recursive: true, force: true })
    }
  })

  it('ids.ts lists every id and the palette', () => {
    const ids = result.files.get('ids.ts')?.toString('utf8') ?? ''
    for (const { id } of expandManifest()) expect(ids).toContain(`'${id}',`)
    expect(ids).toContain("'leaf-dark': '#2f5233'")
    expect(ids).toContain("'crop.brindlehusk.3',")
  })
})
