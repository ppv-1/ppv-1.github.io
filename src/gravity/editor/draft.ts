// The level being built (specs/gravity/editor.md rules 4, 5): brushes, placing, undo, and drafts kept in this browser.
import { canTilt, encodeLevel, isPart, isPlate, makeBox, parseLevel, partBox } from '../engine/index.ts'
import type { BoxSpec, Level, Part, PartKind } from '../engine/index.ts'
import { arch, bridge, gallows } from '../engine/maps/kit.ts'
import { readStored, writeStored } from '../storage.ts'

export interface Brush {
  label: string
  /** Around the origin, which goes to the point aimed at. Empty for the start. */
  parts: readonly Part[]
}

const one = (kind: PartKind, w: number, h: number, d: number, more: Partial<Part> = {}): Part => ({ kind, x: 0, y: 0, z: 0, w, h, d, yaw: 0, pitch: 0, up: 0, ...more })

/** A box from the parts of the built-in maps, on this format's grid. */
function toPart(spec: BoxSpec): Part {
  const kind: PartKind = spec.kind === undefined || spec.kind === 'stone' || spec.kind === 'finish' || spec.kind === 'pad' ? 'block' : spec.kind
  const size = (metres: number): number => Math.max(1, Math.round(metres * 2))
  const at = (metres: number): number => Math.round(metres * 4) + 0 // no -0, which the text would not keep
  if (kind === 'anchor') return one('anchor', 2, 2, 2, { x: at(spec.x), y: at(spec.y), z: at(spec.z) })
  return one(kind, size(spec.w), size(spec.h), size(spec.d), { x: at(spec.x), y: at(spec.y), z: at(spec.z) })
}

const room = (): Part[] => [
  one('block', 40, 2, 80, { y: -4 }),
  one('block', 40, 2, 80, { y: 52 }),
  one('wall', 2, 28, 80, { x: -42, y: 24 }),
  one('wall', 2, 28, 80, { x: 42, y: 24 }),
  one('block', 44, 28, 2, { y: 24, z: -82 }),
  one('block', 44, 28, 2, { y: 24, z: 82 }),
]

export const START_BRUSH: Brush = { label: 'Start', parts: [] }
/** The first nine have the number keys. */
export const BRUSHES: readonly Brush[] = [
  { label: 'Block', parts: [one('block', 16, 2, 16)] },
  { label: 'Ramp', parts: [one('block', 16, 2, 40, { pitch: -4 })] },
  { label: 'Wall', parts: [one('wall', 4, 24, 48)] },
  { label: 'Tower', parts: [one('tower', 24, 80, 24)] },
  { label: 'Red block', parts: [one('anchor', 2, 2, 2)] },
  { label: 'Jump pad', parts: [one('pad', 6, 1, 6, { up: 24 })] },
  { label: 'Checkpoint', parts: [one('checkpoint', 12, 1, 12)] },
  { label: 'Finish', parts: [one('finish', 14, 1, 20)] },
  START_BRUSH,
  { label: 'Arch', parts: arch(-6, 6, 0, 0, 6).map(toPart) },
  { label: 'Red block on a post', parts: gallows(0, 14, 0, 0, 5).map(toPart) },
  { label: 'Red block on a bridge', parts: bridge(24, 0).filter((b) => !b.ghost).map(toPart) },
  { label: 'Closed room', parts: room() },
]

/** The nearest place on the half-metre grid for a face-aligned size: an odd size has its middle between two lines. */
const snap = (metres: number, size: number): number => 2 * Math.round((metres * 4 - (size % 2)) / 2) + (size % 2)

export interface Aim {
  x: number
  y: number
  z: number
  /** The face hit, or all 0 in the open. */
  nx: number
  ny: number
  nz: number
}

