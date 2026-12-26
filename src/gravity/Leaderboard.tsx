import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { boardId, MAPS } from './engine/index.ts'
import type { MapDef } from './engine/index.ts'
import type { Entry, OwnTimes, User } from './leaderboard.ts'
import { SignIn } from './SignIn.tsx'
import { formatTime } from './time.ts'

/** `firestore.rules` holds the same limits. Plain letters only, so no name can be copied with look-alikes. */
const NAME_MAX = 16
const NAME_PATTERN = '[A-Za-z0-9][A-Za-z0-9._\\-]*( [A-Za-z0-9._\\-]+)*'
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

/** The board of a map, the player's own times, and after a run the way to save it. */
export function Leaderboard({ map, run, onSaved, onAgain, onBack }: LeaderboardProps) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  /** Undefined until the provider has answered. */
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [own, setOwn] = useState<OwnTimes | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [typed, setTyped] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [taken, setTaken] = useState(false)
  const [busy, setBusy] = useState(false)
  /** The place of the run among the player's own times, null when it was too slow to keep. */
  const [saved, setSaved] = useState<{ place: number | null } | null>(null)
  const board = boardId(map)

  useEffect(() => {
    if (!BOARD_ON) return undefined
    let current = true
    let stop: (() => void) | undefined
    void import('./leaderboard.ts').then(
      (cloud) => {
        if (!current) return
        stop = cloud.onUser((next) => {
          setUser(next)
          setOwn(null)
          setSigningIn(false)
          setRenaming(false)
          setTyped('')
        })
      },
      () => setFailed('The leaderboard could not be loaded. Check your connection.'),
    )
    return () => {
      current = false
      stop?.()
    }
  }, [])

  const uid = user?.uid
  const name = own?.name ?? ''
  // Raised to read the account and the board again.
  const [changes, setChanges] = useState(0)
  useEffect(() => {
    if (!BOARD_ON) return undefined
    let current = true
    async function load(): Promise<void> {
      try {
        const cloud = await import('./leaderboard.ts')
        const [top, mine] = await Promise.all([cloud.topRuns(board), uid === undefined ? null : cloud.ownTimes(board, uid)])
        if (!current) return
        setEntries(top)
        setOwn(mine)
      } catch {
        if (current) setFailed('The leaderboard could not be loaded. Check your connection.')
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [board, uid, changes])

  const save = useCallback(async (): Promise<void> => {
    if (run === null || uid === undefined) return
    setBusy(true)
    setFailed(null)
    try {
      const cloud = await import('./leaderboard.ts')
      setSaved({ place: await cloud.saveRun(board, uid, run.ms, run.recording) })
      setChanges((n) => n + 1)
      onSaved()
    } catch {
      setFailed('Your time was not saved.')
    }
    setBusy(false)
  }, [board, uid, run, onSaved])

  // A finished run is saved by itself, once, as soon as there is an account with a name.
  const handled = useRef<FinishedRun | null>(null)
  useEffect(() => {
    if (run === null || name === '' || handled.current === run) return
    handled.current = run
    void save()
  }, [run, name, save])

  async function claim(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (uid === undefined || busy) return
    setBusy(true)
    setTaken(false)
    setFailed(null)
    try {
      const cloud = await import('./leaderboard.ts')
      if (await cloud.claimName(uid, typed.trim(), MAPS.map(boardId))) {
        setRenaming(false)
        setChanges((n) => n + 1)
        // The ghost on screen may carry the old name.
        onSaved()
      } else setTaken(true)
    } catch {
      setFailed('The name was not saved. Try again.')
    }
    setBusy(false)
  }

  const unsaved = BOARD_ON && run !== null && saved === null
  return (
    <section className="sheet board">
      <h1>{run === null ? 'Leaderboard' : `Finished in ${formatTime(run.ms)}`}</h1>
      <p>Map: {map.name}</p>
      {user && own !== null && (name === '' || renaming) && (
        <form onSubmit={(e) => void claim(e)}>
          <label htmlFor="runner">{renaming ? 'Your new name' : unsaved ? 'Choose a name to save this time' : 'Choose a name for the leaderboard'}</label>
          <input
            id="runner"
            value={typed}
            maxLength={NAME_MAX}
            pattern={NAME_PATTERN}
            title="Letters A to Z, digits, single spaces and . _ -"
            autoComplete="nickname"
            required
            autoFocus
            aria-describedby="runner-note"
            onChange={(e) => {
              setTyped(e.target.value)
              setTaken(false)
            }}
          />
          <p id="runner-note" role="status" className={taken ? 'failed' : undefined}>
            {taken ? 'Another player has that name. Choose a different one.' : 'Everyone sees it. Letters A to Z, digits, spaces and . _ -'}
          </p>
          <button type="submit" disabled={busy}>
            {busy ? 'One moment' : 'Use this name'}
          </button>
        </form>
      )}
      {user === null && !signingIn && (
        <div className="offer">
          <p>{unsaved ? 'Sign in to save this time. You can also play on without an account.' : 'Sign in to save your times. An account from Tillwick works here too.'}</p>
          <button type="button" className={unsaved ? undefined : 'plain'} onClick={() => setSigningIn(true)}>
            {unsaved ? 'Sign in and save' : 'Sign in'}
          </button>
        </div>
      )}
      {user === null && signingIn && <SignIn />}
      <div role="status">
        {!BOARD_ON && <p>The leaderboard is not connected in this build.</p>}
        {failed !== null && <p className="failed">{failed}</p>}
        {unsaved && name !== '' && busy && <p>Saving your time.</p>}
        {saved !== null && (
          <p>{saved.place === null ? 'Not kept: your ten best times on this map are all faster.' : saved.place === 1 ? 'Saved. This is your best time on this map.' : `Saved as number ${saved.place} of your own times.`}</p>
        )}
        {BOARD_ON && entries === null && failed === null && <p>Loading times.</p>}
      </div>
      {unsaved && name !== '' && !busy && failed !== null && (
        <button type="button" onClick={() => void save()}>
          Save again
        </button>
      )}
      {entries !== null && (
        <>
          <h2>Best time of each player</h2>
          {entries.length === 0 && <p>No times yet.</p>}
          <ol>
            {entries.map((entry) => (
              <li key={entry.id} data-own={entry.id === uid}>
                <span>{entry.name}</span>
                <span>{formatTime(entry.ms)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {user && own !== null && (
        <>
          <h2>Your ten best</h2>
          {own.times.length === 0 && <p>None saved on this map yet.</p>}
          <ol className="own">
            {own.times.map((ms, i) => (
              <li key={i} data-own={saved?.place === i + 1}>
                <span>{formatTime(ms)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {run !== null && (
        <button type="button" className={unsaved ? 'plain' : undefined} onClick={onAgain}>
          Run again
        </button>
      )}
      <button type="button" className="plain" onClick={onBack}>
        Back to menu
      </button>
      {user && (
        <p className="account">
          Signed in as {user.label}.{' '}
          {name !== '' && !renaming && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setTyped(name)
                setRenaming(true)
              }}
            >
              Change name
            </button>
          )}
          <button type="button" className="link" onClick={() => void import('./leaderboard.ts').then((cloud) => cloud.signOut()).catch(() => setFailed('Signing out did not work. Try again.'))}>
            Sign out
          </button>
        </p>
      )}
    </section>
  )
}
