import { describe, expect, it, vi } from 'vitest'
import { createFirebaseProvider, mapFirebaseError } from './firebase.ts'

const reads = vi.hoisted(() => ({ tx: 0, outside: 0 }))
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }))
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: { uid: 'u' } }), onAuthStateChanged: () => undefined }))
vi.mock('firebase/firestore/lite', () => ({
  getFirestore: () => ({}),
  doc: () => ({}),
  serverTimestamp: () => 'now',
  getDoc: async () => {
    reads.outside += 1
    return { exists: () => false }
  },
  runTransaction: (_db: unknown, run: (tx: unknown) => unknown) =>
    run({
      get: async () => {
        reads.tx += 1
        const data = { kind: 'solo', name: 'W', ownerUid: 'u', memberUids: ['u'], members: { u: { playerId: '0'.repeat(32), name: 'Ada' } }, rev: 1, writer: 'w', updatedAt: 1, save: '{}' }
        return { exists: () => true, data: () => data }
      },
      update: () => undefined,
    }),
}))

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

describe('saveSolo', () => {
  it('downloads the world once per save', async () => {
    const provider = createFirebaseProvider({ apiKey: 'k', authDomain: 'd', projectId: 'p' })
    const result = await provider.saveSolo({ id: 'u-0', expectedRev: 1, writer: 'w2', save: '{}' })
    expect(result).toMatchObject({ kind: 'ok', rev: 2 })
    expect(reads).toEqual({ tx: 1, outside: 0 })
  })
})
