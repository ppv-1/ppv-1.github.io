// The farm server's only import of firebase-admin (specs/farm/accounts.md rule 10). config.ts loads this file with a
// dynamic import, so a server without account configuration never loads the SDK.
import { cert, initializeApp } from 'firebase-admin/app'
import type { App } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import type { DocumentData, DocumentReference, Firestore } from 'firebase-admin/firestore'
import { ERR, WORLD_LEASE_MS, parseWorldDoc, worldSlotIds } from '../../../src/farm/protocol/index.ts'
import type { WorldDoc } from '../../../src/farm/protocol/index.ts'
import { removeMemberFromDoc } from './members.ts'
import type { AccountsBackend, Lease, NewWorld, OpenResult, WorldWrite, WriteResult } from './types.ts'

const WORLDS = 'worlds'
/** Auth error codes that mean "this token is not good", as opposed to "the provider could not be asked". */
const BAD_TOKEN_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/invalid-credential',
  'auth/user-disabled',
  'auth/user-not-found',
])

export interface FirebaseOptions {
  projectId: string
  /** The parsed service account. Omitted with the emulators. */
  serviceAccount?: Record<string, unknown>
  now?: () => number
}

let appCounter = 0

function errorCode(err: unknown): string | null {
  if (typeof err !== 'object' || err === null) return null
  const code = (err as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

function readLive(data: DocumentData): Lease | null {
  const live: unknown = data.live
  if (typeof live !== 'object' || live === null) return null
  const { holder, until } = live as { holder?: unknown; until?: unknown }
  return typeof holder === 'string' && typeof until === 'number' ? { holder, until } : null
}

/** The document as a WorldDoc; null when its shape is wrong. */
function readDoc(id: string, data: DocumentData | undefined): WorldDoc | null {
  if (data === undefined) return null
  const updated: unknown = data.updatedAt
  const updatedAt = updated instanceof Timestamp ? updated.toMillis() : updated
  return parseWorldDoc(id, { ...data, updatedAt })
}

export function createFirebaseBackend(options: FirebaseOptions): AccountsBackend {
  const now = options.now ?? Date.now
  const app: App = initializeApp(
    options.serviceAccount === undefined
      ? { projectId: options.projectId }
      : { projectId: options.projectId, credential: cert(options.serviceAccount as Parameters<typeof cert>[0]) },
    `tillwick-accounts-${appCounter++}`,
  )
  const auth = getAuth(app)
  const db: Firestore = getFirestore(app)
  const ref = (id: string): DocumentReference => db.collection(WORLDS).doc(id)
  const lease = (holder: string): Lease => ({ holder, until: now() + WORLD_LEASE_MS })

  return {
    async verify(token) {
      try {
        // checkRevoked: a signed-out, disabled or deleted account must not get in with its last token.
        const decoded = await auth.verifyIdToken(token, true)
        return { uid: decoded.uid }
      } catch (err) {
        const code = errorCode(err)
        if (code !== null && BAD_TOKEN_CODES.has(code)) return null
        throw err
      }
    },

    async isDeletedAccount(token) {
      let uid: string
      try {
        uid = (await auth.verifyIdToken(token, false)).uid
      } catch (err) {
        const code = errorCode(err)
        if (code !== null && BAD_TOKEN_CODES.has(code)) return false
        throw err
      }
      try {
        await auth.getUser(uid)
        return false
      } catch (err) {
        if (errorCode(err) === 'auth/user-not-found') return true
        throw err
      }
    },

    async createWorld(input: NewWorld): Promise<OpenResult> {
      return db.runTransaction(async (tx): Promise<OpenResult> => {
        const refs = worldSlotIds(input.uid).map(ref)
        const snaps = await tx.getAll(...refs)
        // An earlier try of this create, whose answer was lost, already made the world, and nothing was saved since
        // (its writer is still the create's id). This room takes it over; a room that still ran it ends with `lost`.
        for (const snap of snaps) {
          const data = snap.data()
          if (data?.writer !== input.createId) continue
          const made = readDoc(snap.id, data)
          if (made === null) continue
          tx.update(snap.ref, { live: lease(input.holder) })
          return { kind: 'ok', doc: made }
        }
        const free = snaps.findIndex((s) => !s.exists)
        const target = refs[free]
        if (free < 0 || target === undefined) return { kind: 'refused', code: ERR.worldLimit }
        const live = lease(input.holder)
        tx.create(target, {
          kind: 'coop',
          name: input.name,
          ownerUid: input.uid,
          memberUids: [input.uid],
          members: { [input.uid]: { playerId: input.playerId, name: input.memberName } },
          rev: 1,
          writer: input.createId,
          updatedAt: FieldValue.serverTimestamp(),
          save: input.save,
          live,
        })
        const doc: WorldDoc = {
          id: target.id,
          kind: 'coop',
          name: input.name,
          ownerUid: input.uid,
          memberUids: [input.uid],
          members: { [input.uid]: { playerId: input.playerId, name: input.memberName } },
          rev: 1,
          writer: input.createId,
          updatedAt: now(),
          save: input.save,
        }
        return { kind: 'ok', doc }
      })
    },

    async openWorld(input): Promise<OpenResult> {
      return db.runTransaction(async (tx): Promise<OpenResult> => {
        const target = ref(input.worldId)
        const snap = await tx.get(target)
        const data = snap.data()
        if (!snap.exists || data === undefined) return { kind: 'refused', code: ERR.notMember }
        const members: unknown = data.memberUids
        if (!Array.isArray(members) || !members.includes(input.uid)) return { kind: 'refused', code: ERR.notMember }
        const live = readLive(data)
        if (live !== null && live.holder !== input.holder && live.until > now()) return { kind: 'refused', code: ERR.worldBusy }
        const doc = readDoc(input.worldId, data)
        if (doc === null) return { kind: 'refused', code: ERR.badSave }
        const code = input.check(doc)
        if (code !== null) return { kind: 'refused', code }
        if (doc.kind === 'solo') {
          // A solo world turns into a co-op world for good, at a new revision (rule 3.3).
          tx.update(target, { live: lease(input.holder), kind: 'coop', rev: doc.rev + 1, writer: input.holder, updatedAt: FieldValue.serverTimestamp() })
          return { kind: 'ok', doc: { ...doc, kind: 'coop', rev: doc.rev + 1, writer: input.holder, updatedAt: now() } }
        }
        tx.update(target, { live: lease(input.holder) })
        return { kind: 'ok', doc }
      })
    },

    async saveWorld(input: WorldWrite): Promise<WriteResult> {
      let attempts = 0
      return db.runTransaction(async (tx): Promise<WriteResult> => {
        attempts += 1
        const target = ref(input.worldId)
        // Not tx.get: that downloads the save text (up to MAX_SAVE_CHARS) on every write.
        const [snap] = await tx.getAll(target, { fieldMask: ['live', 'rev', 'writer'] })
        const data = snap?.data()
        if (!snap?.exists || data === undefined) return { kind: 'lost' }
        if (readLive(data)?.holder !== input.holder) return { kind: 'lost' }
        const rev: unknown = data.rev
        if (typeof rev !== 'number') return { kind: 'lost' }
        // Ahead of us but written by us under our lease: our own writes whose answers were lost (accounts.md rule 6.3).
        // More than one ahead only when an answer is known to be missing; otherwise this is a stale write.
        const gapKnown = input.unconfirmed === true || attempts > 1
        const ours = data.writer === input.holder && (rev === input.expectedRev + 1 || (gapKnown && rev > input.expectedRev))
        if (rev !== input.expectedRev && !ours) return { kind: 'lost' }
        tx.update(target, {
          ownerUid: input.ownerUid,
          memberUids: input.memberUids,
          members: input.members,
          save: input.save,
          rev: rev + 1,
          writer: input.holder,
          updatedAt: FieldValue.serverTimestamp(),
          live: lease(input.holder),
        })
        return { kind: 'ok', rev: rev + 1, at: now() }
      })
    },

    async releaseWorld(worldId, holder) {
      await db.runTransaction(async (tx) => {
        const target = ref(worldId)
        const [snap] = await tx.getAll(target, { fieldMask: ['live'] })
        const data = snap?.data()
        if (!snap?.exists || data === undefined || readLive(data)?.holder !== holder) return
        tx.update(target, { live: null })
      })
    },

    async worldsOf(uid) {
      const snap = await db.collection(WORLDS).where('memberUids', 'array-contains', uid).get()
      return snap.docs.map((d) => d.id)
    },

    async removeMember(worldId, uid) {
      return db.runTransaction(async (tx): Promise<'ok' | 'busy'> => {
        const target = ref(worldId)
        const snap = await tx.get(target)
        const data = snap.data()
        if (!snap.exists || data === undefined) return 'ok'
        const uids: unknown = data.memberUids
        if (!Array.isArray(uids) || !uids.includes(uid)) return 'ok'
        const live = readLive(data)
        if (live !== null && live.until > now()) return 'busy'
        const doc = readDoc(worldId, data)
        if (doc === null) throw new Error(`world ${worldId} has an unreadable document`)
        const next = removeMemberFromDoc(doc, uid)
        if (next === null) {
          tx.delete(target)
          return 'ok'
        }
        tx.update(target, {
          ownerUid: next.ownerUid,
          memberUids: next.memberUids,
          members: next.members,
          save: next.save,
          rev: doc.rev + 1,
          writer: 'account-delete',
          updatedAt: FieldValue.serverTimestamp(),
        })
        return 'ok'
      })
    },

    async deleteUser(uid) {
      try {
        await auth.deleteUser(uid)
      } catch (err) {
        if (errorCode(err) !== 'auth/user-not-found') throw err
      }
    },
  }
}
