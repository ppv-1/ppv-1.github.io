import { describe, expect, it } from 'vitest'
import { mapFirebaseError } from './firebase.ts'

const err = (code: string): Error & { code: string } => Object.assign(new Error(code), { code })

describe('firebase error mapping', () => {
  it('reports every "no answer" Firestore code as offline', () => {
    for (const code of ['unknown', 'internal', 'unavailable', 'deadline-exceeded', 'resource-exhausted', 'cancelled', 'aborted', 'auth/network-request-failed']) {
      expect(mapFirebaseError(err(code)).kind).toBe('offline')
    }
    expect(mapFirebaseError(new TypeError('Failed to fetch')).kind).toBe('offline')
  })

  it('keeps unrecognised auth codes unknown and maps the known ones', () => {
    expect(mapFirebaseError(err('auth/something-new')).kind).toBe('unknown')
    expect(mapFirebaseError(err('auth/unknown')).kind).toBe('unknown')
    expect(mapFirebaseError(err('permission-denied')).kind).toBe('denied')
    expect(mapFirebaseError(err('auth/invalid-credential')).kind).toBe('badCredentials')
    expect(mapFirebaseError(err('auth/popup-blocked')).kind).toBe('popupBlocked')
  })
})
