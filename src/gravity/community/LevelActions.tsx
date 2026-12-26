import { useEffect, useState } from 'react'
import type { User } from '../leaderboard.ts'
import type * as Cloud from './cloud.ts'
import type { LevelInfo } from './cloud.ts'

/** What can be done with an open community level: like it, share it, and hide it for a reviewer. */
export function LevelActions({ info }: { info: LevelInfo }) {
  const [user, setUser] = useState<User | null>(null)
  const [likes, setLikes] = useState(info.likes)
  const [liked, setLiked] = useState<boolean | null>(null)
  const [reviewer, setReviewer] = useState(false)
  const [hidden, setHidden] = useState(info.hidden)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const uid = user?.uid

  useEffect(() => {
    let stop: (() => void) | undefined
    let current = true
    void import('../leaderboard.ts').then((cloud) => {
      if (current) stop = cloud.onUser(setUser)
    }, () => undefined)
    return () => {
      current = false
      stop?.()
    }
  }, [])
  useEffect(() => {
    if (uid === undefined) return undefined
    let current = true
    void import('./cloud.ts').then((cloud) => Promise.all([cloud.hasLiked(info.id, uid), cloud.isReviewer(uid)])).then(([mine, may]) => {
      if (!current) return
      setLiked(mine)
      setReviewer(may)
    }, () => undefined)
    return () => {
      current = false
    }
  }, [info.id, uid])

  async function act(work: (cloud: typeof Cloud) => Promise<void>): Promise<void> {
    if (busy) return
    setBusy(true)
    setNote('')
    try {
      await work(await import('./cloud.ts'))
    } catch {
      setNote('That did not work. Try again.')
    }
    setBusy(false)
  }

  return (
    <div className="actions">
      <p>
        {likes} {likes === 1 ? 'like' : 'likes'}.{' '}
        {uid !== undefined && liked !== null ? (
          <button
            type="button"
            className="link"
            onClick={() => void act(async (cloud) => {
              setLikes(await cloud.setLike(info.id, uid, !liked))
              setLiked(!liked)
            })}
          >
            {liked ? 'Take my like back' : 'Like this level'}
          </button>
        ) : (
          user === null && 'Sign in on the leaderboard to like it. '
        )}
        <button
          type="button"
          className="link"
          onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?level=${info.id}`).then(() => setNote('Link copied.'), () => setNote('The browser did not allow copying. The link is in the address bar.'))}
        >
          Copy link
        </button>
        {reviewer && (
          <button
            type="button"
            className="link"
            onClick={() => void act(async (cloud) => {
              await cloud.setHidden(info.id, !hidden)
              setHidden(!hidden)
            })}
          >
            {hidden ? 'Show to everyone again' : 'Hide from everyone'}
          </button>
        )}
      </p>
      <p role="status">{note || (hidden ? 'Hidden: only reviewers can open it.' : '')}</p>
    </div>
  )
}
