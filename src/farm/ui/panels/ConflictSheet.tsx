// Two copies of one solo world (specs/farm/ui.md rule 16.5): the player picks, the other copy is kept as a backup.
import { useState } from 'react'
import { ACCOUNT_ERROR_TEXT } from '../../account/index.ts'
import type { AccountErrorKind, Conflict, CopyInfo } from '../../account/types.ts'
import { useEscape } from '../screens/dom.ts'
import { localTz, whenText } from '../screens/worlds-view.ts'
import { dateLabel } from '../storage.ts'
import { createOpenGuard } from './open-guard.ts'
import { Sheet } from './Sheet.tsx'

export interface ConflictSheetProps {
  worldName: string
  conflict: Conflict
  /** Null when it is settled; the shell then goes on. */
  onPick(pick: 'mine' | 'theirs'): Promise<AccountErrorKind | null>
  /** Before play only: leave it for later. Over play there is no way around the answer. */
  onClose?: () => void
}

const NOOP = (): void => {}

function Copy({ title, copy }: { title: string; copy: CopyInfo }) {
  return (
    <div className="pnl-copy">
      <h3 className="pnl-sub">{title}</h3>
      <p className="pnl-strong">{copy.date === null ? 'Date not readable' : dateLabel(copy.date.season, copy.date.day, copy.date.year)}</p>
      <p className="tw-label tw-num">Saved {whenText(copy.savedAt, Date.now(), localTz)}</p>
    </div>
  )
}

export function ConflictSheet({ worldName, conflict, onPick, onClose }: ConflictSheetProps) {
  const [busy, setBusy] = useState<'mine' | 'theirs' | null>(null)
  const [error, setError] = useState<AccountErrorKind | null>(null)
  // Over play it opens by itself, so a key or click meant for the game must not pick a copy (rule 8.5).
  const inPlay = onClose === undefined
  const [guard] = useState(() => createOpenGuard(performance.now()))
  useEscape(!inPlay && busy === null, onClose ?? NOOP)

  const pick = async (which: 'mine' | 'theirs'): Promise<void> => {
    if (busy !== null || (inPlay && !guard.accepts(performance.now()))) return
    setBusy(which)
    setError(null)
    setError(await onPick(which))
    setBusy(null)
  }

  return (
    <Sheet title="Two copies of this world" onClose={onClose} closeDisabled={busy !== null} focusSheet={inPlay}>
      {conflict.canKeepMine ? (
        <>
          <p>
            <strong className="pnl-wrap">{worldName}</strong> was also played somewhere else. Pick the copy to go on with.
          </p>
          <div className="pnl-copies">
            <Copy title="This device" copy={conflict.mine} />
            <Copy title="Cloud" copy={conflict.theirs} />
          </div>
          <p>The game cannot switch back later. This browser keeps one backup of the other copy.</p>
        </>
      ) : (
        <>
          <p>
            <strong className="pnl-wrap">{worldName}</strong> is a co-op world now, so this device's copy cannot be used.
          </p>
          <p>The game cannot switch back later. This browser keeps one backup of this device's copy.</p>
        </>
      )}
      {error === null ? null : (
        <p className="tw-warn" role="alert">
          {ACCOUNT_ERROR_TEXT[error]}
        </p>
      )}
      <div className="pnl-pair">
        {conflict.canKeepMine ? (
          <button type="button" className="tw-btn" aria-disabled={busy !== null} onClick={() => void pick('mine')}>
            Keep this device's copy
          </button>
        ) : null}
        <button type="button" className="tw-btn" aria-disabled={busy !== null} onClick={() => void pick('theirs')}>
          Use the cloud copy
        </button>
      </div>
    </Sheet>
  )
}
