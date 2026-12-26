// Accounts and the shared leaderboard (specs/gravity/game.md rule 17). The one file of this game that imports the provider
// SDK; it is loaded only for the board and for the ghost, so with the ghost off nobody contacts Firebase by just playing.
// shortcut: times come from the player's own browser and can be forged; check runs on a server if the board has to be trusted.
import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator, createUserWithEmailAndPassword, getAuth, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword,
  signInWithPopup, signOut as leave,
} from 'firebase/auth'
import {
  collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, serverTimestamp,
} from 'firebase/firestore/lite'
import type { CollectionReference } from 'firebase/firestore/lite'

export interface User {
  uid: string
  label: string
}

/** One row of the board: a player and their best time. The id is the player's account. */
export interface Entry {
  id: string
  name: string
  ms: number
}

/** What an account keeps for one map. */
export interface OwnTimes {
  /** Empty until the account has chosen one. */
  name: string
  /** Fastest first, at most ten. */
  times: number[]
}

const TOP = 10
/** `firestore.rules` holds the same limit. */
const KEPT_TIMES = 10
const CALL_TIMEOUT_MS = 15_000

const env = import.meta.env
// The default app name, as in Tillwick, so one sign-in counts for both games.
const app = initializeApp({ apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID })
const auth = getAuth(app)
const db = getFirestore(app)
if (env.DEV && env.VITE_FIREBASE_EMULATORS) {
  const [authPort, firestorePort] = env.VITE_FIREBASE_EMULATORS.split(',').map(Number)
  connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', firestorePort!)
}

/** The name of each account, and the account of each name in lower case. */
const profiles = collection(db, 'gravityProfiles')
const names = collection(db, 'gravityNames')

/** One document per account in each: the times, and the recording of the best one. */
function collections(board: string): { players: CollectionReference; ghosts: CollectionReference } {
  return { players: collection(db, `gravityMaps/${board}/gravityPlayers`), ghosts: collection(db, `gravityMaps/${board}/gravityGhosts`) }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: number
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('timeout')), CALL_TIMEOUT_MS)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** Calls back with the account now and after every change. Returns the way to stop. */
export function onUser(listener: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => listener(user && { uid: user.uid, label: user.email ?? user.displayName ?? 'your account' }))
}

export async function signInGoogle(): Promise<void> {
  // No timeout: the player may take long in Google's window.
  await signInWithPopup(auth, new GoogleAuthProvider())
}

export async function signInEmail(email: string, password: string, create: boolean): Promise<void> {
  await withTimeout((create ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(auth, email, password))
}

export const sendReset = (email: string): Promise<void> => withTimeout(sendPasswordResetEmail(auth, email))
export const signOut = (): Promise<void> => withTimeout(leave(auth))

export async function topRuns(board: string): Promise<Entry[]> {
  const found = await withTimeout(getDocs(query(collections(board).players, orderBy('best'), limit(TOP))))
  return found.docs.map((d) => ({ id: d.id, name: String(d.get('name')), ms: Number(d.get('best')) }))
}

/** The account's name and its times on this map. */
export async function ownTimes(board: string, uid: string): Promise<OwnTimes> {
  const [profile, found] = await withTimeout(Promise.all([getDoc(doc(profiles, uid)), getDoc(doc(collections(board).players, uid))]))
  return { name: profile.exists() ? String(profile.get('name')) : '', times: found.exists() ? (found.get('times') as number[]) : [] }
}

/**
 * Gives the account a name nobody else has, whatever the case of its letters. Frees its old name and renames its rows on
 * `boards`. Returns false when the name is taken.
 */
export async function claimName(uid: string, name: string, boards: readonly string[]): Promise<boolean> {
  const profile = doc(profiles, uid)
  const claim = doc(names, name.toLowerCase())
  return withTimeout(
    runTransaction(db, async (change) => {
      const [old, holder, ...rows] = await Promise.all([change.get(profile), change.get(claim), ...boards.map((b) => change.get(doc(collections(b).players, uid)))])
      if (holder!.exists() && holder!.get('uid') !== uid) return false
      if (!holder!.exists()) change.set(claim, { uid })
      const oldKey = old!.exists() ? String(old!.get('name')).toLowerCase() : claim.id
      if (oldKey !== claim.id) change.delete(doc(names, oldKey))
      change.set(profile, { name, at: serverTimestamp() })
      for (const row of rows) if (row.exists()) change.update(row.ref, { name, at: serverTimestamp() })
      return true
    }),
  )
}

/**
 * Keeps a time if it is among the account's ten best on this map. The account needs a name first.
 * Returns the time's place, 1 to 10, or null when it is not kept.
 */
export async function saveRun(board: string, uid: string, ms: number, recording: string | null): Promise<number | null> {
  const { players, ghosts } = collections(board)
  const own = doc(players, uid)
  return withTimeout(
    runTransaction(db, async (change) => {
      const [profile, found] = await Promise.all([change.get(doc(profiles, uid)), change.get(own)])
      const old = found.exists() ? (found.get('times') as number[]) : []
      const times = [...old, ms].sort((a, b) => a - b).slice(0, KEPT_TIMES)
      // Behind equal times, so the older one keeps its place.
      const place = old.filter((t) => t <= ms).length + 1
      if (place > KEPT_TIMES) return null
      change.set(own, { name: profile.get('name'), best: times[0], times, at: serverTimestamp() })
      if (place === 1 && recording !== null) change.set(doc(ghosts, uid), { data: recording, ms, at: serverTimestamp() })
      return place
    }),
  )
}

/** The fastest run of the board that has a recording: the first one, unless that run was too long to record. */
export async function bestGhost(board: string): Promise<{ entry: Entry; data: string } | null> {
  for (const entry of await topRuns(board)) {
    const found = await withTimeout(getDoc(doc(collections(board).ghosts, entry.id)))
    // A recording of an older, slower best is not this run.
    if (found.exists() && found.get('ms') === entry.ms) return { entry, data: String(found.get('data')) }
  }
  return null
}
