// What the DEV handle reads (specs/farm/ui.md rule 12). `App` and the frame loop write this record; it ships in
// every build, but only the DEV-only module exposes it, so production pages carry no handle.
import type { TileXY } from '../../engine/index.ts'
import type { FarmSession } from '../../protocol/session.ts'
import type { OverlayId, ScreenId } from '../nav.ts'
import type { FishingGame } from './fishing.ts'
import type { SoloSession } from './solo.ts'

/** The renderer surface the probe needs, typed structurally because this folder may not import the renderer. */
export interface ProbeRenderer {
  readonly backend: string
  debugCounts(): unknown
}

/** Same shape as the camera view of `ui/camera.ts`, declared here so this group imports no other group. */
export interface ProbeCamera {
  zoom: number
  offsetX: number
  offsetY: number
  widthPx: number
  heightPx: number
}

export interface Probe {
  screen: ScreenId | null
  overlay: OverlayId | null
  session: FarmSession | null
  renderer: ProbeRenderer | null
  camera: ProbeCamera | null
  target: TileXY | null
  /** The fishing game of the last frame. */ fishing?: FishingGame | null
}

export const probe: Probe = { screen: null, overlay: null, session: null, renderer: null, camera: null, target: null, fishing: null }

let hudCommits = 0

/** Called by the HUD once per React commit, for the `hudCommits` getter (FU-AC-36). */
export function countHudCommit(): void {
  hudCommits += 1
}

export function hudCommitCount(): number {
  return hudCommits
}

export function isSoloSession(session: FarmSession): session is SoloSession {
  return session.mode === 'solo' && typeof (session as Partial<SoloSession>).setTimeScale === 'function'
}
