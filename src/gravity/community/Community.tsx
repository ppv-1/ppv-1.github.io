import { useCallback, useEffect, useState } from 'react'
import type { MapDef } from '../engine/index.ts'
import { Title } from '../Title.tsx'
import type { LevelInfo, LevelPage } from './cloud.ts'

const FAILED = 'The levels could not be loaded. Check your connection.'

/** The list of approved levels. */
export function Community({ note, onPlay, onReview, onBack }: { note: string; onPlay: (info: LevelInfo, map: MapDef) => void; onReview: () => void; onBack: () => void }) {
  const [order, setOrder] = useState<'at' | 'likes'>('at')
  const [levels, setLevels] = useState<LevelInfo[] | null>(null)
  const [next, setNext] = useState<LevelPage['next']>(null)
  const [message, setMessage] = useState(note)
  const [reviewer, setReviewer] = useState(false)

  const load = useCallback(async (after: LevelPage['next']): Promise<void> => {
    try {
      const page = await (await import('./cloud.ts')).listLevels(order, after)
      setLevels((old) => (after && old ? [...old, ...page.levels] : page.levels))
      setNext(page.next)
    } catch {
      setMessage(FAILED)
    }
  }, [order])
  useEffect(() => {
    void load(null)
  }, [load])
  useEffect(() => {
    let stop: (() => void) | undefined
    let current = true
    void import('../leaderboard.ts').then((cloud) => {
      if (!current) return
      stop = cloud.onUser((user) => {
        setReviewer(false)
        if (user) void import('./cloud.ts').then((c) => c.isReviewer(user.uid)).then((yes) => current && setReviewer(yes), () => undefined)
      })
    }, () => undefined)
    return () => {
      current = false
      stop?.()
    }
  }, [])

  async function play(id: string): Promise<void> {
    try {
      const found = await (await import('./cloud.ts')).openLevel(id)
      if (found) onPlay(found.info, found.map)
      else setMessage('That level is not available any more.')
    } catch {
      setMessage(FAILED)
    }
  }

  return (
    <section className="sheet board">
      <Title>Community levels</Title>
      <label className="map">
        <span>Show</span>
        <select value={order} onChange={(e) => setOrder(e.target.value === 'likes' ? 'likes' : 'at')}>
          <option value="at">Newest first</option>
          <option value="likes">Most liked first</option>
        </select>
      </label>
      <p role="status">{message || (levels === null ? 'Loading levels.' : levels.length === 0 ? 'No levels yet.' : '')}</p>
      <ul className="rows">
        {levels?.map((level) => (
          <li key={level.id}>
            <span>
              <b>{level.name}</b> by {level.author}
              <br />
              {level.closed ? 'Closed' : 'Open'}, {level.likes} {level.likes === 1 ? 'like' : 'likes'}
            </span>
            <button type="button" className="plain" aria-label={`Play ${level.name}`} onClick={() => void play(level.id)}>
              Play
            </button>
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" className="plain" onClick={() => void load(next)}>
          More levels
        </button>
      )}
      {reviewer && (
        <button type="button" onClick={onReview}>
          Review submissions
        </button>
      )}
      <button type="button" className="plain" onClick={onBack}>
        Back to menu
      </button>
    </section>
  )
}
