// A recorded run (specs/gravity/game.md rule 18): where the runner was, 20 times a second, and its replay.
import { createPlayer, TICK_RATE } from './engine/index.ts'
import type { Mode, Player, World } from './engine/index.ts'

const SAMPLE_TICKS = 6
/** Positions are whole 64ths of a metre, which covers the course in 16 bits. */
const SCALE = 64
/** x, y, z, mode. */
const FIELDS = 4
/** Five minutes. A longer run is saved without a recording; `firestore.rules` holds the matching text size. */
const MAX_SAMPLES = (5 * 60 * TICK_RATE) / SAMPLE_TICKS
/** Further than anyone moves in one sample: a respawn, which is a cut and not a flight. */
const CUT = 4
const MODES: readonly Mode[] = ['grounded', 'sliding', 'airborne', 'wallrunning', 'grappling', 'diving']

export interface Recorder {
  clear(): void
  /** Call after every step. */
  add(p: Player): void
  /** The recording as text, or null when the run was too long. */
  encode(): string | null
}

export function createRecorder(): Recorder {
  const data = new Int16Array(MAX_SAMPLES * FIELDS)
  let count = 0
  return {
    clear() {
      count = 0
    },
    add(p) {
      if (p.startTick < 0 || (p.tick - p.startTick) % SAMPLE_TICKS !== 0) return
      // One past the end marks a run that is too long.
      if (count < MAX_SAMPLES) data.set([p.x * SCALE, p.y * SCALE, p.z * SCALE, MODES.indexOf(p.mode)], count * FIELDS)
      count = Math.min(count + 1, MAX_SAMPLES + 1)
    },
    encode() {
      if (count < 2 || count > MAX_SAMPLES) return null
      let bytes = ''
      for (const byte of new Uint8Array(data.buffer, 0, count * FIELDS * 2)) bytes += String.fromCharCode(byte)
      return btoa(bytes)
    },
  }
}

/** The samples of a stored recording, or null when the text is not one. */
export function decodeGhost(text: string): Int16Array | null {
  try {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
    if (bytes.length % (FIELDS * 2) !== 0) return null
    const data = new Int16Array(bytes.buffer)
    const count = data.length / FIELDS
    if (count < 2 || count > MAX_SAMPLES) return null
    for (let i = 3; i < data.length; i += FIELDS) if (MODES[data[i]!] === undefined) return null
    return data
  } catch {
    return null
  }
}

export interface Ghost {
  /** Reused every frame; only what the figure draws is filled in. */
  player: Player
  /** Moves the ghost to a time since the start of the run, in ticks, fractions allowed. */
  seek(ticks: number): void
}

export function createGhost(world: World, data: Int16Array): Ghost {
  const player = createPlayer(world)
  const last = data.length / FIELDS - 1
  const at = (sample: number, field: number): number => data[sample * FIELDS + field]! / SCALE
  return {
    player,
    seek(ticks) {
      const time = Math.max(0, Math.min(last, ticks / SAMPLE_TICKS))
      const i = Math.min(Math.floor(time), last - 1)
      const dx = at(i + 1, 0) - at(i, 0)
      const dy = at(i + 1, 1) - at(i, 1)
      const dz = at(i + 1, 2) - at(i, 2)
      const cut = Math.hypot(dx, dy, dz) > CUT
      const t = cut ? Math.floor(time - i) : time - i
      player.x = at(i, 0) + dx * t
      player.y = at(i, 1) + dy * t
      player.z = at(i, 2) + dz * t
      // Standing before the start and after the finish.
      const moving = !cut && ticks > 0 && time < last
      const rate = moving ? TICK_RATE / SAMPLE_TICKS : 0
      player.vx = dx * rate
      player.vy = dy * rate
      player.vz = dz * rate
      player.mode = MODES[data[(i + (t === 1 ? 1 : 0)) * FIELDS + 3]!]!
    },
  }
}
