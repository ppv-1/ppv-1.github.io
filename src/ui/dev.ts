// Dev hooks (ui.md rule 13). Loaded only through a dynamic import guarded by `import.meta.env.DEV` in
// main.tsx, so a production bundle never contains this module. `?seed=` is read in the session hook.
import { getGhost, piecesPerSecond } from '../engine/index.ts'
import type { GameState, Piece } from '../engine/index.ts'
import type { Probe } from './session/probe.ts'
import { probe } from './session/probe.ts'

/** The read-only handle a playtest script reads through `window`. Every getter returns a copy. */
export interface DevHandle {
  readonly screen: string
  readonly phase: string
  readonly state: GameState | null
  readonly opponent: GameState | null
  readonly ghost: Piece | null
  readonly pps: number
  readonly roomCode: string | null
  readonly backend: string | null
  readonly renderCounts: { displayObjects: number; textures: number } | null
}

function copy<T>(value: T): T {
  return structuredClone(value)
}

export function createDevHandle(source: Probe): DevHandle {
  const handle = {} as Record<string, PropertyDescriptor>
  const getters: Record<keyof DevHandle, () => unknown> = {
    screen: () => source.screen,
    phase: () => source.session?.phase() ?? 'none',
    state: () => {
      const state = source.session?.state() ?? null
      return state === null ? null : copy(state)
    },
    opponent: () => {
      const state = source.session?.opponent() ?? null
      return state === null ? null : copy(state)
    },
    ghost: () => {
      const state = source.session?.state() ?? null
      return state === null ? null : getGhost(state as GameState)
    },
    pps: () => {
      const state = source.session?.state() ?? null
      return state === null ? 0 : piecesPerSecond(state as GameState)
    },
    roomCode: () => source.session?.roomCode() ?? null,
    backend: () => source.playfield?.backend ?? null,
    renderCounts: () => source.playfield?.debugCounts() ?? null,
  }
  for (const [name, get] of Object.entries(getters)) handle[name] = { get, enumerable: true }
  return Object.freeze(Object.defineProperties({}, handle)) as DevHandle
}

/** Non-writable and non-configurable, so assigning to it later changes nothing. */
export function installDevHandle(target: object, source: Probe): void {
  Object.defineProperty(target, '__tet', { value: createDevHandle(source), writable: false, configurable: false, enumerable: false })
}

if (typeof window !== 'undefined') installDevHandle(window, probe)
