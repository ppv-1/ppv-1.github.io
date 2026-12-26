// The 3D side of the editor (specs/gravity/editor.md rule 4): a free camera, aiming, the brush preview and the selection.
import { captureMouse, LOOK_SPEED, MAX_PITCH } from '../capture.ts'
import { makeBox, makeWorld, partBox, pick } from '../engine/index.ts'
import type { Box, BoxSpec, Level, Part } from '../engine/index.ts'
import type { Batch } from '../render/batch.ts'
import { createView } from '../render/index.ts'
import type { Camera } from '../render/index.ts'
import { LOOK } from '../render/shaders.ts'
import { placeParts, START_BRUSH } from './draft.ts'
import type { Aim, Brush } from './draft.ts'

const SPEED = 14
const FAST = 48
const REACH = 300
const MAX_FRAME = 0.1
const MOVES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ShiftLeft', 'ShiftRight']

export interface EditorEvents {
  /** The brush was put down. For the start only `aim` counts. */
  onPlace(parts: Part[], aim: Aim): void
  /** Index of the part clicked, the number of parts for the start, or null for nothing. */
  onSelect(index: number | null): void
  /** Any other key while the mouse is captured. */
  onKey(code: string, ctrl: boolean): void
  onCapture(captured: boolean): void
}

export interface EditorSession {
  setLevel(level: Level): void
  setBrush(brush: Brush | null): void
  setSelected(index: number | null): void
  capture(): void
  destroy(): void
}

/** The start as something to see and click: a red block of the runner's size. */
const startBox = ({ start }: Level): BoxSpec => ({ x: start.x / 4, y: start.y / 4 + 0.9, z: start.z / 4, w: 0.8, h: 1.8, d: 0.8, yaw: (start.yaw * Math.PI) / 12, kind: 'anchor' })

