import { useState } from 'react'
import type { FormEvent } from 'react'
import type * as Cloud from './leaderboard.ts'

const ERRORS: Readonly<Record<string, string>> = {
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this page and try again.',
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/email-already-in-use': 'An account with that email already exists. Sign in instead.',
  'auth/weak-password': 'Choose a longer password, at least 6 characters.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
}
/** The player closed Google's window: nothing to report. */
const CANCELLED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']

/** Google, or email and password. The leaderboard hides it once the account has changed. */
export function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  async function attempt(work: (cloud: typeof Cloud) => Promise<void>, done = ''): Promise<void> {
    if (busy) return
    setBusy(true)
    setNote('')
    try {
      await work(await import('./leaderboard.ts'))
      setNote(done)
    } catch (reason) {
      const code = String((reason as { code?: unknown } | null)?.code ?? '')
      if (!CANCELLED.includes(code)) setNote(ERRORS[code] ?? 'Signing in did not work. Check your connection and try again.')
    }
    setBusy(false)
  }

  function submit(event: FormEvent): void {
    event.preventDefault()
    void attempt((cloud) => cloud.signInEmail(email.trim(), password, creating))
  }

  return (
    <div className="signin">
      <button type="button" autoFocus onClick={() => void attempt((cloud) => cloud.signInGoogle())}>
        Continue with Google
      </button>
      <form onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          // A fresh field per mode, so a password manager offers a new password only when one is being made.
          key={creating ? 'new' : 'current'}
          autoComplete={creating ? 'new-password' : 'current-password'}
          minLength={creating ? 6 : undefined}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" className="plain">
          {busy ? 'One moment' : creating ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p>
        <button type="button" className="link" onClick={() => setCreating(!creating)}>
          {creating ? 'I have an account' : 'Create an account'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => (email.trim() === '' ? setNote('Enter your email address first.') : void attempt((cloud) => cloud.sendReset(email.trim()), 'If that address has an account, a reset link is on its way.'))}
        >
          Forgot password
        </button>
      </p>
      <p role="status">{note}</p>
    </div>
  )
}
