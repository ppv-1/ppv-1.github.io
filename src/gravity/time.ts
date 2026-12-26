/** `m:ss.mmm` from whole milliseconds. */
export function formatTime(ms: number): string {
  const pad = (n: number, width: number): string => String(n).padStart(width, '0')
  return `${Math.floor(ms / 60_000)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`
}
