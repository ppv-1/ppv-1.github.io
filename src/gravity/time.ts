/** `m:ss.hh`, cut to hundredths so a time never shows better or as 60 seconds. */
export function formatTime(ms: number): string {
  const hundredths = Math.floor(ms / 10)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${Math.floor(hundredths / 6000)}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`
}
