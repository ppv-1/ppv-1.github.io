// The pause sheet's "last save" line (specs/farm/ui.md rule 8, pause row). Pure: the time zone offset is passed in.

/** Local "HH:MM" of a wall-clock time. */
export function clockTime(atMs: number, tzOffsetMin: number): string {
  const minutes = Math.floor((atMs - tzOffsetMin * 60_000) / 60_000)
  const dayMinute = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(dayMinute / 60)).padStart(2, '0')}:${String(dayMinute % 60).padStart(2, '0')}`
}

/**
 * "Not saved: storage is full or blocked" when the last write failed; "Not saved yet." with no save;
 * else "Last saved at HH:MM." in local time (`tzOffsetMin` = `new Date().getTimezoneOffset()`).
 */
export function lastSaveText(savedAt: number | null, saveFailed: boolean, tzOffsetMin: number): string {
  if (saveFailed) return 'Not saved: storage is full or blocked'
  if (savedAt === null) return 'Not saved yet.'
  return `Last saved at ${clockTime(savedAt, tzOffsetMin)}.`
}
