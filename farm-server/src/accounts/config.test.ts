import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadAccountsBackend, loadAccountsFromEnv } from './config.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

const SECRET = 'super-secret-private-key-text'

// The provider package is large; in a full run on a busy machine its import outlasts the default 5 s.
const PROVIDER_IMPORT_TIMEOUT_MS = 30_000

describe('loadAccountsBackend (accounts rule 10)', () => {
  it('is off without a project id, or without a credential or an emulator', async () => {
    expect(await loadAccountsBackend({})).toBeNull()
    expect(await loadAccountsBackend({ FIREBASE_SERVICE_ACCOUNT: '{}' })).toBeNull()
    expect(await loadAccountsBackend({ FIREBASE_PROJECT_ID: 'real-project' })).toBeNull()
    expect(await loadAccountsBackend({ FIREBASE_PROJECT_ID: '', FIREBASE_SERVICE_ACCOUNT: '{}' })).toBeNull()
  })

  it('refuses emulator variables unless the project id starts with demo-, without printing values', async () => {
    const env = { FIREBASE_PROJECT_ID: 'real-project', FIREBASE_AUTH_EMULATOR_HOST: 'secret-host:9099' }
    const err = await loadAccountsBackend(env).then(
      () => null,
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(Error)
    const message = (err as Error).message
    expect(message).toContain('FIREBASE_AUTH_EMULATOR_HOST')
    expect(message).not.toContain('secret-host')
  })

  it('says the service account is bad without quoting it', async () => {
    const err = await loadAccountsBackend({ FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT: `{"private_key": "${SECRET}` }).then(
      () => null,
      (e: unknown) => e,
    )
    expect((err as Error).message).toContain('FIREBASE_SERVICE_ACCOUNT')
    expect((err as Error).message).not.toContain(SECRET)
  })

  it('loads the provider code only when configured, here for the emulators of a demo project', async () => {
    const backend = await loadAccountsBackend({
      FIREBASE_PROJECT_ID: 'demo-tillwick',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    })
    expect(backend).not.toBeNull()
    expect(typeof backend?.verify).toBe('function')
  }, PROVIDER_IMPORT_TIMEOUT_MS)

  it('logs one line and runs with accounts off when the configuration fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const backend = await loadAccountsFromEnv({ FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT: SECRET })
    expect(backend).toBeNull()
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0]?.[0])).not.toContain(SECRET)
    expect(log).not.toHaveBeenCalled()
  })
})
