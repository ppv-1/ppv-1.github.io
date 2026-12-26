// App constants and the server URL (ui.md rule 14.4, sprint.md rules 2 and 10).

export const DEFAULT_WS_URL = 'ws://localhost:8787'

/** `env.VITE_WS_URL` when it is a non-empty string, else the local default. */
export function wsUrl(env: { VITE_WS_URL?: unknown }): string {
  const value = env.VITE_WS_URL
  return typeof value === 'string' && value !== '' ? value : DEFAULT_WS_URL
}

/** Sprint countdown from the menu, and after the restart action (ms). */
export const SPRINT_COUNTDOWN_MS = 3000
export const SPRINT_RESTART_COUNTDOWN_MS = 1000
/** Sprint never advances more than this per frame (ms). */
export const MAX_CATCHUP_MS = 250
/** Largest single `advance` call in Versus (ms). */
export const VERSUS_CHUNK_MS = 1000
/** HUD snapshots are published at most this often (ms). */
export const HUD_SAMPLE_MS = 100
