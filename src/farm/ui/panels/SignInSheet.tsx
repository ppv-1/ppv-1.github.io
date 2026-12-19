// The sign-in sheet (specs/farm/ui.md rule 16.1): Google, or e-mail and password. The shell closes it when the
// player is signed in; until then every error is shown at the control it is about.
import { useEffect, useState } from 'react'
import type { SyntheticEvent } from 'react'
import { ACCOUNT_ERROR_TEXT } from '../../account/index.ts'
import type { Accounts, Result } from '../../account/types.ts'
import { useEscape } from '../screens/dom.ts'
import { signInErrorPlace } from '../screens/worlds-view.ts'
import type { ErrorPlace, SignInAction } from '../screens/worlds-view.ts'
import { Sheet } from './Sheet.tsx'

const EMAIL_NEEDED_TEXT = 'Enter your email address.'
const PASSWORD_NEEDED_TEXT = 'Enter your password.'
const RESET_SENT_TEXT = 'If that address has an account, an email with a reset link is on its way.'

export interface SignInSheetProps {
  accounts: Pick<Accounts, 'prepare' | 'signInGoogle' | 'signInEmail' | 'signUpEmail' | 'sendReset'>
  onClose(): void
}

export function SignInSheet({ accounts, onClose }: SignInSheetProps) {
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<SignInAction | null>(null)
  const [error, setError] = useState<{ place: ErrorPlace; text: string } | null>(null)
  const [resetSent, setResetSent] = useState(false)
  useEscape(true, onClose)
  // Loaded before the press on Google: a browser blocks a window that opens long after the click.
  useEffect(() => accounts.prepare(), [accounts])

  const run = async (action: SignInAction, work: () => Promise<Result<null>>): Promise<void> => {
    if (busy !== null) return
    setBusy(action)
    setError(null)
    setResetSent(false)
    const result = await work()
    setBusy(null)
    if (result.ok) {
      if (action === 'reset') setResetSent(true)
      return
    }
    const place = signInErrorPlace(result.error, action)
    if (place !== null) setError({ place, text: ACCOUNT_ERROR_TEXT[result.error] })
  }

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault()
    const address = email.trim()
    if (address === '') return setError({ place: 'email', text: EMAIL_NEEDED_TEXT })
    if (password === '') return setError({ place: 'password', text: PASSWORD_NEEDED_TEXT })
    void run('email', () => (creating ? accounts.signUpEmail(address, password) : accounts.signInEmail(address, password)))
  }

  const reset = (): void => {
    const address = email.trim()
    if (address === '') return setError({ place: 'email', text: EMAIL_NEEDED_TEXT })
    void run('reset', () => accounts.sendReset(address))
  }

  const errorAt = (place: ErrorPlace) =>
    error?.place === place ? (
      <p id={`tw-signin-${place}-error`} className="tw-warn tw-help" role="alert">
        {error.text}
      </p>
    ) : null
  const describedBy = (place: ErrorPlace): string | undefined => (error?.place === place ? `tw-signin-${place}-error` : undefined)
  // aria-disabled, not disabled: the pressed button keeps its focus, so the Tab trap still holds while busy.
  const off = busy !== null

  return (
    <Sheet title={creating ? 'Create account' : 'Sign in'} onClose={onClose} className="pnl-small">
      <p>Signing in is optional. It keeps your worlds in your account, so you can open them from any browser.</p>
      <div className="tw-stack">
        {errorAt('google')}
        <button type="button" className="tw-btn" aria-disabled={off} onClick={() => void run('google', () => accounts.signInGoogle())}>
          {busy === 'google' ? 'Waiting for Google' : 'Continue with Google'}
        </button>
      </div>
      <hr className="tw-rule" />
      <form className="tw-stack" noValidate onSubmit={submit}>
        <div className="tw-field">
          <label className="tw-label" htmlFor="tw-signin-email">
            Email
          </label>
          <input
            id="tw-signin-email"
            className="tw-input"
            type="email"
            name="email"
            autoComplete="email"
            spellCheck={false}
            value={email}
            aria-invalid={error?.place === 'email'}
            aria-describedby={describedBy('email')}
            onChange={(e) => setEmail(e.target.value)}
          />
          {errorAt('email')}
        </div>
        <div className="tw-field">
          <label className="tw-label" htmlFor="tw-signin-password">
            Password
          </label>
          <input
            id="tw-signin-password"
            className="tw-input"
            type="password"
            name="password"
            // A fresh field per mode, so a password manager offers to make a password only when one is being made.
            key={creating ? 'new' : 'current'}
            autoComplete={creating ? 'new-password' : 'current-password'}
            value={password}
            aria-invalid={error?.place === 'password'}
            aria-describedby={describedBy('password')}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errorAt('password')}
        </div>
        {errorAt('form')}
        <button type="submit" className="tw-btn tw-btn-primary" aria-disabled={off}>
          {busy === 'email' ? (creating ? 'Creating account' : 'Signing in') : creating ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <div className="pnl-pair">
        <button
          type="button"
          className="tw-btn"
          aria-disabled={off}
          onClick={() => {
            if (off) return
            setCreating(!creating)
            setError(null)
            setResetSent(false)
          }}
        >
          {creating ? 'Sign in instead' : 'Create an account'}
        </button>
        {creating ? null : (
          <button type="button" className="tw-btn" aria-disabled={off} onClick={reset}>
            Forgot password
          </button>
        )}
      </div>
      <p className="pnl-result" role="status">
        {resetSent ? RESET_SENT_TEXT : ''}
      </p>
    </Sheet>
  )
}
