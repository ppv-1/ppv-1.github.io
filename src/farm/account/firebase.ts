// The one client file that imports the provider SDK (specs/farm/accounts.md rule 10). Firestore Lite keeps the bundle
// small: it needs no realtime listeners, only reads, queries and transactions.
import { getApps, initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import type { Auth, User } from 'firebase/auth'
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore/lite'
import type { Firestore } from 'firebase/firestore/lite'
import { MAX_WORLDS_PER_ACCOUNT, parseWorldDoc, worldIdFor } from '../protocol/index.ts'
import type { WorldDoc } from '../protocol/index.ts'
import { AccountError } from './types.ts'
import type { AccountErrorKind, AccountProvider, ProviderUser, SoloWrite } from './types.ts'

export interface FirebaseProviderConfig {
  apiKey: string
  authDomain: string
  projectId: string
  /** Ports of the local emulators; DEV and tests only. */
  emulators?: { authPort: number; firestorePort: number }
}

/** Every network call that can hang gives up after this long. */
const CALL_TIMEOUT_MS = 15000
const COLLECTION = 'worlds'
const EMULATOR_HOST = '127.0.0.1'

const ERROR_KINDS: Readonly<Record<string, AccountErrorKind>> = {
  'auth/popup-closed-by-user': 'cancelled',
  'auth/cancelled-popup-request': 'cancelled',
  'auth/user-cancelled': 'cancelled',
  'auth/popup-blocked': 'popupBlocked',
  'auth/invalid-credential': 'badCredentials',
  'auth/invalid-login-credentials': 'badCredentials',
  'auth/wrong-password': 'badCredentials',
  'auth/user-not-found': 'badCredentials',
  'auth/missing-password': 'badCredentials',
  'auth/email-already-in-use': 'emailInUse',
  'auth/weak-password': 'weakPassword',
  'auth/invalid-email': 'badEmail',
  'auth/missing-email': 'badEmail',
  'auth/too-many-requests': 'tooMany',
  'auth/user-disabled': 'denied',
  'auth/requires-recent-login': 'denied',
  'auth/network-request-failed': 'offline',
  'auth/timeout': 'offline',
  // Firestore Lite reports a failed fetch as `unknown`, so every code that only means "no answer" is offline.
  // Auth codes keep their own prefix, so an unrecognised `auth/...` code stays `unknown`.
  unknown: 'offline',
  internal: 'offline',
  unavailable: 'offline',
  'deadline-exceeded': 'offline',
  'resource-exhausted': 'offline',
  cancelled: 'offline',
  aborted: 'offline',
  'permission-denied': 'denied',
  unauthenticated: 'denied',
  'not-found': 'notFound',
}

/** Maps an SDK error to an AccountError. Exported for the unit test. */
export function mapFirebaseError(e: unknown): AccountError {
  if (e instanceof AccountError) return e
  // A fetch that never reached the server.
  if (e instanceof TypeError) return new AccountError('offline', e.message)
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : ''
  return new AccountError(ERROR_KINDS[code.replace(/^firestore\//, '')] ?? 'unknown', code || 'unknown')
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new AccountError('offline', 'timeout')), CALL_TIMEOUT_MS)
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(timer)
        reject(mapFirebaseError(e))
      },
    )
  })
}

/** Firestore timestamps become wall-clock ms; the server-only lease is dropped. */
function normalise(data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data }
  const at = out.updatedAt
  if (typeof at === 'object' && at !== null && 'toMillis' in at && typeof at.toMillis === 'function') {
    out.updatedAt = (at as { toMillis(): number }).toMillis()
  }
  delete out.live
  return out
}

function toUser(user: User | null): ProviderUser | null {
  return user === null ? null : { uid: user.uid, label: user.email ?? user.displayName ?? user.uid }
}

