// Client-side net constants (specs/farm/sync.md rule 2, rows marked "net").

/** Real ms in `connecting` before the phase becomes `waking`. */
export const WAKING_AFTER_MS = 4000
/** Wait before the next attempt, indexed by `min(attempt - 1, 3)`; the last repeats. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000] as const
/** An attempt that has not settled after this long fails as unreachable. */
export const ATTEMPT_TIMEOUT_MS = 30000
/** Total real ms the first connect may take before `timeout`. */
export const CONNECT_TIMEOUT_MS = 120000
/** Equals RECONNECT_WINDOW_S * 1000. */
export const RECONNECT_GIVE_UP_MS = 30000
/** Host leave waits this long for the final snapshot. */
export const SAVE_FLUSH_TIMEOUT_MS = 2000
/** Server-time extrapolation cap (scaled by the time scale) and lifetime of an unacked pending move. */
export const MAX_EXTRAPOLATE_MS = 250
export const PENDING_TTL_MS = 2000
/** Prediction correction: snap above SNAP_UNITS, else decay over CORRECTION_MS. */
export const SNAP_UNITS = 1000
export const CORRECTION_MS = 150
/** Interpolation of remote players. */
export const INTERP_DELAY_MS = 100
export const INTERP_BUFFER_MS = 1000
export const MAX_INTERP_SAMPLES = 32
export const TELEPORT_UNITS = 2000
