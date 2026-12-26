import { useCallback, useEffect, useRef, useState } from 'react'
import { boardId } from './engine/index.ts'
import type { MapDef } from './engine/index.ts'
import type { Entry, OwnTimes, User } from './leaderboard.ts'
import { NameForm } from './NameForm.tsx'
import { SignIn } from './SignIn.tsx'
import { formatTime } from './time.ts'
import { Title } from './Title.tsx'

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
  const [renaming, setRenaming] = useState(false)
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

  const unsaved = BOARD_ON && run !== null && saved === null
  return (
    <section className="sheet board">
      <Title part={`${uid} ${signingIn} ${renaming} ${name}`}>{run === null ? 'Leaderboard' : `Finished in ${formatTime(run.ms)}`}</Title>
      <p>Map: {map.name}</p>
      {user && own !== null && (name === '' || renaming) && (
        <NameForm
          key={String(renaming)}
          uid={user.uid}
          label={renaming ? 'Your new name' : unsaved ? 'Choose a name to save this time' : 'Choose a name for the leaderboard'}
          first={renaming ? name : ''}
          onDone={() => {
            setRenaming(false)
            setChanges((n) => n + 1)
            // The ghost on screen may carry the old name.
            onSaved()
          }}
        />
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
              onClick={() => setRenaming(true)}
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
