// Reads the account configuration of the farm server (specs/farm/accounts.md rule 10). Messages never carry values.
import type { AccountsBackend } from './types.ts'

type Env = Record<string, string | undefined>

const EMULATOR_VARS = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'] as const
const EMULATOR_PROJECT_PREFIX = 'demo-'

function present(v: string | undefined): v is string {
  return v !== undefined && v !== ''
}

/**
 * The provider backend for this environment, or null when accounts are off: no `FIREBASE_PROJECT_ID`, or neither
 * `FIREBASE_SERVICE_ACCOUNT` nor an emulator host. Throws an Error that names the variable, never its value, for an
 * emulator outside a `demo-` project (an auth emulator accepts unsigned tokens) and for unreadable account JSON.
 */
export async function loadAccountsBackend(env: Env): Promise<AccountsBackend | null> {
  const projectId = env.FIREBASE_PROJECT_ID
  if (!present(projectId)) return null
  const emulators = EMULATOR_VARS.filter((name) => present(env[name]))
  const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT
  if (emulators.length === 0 && !present(serviceAccount)) return null
  if (emulators.length > 0 && !projectId.startsWith(EMULATOR_PROJECT_PREFIX)) {
    throw new Error(`${emulators.join(' and ')} may only be set with a project id that starts with "${EMULATOR_PROJECT_PREFIX}"`)
  }
  let parsed: Record<string, unknown> | undefined
  if (emulators.length === 0 && present(serviceAccount)) {
    try {
      const json: unknown = JSON.parse(serviceAccount)
      if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('not an object')
      parsed = json as Record<string, unknown>
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON for a service account')
    }
  }
  const { createFirebaseBackend } = await import('./firebase.ts')
  try {
    return createFirebaseBackend({ projectId, serviceAccount: parsed })
  } catch {
    // The SDK's own message may quote the credential, so it is not passed on.
    throw new Error('the Firebase SDK refused the configuration')
  }
}

/** loadAccountsBackend for process start: a failure is logged in one line and accounts stay off (tet and guest play go on). */
export async function loadAccountsFromEnv(env: Env): Promise<AccountsBackend | null> {
  try {
    const backend = await loadAccountsBackend(env)
    console.log(backend === null ? 'accounts: off' : 'accounts: on')
    return backend
  } catch (err) {
    console.error(`accounts: off (${err instanceof Error ? err.message : 'configuration failed'})`)
    return null
  }
}
