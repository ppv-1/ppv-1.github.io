// The account sheet and its delete step (specs/farm/ui.md rules 16.1, 16.2; accounts.md rule 8).
import { useState } from 'react'
import { ACCOUNT_ERROR_TEXT } from '../../account/index.ts'
import type { AccountErrorKind } from '../../account/types.ts'
import { useEscape } from '../screens/dom.ts'
import { Sheet } from './Sheet.tsx'

export interface AccountSheetProps {
  /** The user's label: an email address or a name. */ label: string
  /** Null when it worked; the shell then closes the sheet. */ onSignOut(): Promise<AccountErrorKind | null>
  onDelete(): void
  onClose(): void
}

export function AccountSheet({ label, onSignOut, onDelete, onClose }: AccountSheetProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AccountErrorKind | null>(null)
  useEscape(true, onClose)

  const signOut = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(null)
    setError(await onSignOut())
    setBusy(false)
  }

  return (
    <Sheet title="Account" onClose={onClose} className="pnl-small">
      <p>
        Signed in as <strong className="pnl-wrap">{label}</strong>
      </p>
      <p className="tw-label">After you sign out, your worlds stay in your account. Changes not sent yet wait in this browser until you sign in here again.</p>
      {error === null ? null : (
        <p className="tw-warn" role="alert">
          {ACCOUNT_ERROR_TEXT[error]}
        </p>
      )}
      <div className="pnl-pair">
        <button type="button" className="tw-btn" aria-disabled={busy} onClick={() => void signOut()}>
          {busy ? 'Signing out' : 'Sign out'}
        </button>
        <button type="button" className="tw-btn" aria-disabled={busy} onClick={() => (busy ? undefined : onDelete())}>
          Delete account
        </button>
      </div>
    </Sheet>
  )
}

export interface DeleteAccountSheetProps {
  onConfirm(): Promise<AccountErrorKind | null>
  /** Back to the account sheet. */ onBack(): void
}

export function DeleteAccountSheet({ onConfirm, onBack }: DeleteAccountSheetProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AccountErrorKind | null>(null)
  useEscape(!busy, onBack)

  const confirm = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(null)
    setError(await onConfirm())
    setBusy(false)
  }

  return (
    <Sheet title="Delete your account?" onClose={onBack} closeDisabled={busy} className="pnl-small">
      <p className="pnl-strong">This cannot be undone.</p>
      <dl className="pnl-facts">
        <dt>Deleted</dt>
        <dd>Your account, every world that only you are in, and your bag and membership in shared worlds.</dd>
        <dt>Kept</dt>
        <dd>The farm in this browser. Shared worlds stay with their other members.</dd>
      </dl>
      <p className="tw-label">The farm server does this and may take a minute to wake.</p>
      <div className="pnl-notice" role="status">
        {busy ? <p>Deleting your account. Keep this page open.</p> : null}
        {error === null ? null : <p className="tw-warn">{ACCOUNT_ERROR_TEXT[error]}</p>}
      </div>
      <div className="pnl-pair">
        <button type="button" className="tw-btn" aria-disabled={busy} onClick={() => void confirm()}>
          Delete my account
        </button>
        <button type="button" className="tw-btn" data-autofocus aria-disabled={busy} onClick={() => (busy ? undefined : onBack())}>
          Keep my account
        </button>
      </div>
    </Sheet>
  )
}
