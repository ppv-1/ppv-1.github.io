// The sheets around saved worlds (specs/farm/ui.md rules 16.2, 16.3, 16.6): a new world, opening one to friends,
// deleting or leaving one, and copying the farm of this browser to the account. Each action resolves to null when it worked (the shell then moves
// on), or to the text to show; the sheet stays open with it.
import { useState } from 'react'
import type { SyntheticEvent } from 'react'
import { cleanWorldName, MAX_WORLDS_PER_ACCOUNT } from '../../protocol/index.ts'
import { useEscape } from '../screens/dom.ts'
import { WORLD_NAME_RULE_TEXT } from '../screens/worlds-view.ts'
import { Sheet } from './Sheet.tsx'

type Action = () => Promise<string | null>

function useAction(): { busy: boolean; error: string | null; run(action: Action): void } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return {
    busy,
    error,
    run(action) {
      if (busy) return
      setBusy(true)
      setError(null)
      void action().then((text) => {
        setError(text)
        setBusy(false)
      })
    },
  }
}

function ErrorLine({ text }: { text: string | null }) {
  return text === null ? null : (
    <p className="tw-warn" role="alert">
      {text}
    </p>
  )
}

export interface NewWorldSheetProps {
  initialName: string
  onCreate(name: string): Promise<string | null>
  onClose(): void
}

export function NewWorldSheet({ initialName, onCreate, onClose }: NewWorldSheetProps) {
  const [name, setName] = useState(initialName)
  const { busy, error, run } = useAction()
  // Closing would not stop the work, so the sheet stays until it ends (every cloud call has a time limit).
  useEscape(!busy, onClose)
  const clean = cleanWorldName(name)

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault()
    if (clean !== null) run(() => onCreate(clean))
  }

  return (
    <Sheet title="New world" onClose={onClose} closeDisabled={busy} className="pnl-small">
      <p>You play it alone, and can open it to friends later.</p>
      <form className="tw-stack" noValidate onSubmit={submit}>
        <div className="tw-field">
          <label className="tw-label" htmlFor="tw-world-name">
            World name
          </label>
          <input
            id="tw-world-name"
            className="tw-input"
            value={name}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={clean === null}
            aria-describedby={clean === null ? 'tw-world-name-rule' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {clean === null ? (
          <p id="tw-world-name-rule" className="tw-help tw-warn">
            {WORLD_NAME_RULE_TEXT}
          </p>
        ) : null}
        <ErrorLine text={error} />
        <div className="pnl-pair">
          <button type="submit" className="tw-btn tw-btn-primary" aria-disabled={busy || clean === null}>
            {busy ? 'Creating world' : 'Create world'}
          </button>
          <button type="button" className="tw-btn" aria-disabled={busy} onClick={busy ? undefined : onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Sheet>
  )
}

export interface OpenFriendsSheetProps {
  worldName: string
  onConfirm(): Promise<string | null>
  onClose(): void
}

export function OpenFriendsSheet({ worldName, onConfirm, onClose }: OpenFriendsSheetProps) {
  const { busy, error, run } = useAction()
  useEscape(true, onClose)
  return (
    <Sheet title="Open to friends?" onClose={onClose} className="pnl-small">
      <p>
        <strong className="pnl-wrap">{worldName}</strong> becomes a co-op world for good. It cannot be turned back into a solo world.
      </p>
      <p>Friends join with a room code. From then on the farm keeps running while the menu is open.</p>
      <ErrorLine text={error} />
      <div className="pnl-pair">
        <button type="button" className="tw-btn tw-btn-primary" aria-disabled={busy} onClick={() => run(onConfirm)}>
          {busy ? 'Saving to the cloud' : 'Open to friends'}
        </button>
        <button type="button" className="tw-btn" data-autofocus onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  )
}

export interface DeleteWorldSheetProps {
  worldName: string
  /** The world has other members, who keep it. */ shared: boolean
  onConfirm(): Promise<string | null>
  onClose(): void
}

export function DeleteWorldSheet({ worldName, shared, onConfirm, onClose }: DeleteWorldSheetProps) {
  const { busy, error, run } = useAction()
  // As for a new world: closing would not stop the deletion.
  useEscape(!busy, onClose)
  return (
    <Sheet title={shared ? 'Leave this world?' : 'Delete this world?'} onClose={onClose} closeDisabled={busy} className="pnl-small">
      <p className="pnl-strong">This cannot be undone.</p>
      {shared ? (
        <>
          <p>
            You lose your bag and your place in <strong className="pnl-wrap">{worldName}</strong>. The other members keep the farm.
          </p>
          <p>If you made this world, it still uses one of your {MAX_WORLDS_PER_ACCOUNT} places. If nobody else is left in it, it is deleted.</p>
        </>
      ) : (
        <p>
          <strong className="pnl-wrap">{worldName}</strong> is deleted from your account and from this browser.
        </p>
      )}
      <p className="tw-label">The farm server does this and may take a minute to wake.</p>
      <ErrorLine text={error} />
      <div className="pnl-pair">
        <button type="button" className="tw-btn" aria-disabled={busy} onClick={() => run(onConfirm)}>
          {shared ? (busy ? 'Leaving' : 'Leave world') : busy ? 'Deleting' : 'Delete world'}
        </button>
        <button type="button" className="tw-btn" data-autofocus aria-disabled={busy} onClick={busy ? undefined : onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  )
}

export interface UploadSheetProps {
  /** The farm's date, "Spring 3, year 1". */ saveLabel: string
  onCopy(): Promise<string | null>
  /** Not now, Close, Escape. */ onClose(): void
}

export function UploadSheet({ saveLabel, onCopy, onClose }: UploadSheetProps) {
  const { busy, error, run } = useAction()
  // As for a new world: closing would not stop the copy.
  useEscape(!busy, onClose)
  return (
    <Sheet title="Copy this farm to your account?" onClose={onClose} closeDisabled={busy} className="pnl-small">
      <p>
        This browser has a farm at <strong>{saveLabel}</strong>. A copy becomes a new world in your account.
      </p>
      <p>The farm in this browser stays as it is. Each copy is a separate world and uses one of the {MAX_WORLDS_PER_ACCOUNT} your account can own.</p>
      <ErrorLine text={error} />
      <div className="pnl-pair">
        <button type="button" className="tw-btn tw-btn-primary" aria-disabled={busy} onClick={() => run(onCopy)}>
          {busy ? 'Copying' : 'Copy to my account'}
        </button>
        <button type="button" className="tw-btn" aria-disabled={busy} onClick={busy ? undefined : onClose}>
          Not now
        </button>
      </div>
    </Sheet>
  )
}
