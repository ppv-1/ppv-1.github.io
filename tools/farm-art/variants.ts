// Turns drawings into concrete RGBA frames per season and player (specs/farm/art.md rule 4).
import { type ExpandedId, expandManifest, frameNames, type ManifestEntry } from './manifest.ts'
import { BASE_PALETTE, type Palette, type Role, hexToRgb, playerRoleMap, seasonPalette } from './palette.ts'
import { type Drawing, type RoleGrid, parseDrawing } from './sprite.ts'

/** One baked frame. */
export interface Frame {
  readonly name: string
  readonly id: string
  readonly w: number
  readonly h: number
  readonly entry: ManifestEntry
  readonly rgba: Uint8Array
}

/** Renders one role grid to RGBA with a role remap and a palette. */
export function renderGrid(grid: RoleGrid, palette: Palette, remap: (role: Role) => Role = (r) => r): Uint8Array {
  const out = new Uint8Array(grid.length * 4)
  grid.forEach((role, i) => {
    if (role === null) return
    const [r, g, b] = hexToRgb(palette[remap(role)])
    out.set([r, g, b, 255], i * 4)
  })
  return out
}

/**
 * Parses every drawing and renders every expanded id. Throws if a drawing is missing, extra or malformed.
 */
export function buildFrames(drawings: Readonly<Record<string, Drawing>>, manifest?: readonly ManifestEntry[]): Frame[] {
  const expanded: ExpandedId[] = expandManifest(manifest)
  const templates = new Set(expanded.map((x) => x.entry.template))
  for (const key of Object.keys(drawings)) if (!templates.has(key)) throw new Error(`${key}: drawing has no manifest entry`)
  const parsed = new Map<string, RoleGrid[]>()
  for (const t of templates) {
    const drawing = drawings[t]
    const entry = expanded.find((x) => x.entry.template === t)?.entry
    if (drawing === undefined || entry === undefined) throw new Error(`${t}: no drawing`)
    parsed.set(t, parseDrawing(t, drawing, entry.w, entry.h, entry.frames))
  }
  const frames: Frame[] = []
  for (const x of expanded) {
    const grids = parsed.get(x.entry.template) ?? []
    const palette = x.season === null ? BASE_PALETTE : seasonPalette(x.season)
    const remap = x.player === null ? undefined : playerRoleMap(x.player)
    const names = frameNames(x.id, x.entry.frames)
    grids.forEach((grid, i) => {
      frames.push({ name: names[i], id: x.id, w: x.entry.w, h: x.entry.h, entry: x.entry, rgba: renderGrid(grid, palette, remap) })
    })
  }
  return frames
}
