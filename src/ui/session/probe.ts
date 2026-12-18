// A passive registry of what is running right now. The hooks fill it in; the dev handle (dev.ts, dev builds
// only) reads it. It holds references and does nothing else, so it is safe in a production bundle.
import type { GameState } from '../../engine/index.ts'
import type { Playfield } from '../../render/index.ts'
import type { ScreenId } from '../nav.ts'

/** What the dev handle may read from a running session. */
export interface ProbeSession {
  /** Session phase name. */
  phase(): string
  /** Local game state, or null. */
  state(): Readonly<GameState> | null
  /** Remote game state, or null (Sprint has none). */
  opponent(): Readonly<GameState> | null
  /** Room code, or null. */
  roomCode(): string | null
}

export interface Probe {
  screen: ScreenId
  session: ProbeSession | null
  playfield: Playfield | null
}

export const probe: Probe = { screen: 'menu', session: null, playfield: null }