export function createEditorSession(canvas: HTMLCanvasElement, first: Level, events: EditorEvents): EditorSession {
  let level = first
  const build = () => makeWorld([...level.parts.map(partBox), startBox(level)], { x: 0, y: 0, z: 0, yaw: 0 }, -1000)
  let world = build()
  const view = createView(canvas, world)
  const camera: Camera = { x: level.start.x / 4 + 9, y: level.start.y / 4 + 9, z: level.start.z / 4 + 16, yaw: 0.45, pitch: -0.4, roll: 0, fov: 1.12, distance: 0 }
  const down = new Set<string>()
  let brush: Brush | null = null
  let selected: number | null = null
  /** How far away a part floats when the camera points at nothing. */
  let far = 20
  let last = performance.now()
  let frame = 0

  const captured = (): boolean => document.pointerLockElement === canvas
  const forward = (): [number, number, number] => {
    const cp = Math.cos(camera.pitch)
    return [-Math.sin(camera.yaw) * cp, Math.sin(camera.pitch), -Math.cos(camera.yaw) * cp]
  }

  function aim(): Aim & { box: Box | null } {
    const [dx, dy, dz] = forward()
    const hit = pick(world, camera.x, camera.y, camera.z, dx, dy, dz, REACH)
    return hit ?? { x: camera.x + dx * far, y: camera.y + dy * far, z: camera.z + dz * far, nx: 0, ny: 0, nz: 0, box: null }
  }

  function outline(batch: Batch, b: Box): void {
    const thick = Math.max(0.08, Math.hypot(b.x - camera.x, b.y - camera.y, b.z - camera.z) * 0.004)
    const corner = (i: number, j: number, k: number): [number, number, number] => {
      const at = (axis: number): number => i * (b.half[0] + 0.05) * b.axes[axis]! + j * (b.half[1] + 0.05) * b.axes[axis + 3]! + k * (b.half[2] + 0.05) * b.axes[axis + 6]!
      return [b.x + at(0), b.y + at(1), b.z + at(2)]
    }
    for (const p of [-1, 1]) {
      for (const q of [-1, 1]) {
        batch.beam(...corner(-1, p, q), ...corner(1, p, q), thick, LOOK.accent, 0)
        batch.beam(...corner(p, -1, q), ...corner(p, 1, q), thick, LOOK.accent, 0)
        batch.beam(...corner(p, q, -1), ...corner(p, q, 1), thick, LOOK.accent, 0)
      }
    }
  }

  function drawExtra(batch: Batch): void {
    // Which way the player looks at the start.
    const { start } = level
    const yaw = (start.yaw * Math.PI) / 12
    const [x, y, z] = [start.x / 4, start.y / 4 + 1.2, start.z / 4]
    batch.beam(x, y, z, x - Math.sin(yaw) * 2.5, y, z - Math.cos(yaw) * 2.5, 0.2, LOOK.accent, 0)
    const chosen = selected === null ? undefined : world.boxes[selected]
    if (chosen) outline(batch, chosen)
    if (!brush || !captured()) return
    const at = aim()
    const shown = brush === START_BRUSH ? [startBox({ ...level, start: { x: at.x * 4, y: at.y * 4, z: at.z * 4, yaw: start.yaw } })] : placeParts(brush.parts, at).map(partBox)
    for (const spec of shown) {
      const b = makeBox(spec, 0)
      const [hx, hy, hz] = b.half
      const a = b.axes
      batch.box(b.x, b.y, b.z, a[0] * hx, a[1] * hx, a[2] * hx, a[3] * hy, a[4] * hy, a[5] * hy, a[6] * hz, a[7] * hz, a[8] * hz, LOOK.ghost, 0)
      if (shown.length === 1) outline(batch, b)
    }
  }

  function onFrame(now: number): void {
    frame = requestAnimationFrame(onFrame)
    const dt = Math.min(MAX_FRAME, Math.max(0, (now - last) / 1000))
    last = now
    const held = (...codes: string[]): number => (codes.some((c) => down.has(c)) ? 1 : 0)
    const step = (held('ShiftLeft', 'ShiftRight') ? FAST : SPEED) * dt
    const ahead = (held('KeyW') - held('KeyS')) * step
    const side = (held('KeyD') - held('KeyA')) * step
    camera.x += -Math.sin(camera.yaw) * ahead + Math.cos(camera.yaw) * side
    camera.z += -Math.cos(camera.yaw) * ahead - Math.sin(camera.yaw) * side
    camera.y += (held('Space') - held('KeyC')) * step
    view.draw(null, 0, 0, 0, camera, dt, false, null, drawExtra)
  }

  const abort = new AbortController()
  const { signal } = abort
  window.addEventListener('keydown', (e) => {
    if (!captured()) return
    e.preventDefault()
    if (MOVES.includes(e.code) && !e.ctrlKey && !e.metaKey) down.add(e.code)
    else events.onKey(e.code, e.ctrlKey || e.metaKey)
  }, { signal })
  window.addEventListener('keyup', (e) => down.delete(e.code), { signal })
  window.addEventListener('blur', () => down.clear(), { signal })
  canvas.addEventListener('mousedown', (e) => {
    if (!captured()) {
      void captureMouse(canvas)
      return
    }
    if (e.button !== 0) return
    const at = aim()
    if (brush) events.onPlace(placeParts(brush.parts, at), at)
    else events.onSelect(at.box?.id ?? null)
  }, { signal })
  window.addEventListener('mousemove', (e) => {
    if (!captured()) return
    camera.yaw -= e.movementX * LOOK_SPEED
    camera.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, camera.pitch - e.movementY * LOOK_SPEED))
  }, { signal })
  window.addEventListener('wheel', (e) => {
    if (!captured()) return
    e.preventDefault()
    far = Math.max(4, Math.min(120, far * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
  }, { signal, passive: false })
  window.addEventListener('contextmenu', (e) => {
    if (captured()) e.preventDefault()
  }, { signal })
  document.addEventListener('pointerlockchange', () => {
    if (!captured()) down.clear()
    events.onCapture(captured())
  }, { signal })
  frame = requestAnimationFrame(onFrame)

  return {
    setLevel(next) {
      if (next === level) return
      level = next
      world = build()
      view.setWorld(world)
    },
    setBrush(next) {
      brush = next
    },
    setSelected(index) {
      selected = index
    },
    capture() {
      void captureMouse(canvas)
    },
    destroy() {
      cancelAnimationFrame(frame)
      abort.abort()
      if (captured()) document.exitPointerLock()
      view.destroy()
    },
  }
}
