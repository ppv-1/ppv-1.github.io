/** `s.mmm` from whole milliseconds, and `m:ss.mmm` from a minute up. */
export function formatTime(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  const seconds = ((ms % 60_000) / 1000).toFixed(3)
  return minutes === 0 ? seconds : `${minutes}:${seconds.padStart(6, '0')}`
}
