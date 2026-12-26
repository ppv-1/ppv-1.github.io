// The bake as pure functions plus file write and check (specs/farm/art.md rule 8).
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { DRAWINGS } from './art/index.ts'
import { PREVIEW_H, PREVIEW_SCENE, PREVIEW_SHADE, PREVIEW_W } from './art/preview.ts'
import { OVERGROWTH_H, OVERGROWTH_SCENES, OVERGROWTH_W } from './art/scenes.ts'
import { composeScene } from './scene.ts'
import { ATLAS_FILE, IDS_FILE, SHEET_FILE, type Atlas, buildAtlas, buildIdsSource, buildSheet } from './atlas.ts'
import { expandManifest } from './manifest.ts'
import { pack, type Packed } from './pack.ts'
import { encodePng } from './png.ts'
import { type Frame, buildFrames } from './variants.ts'

/** The landing page's still scene (art.md rule 9). */
export const PREVIEW_FILE = 'preview.png'

export interface BakeResult {
  readonly frames: Frame[]
  readonly packed: Packed
  readonly atlas: Atlas
  readonly sheetRgba: Uint8Array
  /** File name to bytes, in a fixed order. */
  readonly files: ReadonlyMap<string, Buffer>
}

export function bake(): BakeResult {
  const frames = buildFrames(DRAWINGS)
  const packed = pack(frames.map((f) => ({ name: f.name, w: f.w, h: f.h })))
  const atlas = buildAtlas(frames, packed)
  const sheetRgba = buildSheet(frames, packed)
  const preview = composeScene(frames, { w: PREVIEW_W, h: PREVIEW_H, ops: PREVIEW_SCENE }, PREVIEW_SHADE)
  const files = new Map<string, Buffer>([
    [SHEET_FILE, encodePng(packed.width, packed.height, sheetRgba)],
    [ATLAS_FILE, Buffer.from(`${JSON.stringify(atlas, null, 2)}\n`, 'utf8')],
    [IDS_FILE, Buffer.from(buildIdsSource(expandManifest()), 'utf8')],
    [PREVIEW_FILE, encodePng(preview.w, preview.h, preview.rgba)],
    ...Object.entries(OVERGROWTH_SCENES).map(([name, ops]): [string, Buffer] => {
      const scene = composeScene(frames, { w: OVERGROWTH_W, h: OVERGROWTH_H, ops }, {})
      return [`overgrowth-${name}.png`, encodePng(scene.w, scene.h, scene.rgba)]
    }),
  ])
  return { frames, packed, atlas, sheetRgba, files }
}

export function writeOutputs(dir: string, result: BakeResult): void {
  mkdirSync(dir, { recursive: true })
  for (const [name, bytes] of result.files) writeFileSync(join(dir, name), bytes)
}

/** Names of the files in `dir` that are missing or differ from the bake. */
export function diffOutputs(dir: string, result: BakeResult): string[] {
  const differ: string[] = []
  for (const [name, bytes] of result.files) {
    const path = join(dir, name)
    if (!existsSync(path)) {
      differ.push(name)
      continue
    }
    const onDisk = readFileSync(path)
    // Git may check text files out with CRLF (core.autocrlf); the bake always writes LF.
    const same = name.endsWith('.png')
      ? onDisk.equals(bytes)
      : onDisk.toString('utf8').replace(/\r\n/g, '\n') === bytes.toString('utf8')
    if (!same) differ.push(name)
  }
  return differ
}
