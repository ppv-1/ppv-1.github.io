import { useEffect, useState } from 'react'
import { levelMap, parseLevel } from '../engine/index.ts'
import type { MapDef } from '../engine/index.ts'
import { formatTime } from '../time.ts'
import { Title } from '../Title.tsx'
import type * as Cloud from './cloud.ts'
import type { Submission } from './cloud.ts'

/** For reviewers: play what was sent, then approve or reject it. */
export function Review({ onPlay, onBack }: { onPlay: (submission: Submission, map: MapDef) => void; onBack: () => void }) {
  const [list, setList] = useState<Submission[] | null>(null)
  const [message, setMessage] = useState('')
  const [notes, setNotes] = useState<Readonly<Record<string, string>>>({})
  const [busy, setBusy] = useState(false)
  const [changes, setChanges] = useState(0)

  useEffect(() => {
    let current = true
    void import('./cloud.ts').then((cloud) => cloud.waiting()).then((found) => current && setList(found), () => current && setMessage('The submissions could not be loaded.'))
    return () => {
      current = false
    }
  }, [changes])

  async function act(work: (cloud: typeof Cloud) => Promise<string>): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      setMessage(await work(await import('./cloud.ts')))
      setChanges((n) => n + 1)
    } catch {
      setMessage('That did not work. Try again.')
    }
    setBusy(false)
  }
  function play(submission: Submission): void {
    const level = parseLevel(submission.text)
    if (level) onPlay(submission, levelMap(level, 'review', submission.name, submission.hint))
    else setMessage(`${submission.name} is not a readable level. Reject it.`)
  }

  return (
    <section className="sheet board">
      <Title>Review</Title>
      <p role="status">{message || (list === null ? 'Loading.' : list.length === 0 ? 'Nothing is waiting.' : 'The ghost is the run of the creator.')}</p>
      <ul className="rows review">
        {list?.map((s) => (
          <li key={s.slot}>
            <span>
              <b>{s.name}</b> {s.closed ? 'closed' : 'open'}, finished in {formatTime(s.ms)}
              {s.hint && <br />}
              {s.hint}
            </span>
            <button type="button" className="plain" onClick={() => play(s)}>
              Play
            </button>
            <button
              type="button"
              disabled={busy || parseLevel(s.text) === null}
              onClick={() => void act(async (cloud) => ((await cloud.approve(s)) ? `${s.name} is published.` : `${s.name} was changed by its creator. Look at it again.`))}
            >
              Approve
            </button>
            <input aria-label={`Reason to reject ${s.name}`} placeholder="Reason to reject" maxLength={200} value={notes[s.slot] ?? ''} onChange={(e) => setNotes({ ...notes, [s.slot]: e.target.value })} />
            <button type="button" className="plain" disabled={busy || !notes[s.slot]?.trim()} onClick={() => void act(async (cloud) => (await cloud.reject(s.slot, notes[s.slot]!.trim()), `${s.name} was rejected.`))}>
              Reject
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="plain" onClick={onBack}>
        Back to the levels
      </button>
    </section>
  )
}
