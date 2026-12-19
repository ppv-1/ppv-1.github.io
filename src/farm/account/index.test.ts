import { describe, expect, it } from 'vitest'
import { ACCOUNT_ERROR_TEXT, createBrowserAccounts } from './index.ts'
import type { AccountErrorKind } from './index.ts'
import { memoryKv } from './test-helpers.ts'

describe('account index (W-AC-14)', () => {
  it('has a plain sentence for every error kind', () => {
    const kinds: AccountErrorKind[] = ['offline', 'cancelled', 'popupBlocked', 'badCredentials', 'emailInUse', 'weakPassword', 'badEmail', 'tooMany', 'denied', 'worldLimit', 'notFound', 'unreadable', 'newerSave', 'serverOff', 'backupFailed', 'unknown']
    expect(Object.keys(ACCOUNT_ERROR_TEXT).sort()).toEqual([...kinds].sort())
    for (const kind of kinds) expect(ACCOUNT_ERROR_TEXT[kind].length).toBeGreaterThan(10)
  })

  it('is off, and loads nothing, when the Firebase variables are not set', async () => {
    const accounts = createBrowserAccounts({ kv: memoryKv(), farmUrl: 'http://localhost:2567' })
    expect(accounts.getState().phase).toBe('off')
    accounts.start()
    expect(await accounts.signInGoogle()).toEqual({ ok: false, error: 'serverOff' })
  })
})
