import { useState } from 'react'
import type { FormEvent } from 'react'
import { boardId, MAPS } from './engine/index.ts'

/** `firestore.rules` holds the same limits. Plain letters only, so no name can be copied with look-alikes. */
const NAME_MAX = 16
export const NAME_PATTERN = '[A-Za-z0-9][A-Za-z0-9._\\-]*( [A-Za-z0-9._\\-]+)*'

/** Chooses or changes the player name of an account. */
export function NameForm({ uid, label, first, onDone }: { uid: string; label: string; first: string; onDone: () => void }) {
  const [typed, setTyped] = useState(first)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function claim(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      const cloud = await import('./leaderboard.ts')
      if (await cloud.claimName(uid, typed.trim(), MAPS.map(boardId))) onDone()
      else setProblem('Another player has that name. Choose a different one.')
    } catch {
      setProblem('The name was not saved. Try again.')
    }
    setBusy(false)
  }

  return (
    <form onSubmit={(e) => void claim(e)}>
      <label htmlFor="runner">{label}</label>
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
          setProblem('')
        }}
      />
      <p id="runner-note" role="status" className={problem ? 'failed' : undefined}>
        {problem || 'Everyone sees it. Letters A to Z, digits, spaces and . _ -'}
      </p>
      <button type="submit" disabled={busy}>
        {busy ? 'One moment' : 'Use this name'}
      </button>
    </form>
  )
}
