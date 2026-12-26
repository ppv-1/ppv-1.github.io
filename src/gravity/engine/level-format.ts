// Levels made by players (specs/gravity/editor.md rules 2, 3): their parts, their text, and the map they become.
import { skyline } from './maps/kit.ts'
import type { MapDef } from './maps/kit.ts'
import { makeBox } from './world.ts'
import type { BoxSpec } from './world.ts'

/** The order is part of the format: the text holds the index. */
export const PART_KINDS = ['block', 'wall', 'tower', 'anchor', 'pad', 'checkpoint', 'finish'] as const
export type PartKind = (typeof PART_KINDS)[number]

/** All whole numbers. */
export interface Part {
  kind: PartKind
  /** Centre in quarter metres. For a plate, `y` is the surface it lies on. */
  x: number
  y: number
  z: number
  /** Size in half metres. Red blocks have one size, plates one height. */
  w: number
  h: number
  d: number
  /** Steps of 15 degrees, 0 to 23. */
  yaw: number
  /** Steps of 5 degrees, -9 to 9. Up is positive. */
  pitch: number
  /** Launch speed of a pad, m/s. */
  up: number
}

export interface Level {
  closed: boolean
  /** Feet, in quarter metres, and steps of 15 degrees. */
  start: { x: number; y: number; z: number; yaw: number }
  parts: readonly Part[]
}

export const MAX_PARTS = 400
export const MAX_CHECKPOINTS = 20
/** `firestore.rules` holds the same limit. */
export const MAX_TEXT = 30_000
const MAX_SIZE = 400
const REACH = 480
const PLACE = 4
const FALL = 25

export const isPlate = (kind: PartKind): boolean => kind === 'pad' || kind === 'checkpoint' || kind === 'finish'
export const canTilt = (kind: PartKind): boolean => kind === 'block' || kind === 'wall' || kind === 'tower'
export const radians = (yaw: number): number => (yaw * Math.PI) / 12

/** The box of a part. A plate sticks out just enough to be seen and not enough to trip over. */
export function partBox(part: Part): BoxSpec {
  const { kind } = part
  const at = { x: part.x / PLACE, y: part.y / PLACE, z: part.z / PLACE }
  if (kind === 'anchor') return { ...at, w: 1.1, h: 1.1, d: 1.1, yaw: Math.PI / 4, kind }
  const size = { w: part.w / 2, h: part.h / 2, d: part.d / 2, yaw: radians(part.yaw) }
  if (isPlate(kind)) {
    const plate = { ...at, ...size, y: at.y - 0.19, h: 0.5 }
    return kind === 'checkpoint' ? { ...plate, checkpoint: radians(part.yaw) } : kind === 'pad' ? { ...plate, kind, launch: part.up } : { ...plate, kind: 'finish' }
  }
  return { ...at, ...size, pitch: (part.pitch * Math.PI) / 36, kind: kind === 'wall' || kind === 'tower' ? kind : 'stone' }
}

const whole = (n: unknown, low: number, high: number): n is number => Number.isInteger(n) && (n as number) >= low && (n as number) <= high

/** Whether a part is inside every limit. The editor asks the same before it accepts a change. */
export function isPart(part: Part): boolean {
  const far = REACH * PLACE
  if (!whole(part.x, -far, far) || !whole(part.y, -far, far) || !whole(part.z, -far, far)) return false
  if (!whole(part.w, 1, MAX_SIZE) || !whole(part.h, 1, MAX_SIZE) || !whole(part.d, 1, MAX_SIZE)) return false
  if (!whole(part.yaw, 0, 23) || !whole(part.pitch, -9, 9) || !whole(part.up, 0, 40)) return false
  if (!canTilt(part.kind) && part.pitch !== 0) return false
  if (part.kind === 'pad' ? part.up < 10 : part.up !== 0) return false
  const b = makeBox(partBox(part), 0)
  return Math.max(Math.abs(b.x) + b.bx, Math.abs(b.y) + b.by, Math.abs(b.z) + b.bz) <= REACH
}

/** Why a level cannot be played yet, or null. */
export function levelProblem(level: Level): string | null {
  const count = (kind: PartKind): number => level.parts.filter((p) => p.kind === kind).length
  if (count('finish') === 0) return 'Add a finish.'
  if (count('checkpoint') > MAX_CHECKPOINTS) return `Use at most ${MAX_CHECKPOINTS} checkpoints.`
  if (level.parts.length > MAX_PARTS) return `Use at most ${MAX_PARTS} parts.`
  return null
}

export function encodeLevel(level: Level): string {
  const { start, closed, parts } = level
  return JSON.stringify({
    v: 1,
    closed: closed ? 1 : 0,
    start: [start.x, start.y, start.z, start.yaw],
    parts: parts.map((p) => [PART_KINDS.indexOf(p.kind), p.x, p.y, p.z, p.w, p.h, p.d, p.yaw, p.pitch, p.up]),
  })
}

/** Text from anywhere to a level, or null. `unfinished` also takes a draft that has no finish yet. */
export function parseLevel(text: string, unfinished = false): Level | null {
  if (text.length > MAX_TEXT) return null
  try {
    const raw = JSON.parse(text) as { v?: unknown; closed?: unknown; start?: unknown; parts?: unknown } | null
    if (raw?.v !== 1 || !whole(raw.closed, 0, 1) || !Array.isArray(raw.start) || !Array.isArray(raw.parts)) return null
    const far = REACH * PLACE
    const [x, y, z, yaw, ...more] = raw.start as unknown[]
    if (!whole(x, -far, far) || !whole(y, -far, far) || !whole(z, -far, far) || !whole(yaw, 0, 23) || more.length > 0) return null
    const parts: Part[] = []
    for (const row of raw.parts as unknown[]) {
      if (!Array.isArray(row) || row.length !== 10 || parts.length >= MAX_PARTS || !whole(row[0], 0, PART_KINDS.length - 1)) return null
      const [kind, px, py, pz, w, h, d, turn, pitch, up] = row as number[]
      const part = { kind: PART_KINDS[kind!]!, x: px!, y: py!, z: pz!, w: w!, h: h!, d: d!, yaw: turn!, pitch: pitch!, up: up! }
      if (!isPart(part)) return null
      parts.push(part)
    }
    const level = { closed: raw.closed === 1, start: { x, y, z, yaw }, parts }
    return !unfinished && levelProblem(level) !== null ? null : level
  } catch {
    return null
  }
}

/** A playable map. `id` names its leaderboard. */
export function levelMap(level: Level, id: string, name: string, hint: string): MapDef {
  const { start } = level
  const boxes = level.parts.map(partBox)
  const bounds = boxes.map((spec) => makeBox(spec, 0))
  const lowest = Math.min(start.y / PLACE, ...bounds.map((b) => b.y + b.by))
  const zs = [-start.z / PLACE, ...bounds.map((b) => -b.z)]
  const xs = [start.x / PLACE, ...bounds.map((b) => b.x)]
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  return {
    id,
    version: 1,
    name,
    hint,
    spawn: { x: start.x / PLACE, y: start.y / PLACE + 0.2, s: -start.z / PLACE, yaw: radians(start.yaw) },
    killY: lowest - FALL,
    anchorsOnly: level.closed,
    boxes: level.closed ? boxes : [...boxes, ...skyline(Math.min(...zs) - 40, Math.max(...zs) + 80, (left + right) / 2, (right - left) / 2)],
  }
}
