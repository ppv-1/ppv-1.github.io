// DEV handle for playtests (specs/farm/ui.md rule 12). Loaded only through a dynamic import guarded by
// `import.meta.env.DEV` in main.tsx, so a production bundle never contains this module or its name.
import { clockOf } from '../engine/index.ts'
import type { Clock, FarmState, Player, Season, TileXY } from '../engine/index.ts'
import type { SessionStatus } from '../protocol/session.ts'
import type { OverlayId, ScreenId } from './nav.ts'
import type { Probe, ProbeCamera } from './session/probe.ts'
import { hudCommitCount, isSoloSession, probe } from './session/probe.ts'
import { MAX_TIME_SCALE, MIN_TIME_SCALE } from './session/solo.ts'

export const DEV_HANDLE_KEY = '__farm'

export interface DevClock extends Clock {
  year: number
  season: Season
  day: number
  time: number
}

/** The read-only handle a playtest reads through `window`. Every getter returns a copy. */
export interface DevHandle {
  readonly screen: ScreenId | null
  readonly overlay: OverlayId | null
  readonly mode: 'solo' | 'coop' | null
  readonly status: SessionStatus | null
  readonly state: FarmState | null
  readonly player: Player | null
  readonly clock: DevClock | null
  readonly camera: ProbeCamera | null
  readonly target: TileXY | null
  readonly timeScale: number
  readonly backend: string | null
  readonly renderCounts: unknown
  readonly hudCommits: number
  /** RangeError unless an integer 1..1000; true when a solo session took it. */
  setTimeScale(n: number): boolean
}

function copy<T>(value: T): T {
  return structuredClone(value)
}

export function createDevHandle(source: Probe, commits: () => number = hudCommitCount): DevHandle {
  const getters: Record<Exclude<keyof DevHandle, 'setTimeScale'>, () => unknown> = {
    screen: () => source.screen,
    overlay: () => source.overlay,
    mode: () => source.session?.mode ?? null,
    status: () => (source.session === null ? null : copy(source.session.status())),
    state: () => (source.session === null ? null : copy(source.session.state())),
    player: () => {
      const session = source.session
      if (session === null) return null
      const player = session.state().players[session.playerId]
      return player === undefined ? null : copy(player)
    },
    clock: () => {
      if (source.session === null) return null
      const state = source.session.state()
      return { ...clockOf(state), year: state.year, season: state.season, day: state.day, time: state.time }
    },
    camera: () => (source.camera === null ? null : copy(source.camera)),
    target: () => (source.target === null ? null : copy(source.target)),
    timeScale: () => (source.session !== null && isSoloSession(source.session) ? source.session.timeScale() : 1),
    backend: () => source.renderer?.backend ?? null,
    renderCounts: () => (source.renderer === null ? null : copy(source.renderer.debugCounts())),
    hudCommits: () => commits(),
  }
  const descriptors: PropertyDescriptorMap = {}
  for (const [name, get] of Object.entries(getters)) descriptors[name] = { get, enumerable: true }
  descriptors['setTimeScale'] = {
    enumerable: true,
    value: (n: number): boolean => {
      if (!Number.isInteger(n) || n < MIN_TIME_SCALE || n > MAX_TIME_SCALE) {
        throw new RangeError(`time scale must be an integer ${MIN_TIME_SCALE}..${MAX_TIME_SCALE}`)
      }
      const session = source.session
      if (session === null || !isSoloSession(session)) return false
      session.setTimeScale(n)
      return true
    },
  }
  return Object.freeze(Object.defineProperties({}, descriptors)) as DevHandle
}

/** Non-writable and non-configurable, so assigning to it later changes nothing. */
export function installDevHandle(target: object, source: Probe = probe, commits: () => number = hudCommitCount): DevHandle {
  const handle = createDevHandle(source, commits)
  Object.defineProperty(target, DEV_HANDLE_KEY, { value: handle, writable: false, configurable: false, enumerable: false })
  return handle
}

if (typeof window !== 'undefined') installDevHandle(window)
