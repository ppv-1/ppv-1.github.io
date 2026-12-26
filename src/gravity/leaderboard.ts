// Accounts and the shared leaderboard (specs/gravity/game.md rule 17). With community/cloud.ts the only files of this game
// that import the provider SDK; it is loaded only for the board and for the ghost, so with the ghost off nobody contacts Firebase by just playing.
// shortcut: times come from the player's own browser and can be forged; check runs on a server if the board has to be trusted.
import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator, createUserWithEmailAndPassword, getAuth, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword,
  signInWithPopup, signOut as leave,
} from 'firebase/auth'
import {
  collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, serverTimestamp, updateDoc,
} from 'firebase/firestore/lite'
import type { CollectionReference, DocumentReference } from 'firebase/firestore/lite'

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
export const db = getFirestore(app)
if (env.DEV && env.VITE_FIREBASE_EMULATORS) {
  const [authPort, firestorePort] = env.VITE_FIREBASE_EMULATORS.split(',').map(Number)
  connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', firestorePort!)
}

/** Resolves once the provider knows whether this browser is signed in. */
export const accountKnown = (): Promise<void> => withTimeout(auth.authStateReady())

/** The name of each account, and the account of each name in lower case. */
export const profiles = collection(db, 'gravityProfiles')
const names = collection(db, 'gravityNames')

/** One document per account. */
const playersOf = (board: string): CollectionReference => collection(db, `gravityMaps/${board}/gravityPlayers`)
/** The one recording of a board. A faster run overwrites it, so no older one is ever kept. */
const ghostOf = (board: string): DocumentReference => doc(db, `gravityMaps/${board}/gravityGhosts/best`)

export function withTimeout<T>(work: Promise<T>): Promise<T> {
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
  const found = await withTimeout(getDocs(query(playersOf(board), orderBy('best'), limit(TOP))))
  return found.docs.map((d) => ({ id: d.id, name: String(d.get('name')), ms: Number(d.get('best')) }))
}

/** The account's name and its times on this map. */
export async function ownTimes(board: string, uid: string): Promise<OwnTimes> {
  const [profile, found] = await withTimeout(Promise.all([getDoc(doc(profiles, uid)), getDoc(doc(playersOf(board), uid))]))
  const name = profile.exists() ? String(profile.get('name')) : ''
  // `claimName` renames rows on the built-in boards only; a community board catches up here.
  if (found.exists() && found.get('name') !== name) await withTimeout(updateDoc(found.ref, { name, at: serverTimestamp() })).catch(() => undefined)
  return { name, times: found.exists() ? (found.get('times') as number[]) : [] }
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
      const [old, holder, ...rows] = await Promise.all([change.get(profile), change.get(claim), ...boards.map((b) => change.get(doc(playersOf(b), uid)))])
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
  const own = doc(playersOf(board), uid)
  const ghost = ghostOf(board)
  return withTimeout(
    runTransaction(db, async (change) => {
      const [profile, found] = await Promise.all([change.get(doc(profiles, uid)), change.get(own)])
      const old = found.exists() ? (found.get('times') as number[]) : []
      const times = [...old, ms].sort((a, b) => a - b).slice(0, KEPT_TIMES)
      // Behind equal times, so the older one keeps its place.
      const place = old.filter((t) => t <= ms).length + 1
      if (place > KEPT_TIMES) return null
      // The recording is sent only when it beats the one the board has.
      const held = place === 1 && recording !== null ? await change.get(ghost) : null
      change.set(own, { name: profile.get('name'), best: times[0], times, at: serverTimestamp() })
      if (held && (!held.exists() || ms < held.get('ms'))) change.set(ghost, { uid, data: recording, ms, at: serverTimestamp() })
      return place
    }),
  )
}

/** The board's recorded run and whose it is: its fastest run, unless that one was too long to record. */
export async function bestGhost(board: string): Promise<{ entry: Entry; data: string } | null> {
  const [top, found] = await Promise.all([topRuns(board), withTimeout(getDoc(ghostOf(board)))])
  const entry = found.exists() && top.find((e) => e.id === found.get('uid'))
  // The recorded time, as the player may have a faster one without a recording.
  return entry ? { entry: { ...entry, ms: Number(found.get('ms')) }, data: String(found.get('data')) } : null
}
