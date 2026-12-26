import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { boardId } from './engine/index.ts'
import type { MapDef } from './engine/index.ts'
import type { Entry } from './leaderboard.ts'
import { readStored, writeStored } from './storage.ts'
import { formatTime } from './time.ts'

/** `firestore.rules` holds the same limit. */
const NAME_MAX = 16
/** Without the Firebase values (a local build), the game works and only the board is off. */
export const BOARD_ON = Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID)

export interface FinishedRun {
  ms: number
  recording: string | null
}

interface LeaderboardProps {
  map: MapDef
  /** Null when only looking. */
  run: FinishedRun | null
  onSaved: () => void
  onAgain: () => void
  onBack: () => void
}

/** The board, and after a run the form that puts it there. */
export function Leaderboard({ map, run, onSaved, onAgain, onBack }: LeaderboardProps) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [name, setName] = useState(() => readStored('name') ?? '')
  const [saving, setSaving] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try {
      const board = await import('./leaderboard.ts')
      setEntries(await board.topRuns(boardId(map)))
      setFailed(null)
    } catch {
      setFailed('The leaderboard could not be loaded. Check your connection.')
    }
  }, [map])
  useEffect(() => {
    if (BOARD_ON) void load()
  }, [load])

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    // The rules refuse invisible characters, which some keyboards and joined emoji add.
    const clean = name.replace(/\p{C}/gu, '').trim()
    if (run === null || clean === '' || saving) return
    setSaving(true)
    writeStored('name', clean)
    try {
      const board = await import('./leaderboard.ts')
      setSavedId(await board.saveRun(boardId(map), clean, run.ms, run.recording))
      onSaved()
      await load()
    } catch {
      setFailed('Your time was not saved. Try again.')
    }
    setSaving(false)
  }

  return (
    <section className="sheet board">
      <h1>{run === null ? 'Leaderboard' : `Finished in ${formatTime(run.ms)}`}</h1>
      <p>Map: {map.name}</p>
      {BOARD_ON && run !== null && savedId === null && (
        <form onSubmit={(e) => void save(e)}>
          <label htmlFor="runner">Your name, shown to everyone</label>
          <input id="runner" value={name} maxLength={NAME_MAX} autoComplete="nickname" required autoFocus onChange={(e) => setName(e.target.value)} />
          <button type="submit" disabled={saving}>
            {saving ? 'Saving' : 'Save my time'}
          </button>
        </form>
      )}
      <div role="status">
        {!BOARD_ON && <p>The leaderboard is not connected in this build.</p>}
        {failed !== null && <p className="failed">{failed}</p>}
        {savedId !== null && <p>{entries?.some((e) => e.id === savedId) ? 'Saved. You are in the top ten.' : 'Saved. The board shows the ten fastest runs.'}</p>}
        {BOARD_ON && entries === null && failed === null && <p>Loading times.</p>}
        {entries?.length === 0 && <p>No times yet.</p>}
      </div>
      {entries !== null && entries.length > 0 && (
        <ol>
          {entries.map((entry) => (
            <li key={entry.id} data-own={entry.id === savedId}>
              <span>{entry.name}</span>
              <span>{formatTime(entry.ms)}</span>
            </li>
          ))}
        </ol>
      )}
      {run !== null && (
        <button type="button" className={savedId === null && BOARD_ON ? 'plain' : undefined} onClick={onAgain}>
          Run again
        </button>
      )}
      <button type="button" className="plain" onClick={onBack}>
        Back to menu
      </button>
    </section>
  )
}
