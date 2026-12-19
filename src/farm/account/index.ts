// What the UI needs from src/farm/account/ (specs/farm/accounts.md). The provider SDK is loaded on demand with a
// dynamic import, so a player who never signs in downloads none of it (rule 2.1).
import { DELETE_ACCOUNT_PATH, DELETE_WORLD_PATH } from '../protocol/index.ts'
import { createAccounts } from './accounts.ts'
import type { FirebaseProviderConfig } from './firebase.ts'
import { AccountError } from './types.ts'
import type { AccountErrorKind, Accounts, KeyValue } from './types.ts'

export { createAccounts, ACCOUNT_FLAG_KEY } from './accounts.ts'
export type { AccountsOptions } from './accounts.ts'
export { AccountError } from './types.ts'
export type {
  AccountErrorKind,
  AccountProvider,
  Accounts,
  AccountsState,
  AccountUser,
  Conflict,
  CopyInfo,
  KeyValue,
  ProviderUser,
  Result,
  SoloWorld,
  SoloWrite,
  WorldRow,
} from './types.ts'
export type { Timer } from './solo-world.ts'

/** Short plain sentences for the player; the UI shows them as they are. */
export const ACCOUNT_ERROR_TEXT: Record<AccountErrorKind, string> = {
  offline: 'The cloud could not be reached. Check your connection and try again.',
  cancelled: 'Sign-in was cancelled.',
  popupBlocked: 'Your browser blocked the sign-in window. Allow pop-ups for this page and try again.',
  badCredentials: 'That email and password do not match.',
  emailInUse: 'An account with that email already exists. Try signing in instead.',
  weakPassword: 'Choose a longer password, at least 6 characters.',
  badEmail: 'That email address does not look right.',
  tooMany: 'Too many tries. Wait a few minutes and try again.',
  denied: 'You are not allowed to do that. Sign out, sign in and try again.',
  worldLimit: 'All 10 world places of your account are in use.',
  notFound: 'That world could not be found.',
  unreadable: 'That world could not be read, so it was left as it is.',
  newerSave: 'That world was saved by a newer version of Tillwick. Reload the page and try again.',
  serverOff: 'Cloud saves are not available right now.',
  backupFailed: 'The other copy could not be backed up, so nothing changed. Free some browser storage and try again.',
  unknown: 'Something went wrong. Try again in a minute.',
}

/** The wait for the farm server to wake up and finish the deletion. */
const DELETE_TIMEOUT_MS = 120000

function envText(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function parseEmulators(raw: string): FirebaseProviderConfig['emulators'] {
  const match = /^(\d{1,5}),(\d{1,5})$/.exec(raw)
  return match === null ? undefined : { authPort: Number(match[1]), firestorePort: Number(match[2]) }
}

function randomId(): string {
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** POST to a delete route of the farm server (rules 8 and 8a). */
async function postDelete(farmUrl: string, path: string, body: Record<string, string>): Promise<void> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), DELETE_TIMEOUT_MS)
  let status: number
  try {
    const res = await fetch(`${farmUrl.replace(/\/+$/, '')}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    status = res.status
  } catch {
    throw new AccountError('offline')
  } finally {
    clearTimeout(timeout)
  }
  if (status >= 200 && status < 300) return
  if (status === 401) throw new AccountError('denied')
  if (status === 503) throw new AccountError('serverOff')
  throw new AccountError('unknown')
}

/** The real thing for the browser. Phase 'off' (and no SDK download) unless the Firebase variables are set. */
export function createBrowserAccounts(options: { kv: KeyValue | null; farmUrl: string }): Accounts {
  const env = import.meta.env
  const apiKey = envText(env.VITE_FIREBASE_API_KEY)
  const authDomain = envText(env.VITE_FIREBASE_AUTH_DOMAIN)
  const projectId = envText(env.VITE_FIREBASE_PROJECT_ID)
  const configured = apiKey !== '' && authDomain !== '' && projectId !== ''
  // Emulators are honoured in DEV builds only, so a production bundle can never be pointed at one.
  const emulators = env.DEV === true ? parseEmulators(envText(env.VITE_FIREBASE_EMULATORS)) : undefined
  return createAccounts({
    kv: options.kv,
    loadProvider: configured
      ? async () => {
          const { createFirebaseProvider } = await import('./firebase.ts')
          return createFirebaseProvider({ apiKey, authDomain, projectId, ...(emulators === undefined ? {} : { emulators }) })
        }
      : null,
    randomId,
    now: () => Date.now(),
    timer: { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
    deleteRemote: (token) => postDelete(options.farmUrl, DELETE_ACCOUNT_PATH, { token }),
    deleteWorldRemote: (token, world) => postDelete(options.farmUrl, DELETE_WORLD_PATH, { token, world }),
  })
}