/** The brush put where the camera points: against the face it hits, on the grid. */
export function placeParts(parts: readonly Part[], aim: Aim): Part[] {
  const single = parts.length === 1 ? parts[0]! : null
  if (single === null) {
    const [x, y, z] = [snap(aim.x, 0), snap(aim.y, 0), snap(aim.z, 0)]
    return parts.map((p) => ({ ...p, x: p.x + x, y: p.y + y, z: p.z + z }))
  }
  const quarter = single.yaw % 6 === 0
  const [w, d] = single.yaw % 12 === 6 ? [single.d, single.w] : [single.w, single.d]
  if (isPlate(single.kind)) return [{ ...single, x: snap(aim.x, quarter ? w : 0), y: Math.round(aim.y * 4), z: snap(aim.z, quarter ? d : 0) }]
  // Out from the face by the part's own reach in that direction.
  const b = makeBox(partBox({ ...single, x: 0, y: 0, z: 0 }), 0)
  const out = [0, 1, 2].reduce((sum, i) => sum + Math.abs(b.axes[i * 3]! * aim.nx + b.axes[i * 3 + 1]! * aim.ny + b.axes[i * 3 + 2]! * aim.nz) * b.half[i]!, 0)
  const flat = quarter && single.pitch === 0 && single.kind !== 'anchor'
  return [{
    ...single,
    x: snap(aim.x + aim.nx * out, flat ? w : 0),
    y: snap(aim.y + aim.ny * out, flat ? single.h : 0),
    z: snap(aim.z + aim.nz * out, flat ? d : 0),
  }]
}

/** Turns parts together about the origin by one 15 degree step. */
export function turnParts(parts: readonly Part[]): Part[] {
  if (parts.length === 1) return parts.map((p) => (p.kind === 'anchor' ? p : { ...p, yaw: (p.yaw + 1) % 24 }))
  // A group turns by quarters: finer steps would tear its pieces off the grid.
  return parts.map((p) => ({ ...p, x: p.z, z: 0 - p.x, yaw: p.kind === 'anchor' ? p.yaw : (p.yaw + 6) % 24 }))
}

/** Changes one part if the result is inside every limit; otherwise null. */
export function changePart(part: Part, change: Partial<Part>): Part | null {
  const next = { ...part, ...change }
  return isPart(next) ? next : null
}

export type Side = 'w' | 'h' | 'd'
export const canSize = (part: Part, side: Side): boolean => part.kind !== 'anchor' && (side !== 'h' || !isPlate(part.kind))

/** The next slope in the round 0, up, down. */
export const tilted = (part: Part): Part => (canTilt(part.kind) ? { ...part, pitch: part.pitch === 9 ? -9 : part.pitch + 1 } : part)

export interface History {
  now: Level
  past: readonly Level[]
  future: readonly Level[]
}

const MAX_UNDO = 200

export const startHistory = (now: Level): History => ({ now, past: [], future: [] })
export const change = (h: History, now: Level): History => ({ now, past: [...h.past, h.now].slice(-MAX_UNDO), future: [] })
export const undo = (h: History): History => (h.past.length === 0 ? h : { now: h.past.at(-1)!, past: h.past.slice(0, -1), future: [h.now, ...h.future] })
export const redo = (h: History): History => (h.future.length === 0 ? h : { now: h.future[0]!, past: [...h.past, h.now], future: h.future.slice(1) })

/** A run that shows a level can be finished. Only good for the exact text it was run on. */
export interface Proof {
  text: string
  ms: number
  recording: string
}

export interface Draft {
  id: string
  name: string
  hint: string
  text: string
  proof: Proof | null
}

export const MAX_DRAFTS = 10

/** A first floor with the start on it. */
const NEW_LEVEL: Level = { closed: false, start: { x: 0, y: 80, z: 24, yaw: 0 }, parts: [one('block', 40, 2, 40, { y: 78 })] }

export function loadDrafts(): Draft[] {
  try {
    const stored = JSON.parse(readStored('drafts') ?? '[]') as Draft[]
    return stored.filter((d) => typeof d.id === 'string' && typeof d.name === 'string' && typeof d.hint === 'string' && parseLevel(d.text, true) !== null)
  } catch {
    return []
  }
}

const store = (drafts: readonly Draft[]): boolean => writeStored('drafts', JSON.stringify(drafts))

/** Returns false when the browser did not take it, for example because its storage is full. */
export function saveDraft(draft: Draft): boolean {
  const drafts = loadDrafts()
  const at = drafts.findIndex((d) => d.id === draft.id)
  return store(at < 0 ? [...drafts, draft] : drafts.map((d, i) => (i === at ? draft : d)))
}

export const deleteDraft = (id: string): boolean => store(loadDrafts().filter((d) => d.id !== id))

/** Lower-case letters and digits, as leaderboard names need. */
export const randomId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => 'abcdefghijklmnopqrstuvwxyz234567'[n % 32]).join('')

export const newDraft = (): Draft => ({ id: randomId(), name: 'New level', hint: '', text: encodeLevel(NEW_LEVEL), proof: null })
