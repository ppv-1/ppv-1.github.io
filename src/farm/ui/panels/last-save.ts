// The pause sheet's "last save" line (specs/farm/ui.md rule 8, pause row). Pure: the time zone offset is passed in.

/**
 * "Not saved: storage is full or blocked" when the last write failed; "Not saved yet." with no save;
 * else "Last saved at HH:MM." in local time (`tzOffsetMin` = `new Date().getTimezoneOffset()`).
 */
export function lastSaveText(savedAt: number | null, saveFailed: boolean, tzOffsetMin: number): string {
  if (saveFailed) return 'Not saved: storage is full or blocked'
  if (savedAt === null) return 'Not saved yet.'
  const minutes = Math.floor((savedAt - tzOffsetMin * 60_000) / 60_000)
  const dayMinute = ((minutes % 1440) + 1440) % 1440
  const h = String(Math.floor(dayMinute / 60)).padStart(2, '0')
  const m = String(dayMinute % 60).padStart(2, '0')
  return `Last saved at ${h}:${m}.`
}
