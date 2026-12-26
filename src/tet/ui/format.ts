// Pure text helpers for the HUD (sprint.md rules 2 to 4).

const MS_PER_SECOND = 1000
const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 3_600_000
const COUNTDOWN_STEP_MS = 1000
const GO_LABEL_MS = 600

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

/** `m:ss.mmm`, or `h:mm:ss.mmm` from one hour. Milliseconds are floored, never rounded. */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms))
  const hours = Math.floor(total / MS_PER_HOUR)
  const minutes = Math.floor((total % MS_PER_HOUR) / MS_PER_MINUTE)
  const seconds = Math.floor((total % MS_PER_MINUTE) / MS_PER_SECOND)
  const millis = total % MS_PER_SECOND
  if (hours > 0) return `${hours}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}`
  return `${minutes}:${pad(seconds, 2)}.${pad(millis, 3)}`
}

/** `m:ss`, for the Versus stats panel. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms))
  const minutes = Math.floor(total / MS_PER_MINUTE)
  const seconds = Math.floor((total % MS_PER_MINUTE) / MS_PER_SECOND)
  return `${minutes}:${pad(seconds, 2)}`
}

/** Two decimals with `.` as the separator. */
export function formatPps(pps: number): string {
  return (Number.isFinite(pps) ? pps : 0).toFixed(2)
}

/** Lines left to the goal; stops at 0 when the final clear overshoots. */
export function linesLeft(lineGoal: number, linesCleared: number): number {
  return Math.max(0, lineGoal - linesCleared)
}

/**
 * Countdown label from `remainingMs = endReal - realNow`.
 * 3000..2001 "3", 2000..1001 "2", 1000..1 "1", then "Go" for 600 ms, then null.
 */
export function countdownLabel(remainingMs: number): string | null {
  if (remainingMs > 0) return String(Math.ceil(remainingMs / COUNTDOWN_STEP_MS))
  if (-remainingMs < GO_LABEL_MS) return 'Go'
  return null
}
