// What the Admin backend downloads (the rest of it runs against the emulators, playtest/farm-accounts-server.mjs).
import { describe, expect, it, vi } from 'vitest'
import { createFirebaseBackend } from './firebase.ts'

const tx = vi.hoisted(() => ({
  get: vi.fn(),
  getAll: vi.fn(async () => [{ exists: true, data: () => ({ live: { holder: 'room', until: 0 }, rev: 3, writer: 'room' }) }]),
  update: vi.fn(),
}))
vi.mock('firebase-admin/app', () => ({ cert: vi.fn(), initializeApp: () => ({}) }))
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({}) }))
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'now' },
  Timestamp: class {},
  getFirestore: () => ({ collection: () => ({ doc: (id: string) => id }), runTransaction: (run: (t: typeof tx) => unknown) => run(tx) }),
}))

describe('the world document download', () => {
  const backend = createFirebaseBackend({ projectId: 'p' })

  it('saveWorld reads only the lease, rev and writer, never the save text', async () => {
    const write = { worldId: 'w', holder: 'room', expectedRev: 3, ownerUid: 'u', memberUids: ['u'], members: {}, save: '{}' }
    expect(await backend.saveWorld(write)).toMatchObject({ kind: 'ok', rev: 4 })
    expect(tx.getAll).toHaveBeenLastCalledWith('w', { fieldMask: ['live', 'rev', 'writer'] })
    expect(tx.get).not.toHaveBeenCalled()
  })

  it('releaseWorld reads only the lease', async () => {
    tx.update.mockClear()
    await backend.releaseWorld('w', 'room')
    expect(tx.getAll).toHaveBeenLastCalledWith('w', { fieldMask: ['live'] })
    expect(tx.update).toHaveBeenCalledWith('w', { live: null })
    expect(tx.get).not.toHaveBeenCalled()
  })
})
