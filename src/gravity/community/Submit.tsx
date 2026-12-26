import { useEffect, useState } from 'react'
import { parseLevel } from '../engine/index.ts'
import type { Draft } from '../editor/draft.ts'
import type { User } from '../leaderboard.ts'
import { NameForm } from '../NameForm.tsx'
import { SignIn } from '../SignIn.tsx'
import type * as Cloud from './cloud.ts'
import type { Submission } from './cloud.ts'

/** The part of the editor that sends a proven level for approval, and shows what became of earlier ones. */
export function Submit({ draft, ready }: { draft: Draft; ready: boolean }) {
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [name, setName] = useState<string | null>(null)
  const [sent, setSent] = useState<Submission[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [changes, setChanges] = useState(0)
  const uid = user?.uid

  useEffect(() => {
    if (!open) return undefined
    let stop: (() => void) | undefined
    let current = true
    void import('../leaderboard.ts').then((cloud) => {
      if (current) stop = cloud.onUser(setUser)
    }, () => setNote('The cloud could not be reached. Check your connection.'))
    return () => {
      current = false
      stop?.()
    }
  }, [open])
  useEffect(() => {
    if (uid === undefined) return undefined
    let current = true
    void import('./cloud.ts').then((cloud) => Promise.all([cloud.playerName(uid), cloud.ownSubmissions(uid)])).then(([player, own]) => {
      if (!current) return
      setName(player)
      setSent(own)
    }, () => setNote('The cloud could not be reached. Check your connection.'))
    return () => {
      current = false
    }
  }, [uid, changes])

  async function act(work: (cloud: typeof Cloud) => Promise<string>): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      setNote(await work(await import('./cloud.ts')))
      setChanges((n) => n + 1)
    } catch {
      setNote('That did not work. Try again.')
    }
    setBusy(false)
  }

  if (!open) {
    return (
      <button type="button" className="plain" onClick={() => setOpen(true)}>
        Submit for everyone
      </button>
    )
  }
  return (
    <div className="submit">
      {user === null && (
        <>
          <p>Sign in to submit a level.</p>
          <SignIn />
        </>
      )}
      {user && name === '' && <NameForm uid={user.uid} label="Choose your player name first" first="" onDone={() => setChanges((n) => n + 1)} />}
      {user && name && (
        <>
          <p>Each level is checked by a person before everyone can play it. After that it cannot be changed.</p>
          {sent.length > 0 && (
            <ul>
              {sent.map((s) => (
                <li key={s.slot}>
                  {s.name}: {s.status === 'waiting' ? 'waiting for approval.' : `not approved. ${s.note}`}{' '}
                  <button type="button" className="link" onClick={() => void act(async (cloud) => (await cloud.withdraw(s.slot), 'Taken back.'))}>
                    Take back
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={!ready || busy}
            onClick={() => void act(async (cloud) => ((await cloud.submit(user.uid, draft, parseLevel(draft.text)?.closed ?? false)) ? 'Sent. Once approved it is under Community levels.' : 'Three of your levels are waiting already.'))}
          >
            {busy ? 'One moment' : 'Submit this level'}
          </button>
          {!ready && <p>Finish a test of the level as it is now to submit it.</p>}
        </>
      )}
      <p role="status">{note}</p>
    </div>
  )
}