export function createFirebaseProvider(config: FirebaseProviderConfig): AccountProvider {
  const { apiKey, authDomain, projectId } = config
  const fresh = getApps().length === 0
  const app = getApps()[0] ?? initializeApp({ apiKey, authDomain, projectId })
  // getAuth keeps the session in IndexedDB or localStorage, so it survives a reload.
  const auth: Auth = getAuth(app)
  const db: Firestore = getFirestore(app)
  if (config.emulators !== undefined && fresh) {
    connectAuthEmulator(auth, `http://${EMULATOR_HOST}:${config.emulators.authPort}`, { disableWarnings: true })
    connectFirestoreEmulator(db, EMULATOR_HOST, config.emulators.firestorePort)
  }

  const listeners = new Set<(user: ProviderUser | null) => void>()
  let last: ProviderUser | null = null
  let primed = false
  function emit(user: User | null): void {
    const next = toUser(user)
    if (primed && next?.uid === last?.uid && next?.label === last?.label) return
    primed = true
    last = next
    for (const listener of [...listeners]) listener(next)
  }
  // The SDK's own listener, plus an explicit emit after each sign-in, so a result never lags behind the promise.
  onAuthStateChanged(auth, (user) => emit(user))

  function currentUid(): string {
    const user = auth.currentUser
    if (user === null) throw new AccountError('denied', 'signed out')
    return user.uid
  }

  async function readDoc(id: string): Promise<WorldDoc | null> {
    const snap = await withTimeout(getDoc(doc(db, COLLECTION, id)))
    return snap.exists() ? parseWorldDoc(id, normalise(snap.data())) : null
  }

  async function updatedAtOf(id: string): Promise<number> {
    try {
      return (await readDoc(id))?.updatedAt ?? Date.now()
    } catch {
      return Date.now()
    }
  }

  async function signedIn<T>(op: () => Promise<T>, popup = false): Promise<T> {
    const result = await (popup ? op().catch((e: unknown) => Promise.reject(mapFirebaseError(e))) : withTimeout(op()))
    emit(auth.currentUser)
    return result
  }

  return {
    async ready() {
      await withTimeout(auth.authStateReady())
      emit(auth.currentUser)
      return toUser(auth.currentUser)
    },
    onUser(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    async signInGoogle() {
      await signedIn(() => signInWithPopup(auth, new GoogleAuthProvider()), true)
    },
    async signInEmail(email, password) {
      await signedIn(() => signInWithEmailAndPassword(auth, email, password))
    },
    async signUpEmail(email, password) {
      await signedIn(() => createUserWithEmailAndPassword(auth, email, password))
    },
    async sendReset(email) {
      await withTimeout(sendPasswordResetEmail(auth, email))
    },
    async signOut() {
      await withTimeout(signOut(auth))
      emit(null)
    },
    async token() {
      const user = auth.currentUser
      if (user === null) throw new AccountError('denied', 'signed out')
      return withTimeout(user.getIdToken())
    },
    async listWorlds() {
      const uid = currentUid()
      const snap = await withTimeout(getDocs(query(collection(db, COLLECTION), where('memberUids', 'array-contains', uid))))
      const out: WorldDoc[] = []
      for (const d of snap.docs) {
        const parsed = parseWorldDoc(d.id, normalise(d.data()))
        if (parsed !== null) out.push(parsed)
      }
      return out
    },
    getWorld: (id) => readDoc(id),
    async createSolo(input) {
      const uid = currentUid()
      const id = await withTimeout(
        runTransaction(db, async (tx) => {
          // The rules let the owner read a free slot of their own, so the first missing document is the one to use.
          for (let slot = 0; slot < MAX_WORLDS_PER_ACCOUNT; slot += 1) {
            const slotId = worldIdFor(uid, slot)
            const ref = doc(db, COLLECTION, slotId)
            // Not readable: a world made here that now belongs to its other members (rule 8a.4).
            const taken = await tx.get(ref).catch((e: unknown) => {
              if (mapFirebaseError(e).kind === 'denied') return null
              throw e
            })
            if (taken === null) continue
            // The same writer again: an earlier create whose answer was lost, or timed out after it landed.
            if (taken.exists()) {
              if ((taken.data() as { writer?: unknown }).writer === input.writer) return slotId
              continue
            }
            tx.set(ref, {
              kind: 'solo',
              name: input.name,
              ownerUid: uid,
              memberUids: [uid],
              members: { [uid]: { playerId: input.playerId, name: input.memberName } },
              rev: 1,
              writer: input.writer,
              updatedAt: serverTimestamp(),
              save: input.save,
              live: null,
            })
            return slotId
          }
          throw new AccountError('worldLimit')
        }),
      )
      const created = await readDoc(id)
      if (created === null) throw new AccountError('unknown', 'created world not readable')
      return created
    },
    async saveSolo(input): Promise<SoloWrite> {
      const uid = currentUid()
      const ref = doc(db, COLLECTION, input.id)
      try {
        const outcome = await withTimeout(
          runTransaction(db, async (tx): Promise<SoloWrite | 'written'> => {
            const snap = await tx.get(ref)
            if (!snap.exists()) return { kind: 'conflict', doc: null }
            const there = parseWorldDoc(input.id, normalise(snap.data()))
            if (there === null) return { kind: 'conflict', doc: null }
            if (there.rev !== input.expectedRev || there.kind !== 'solo' || there.ownerUid !== uid) {
              return { kind: 'conflict', doc: there }
            }
            tx.update(ref, { save: input.save, writer: input.writer, rev: input.expectedRev + 1, updatedAt: serverTimestamp() })
            return 'written'
          }),
        )
        if (outcome !== 'written') return outcome
      } catch (e) {
        const error = mapFirebaseError(e)
        // A rejected or aborted write that a changed document explains is a conflict, not a refusal.
        if (error.kind === 'denied' || error.kind === 'unknown' || error.message === 'aborted' || error.message === 'failed-precondition') {
          let there: WorldDoc | null | undefined
          try {
            there = await readDoc(input.id)
          } catch {
            there = undefined
          }
          if (there !== undefined && (there === null || there.rev !== input.expectedRev || there.kind !== 'solo')) {
            return { kind: 'conflict', doc: there }
          }
        }
        throw error
      }
      return { kind: 'ok', rev: input.expectedRev + 1, updatedAt: await updatedAtOf(input.id) }
    },
  }
}
