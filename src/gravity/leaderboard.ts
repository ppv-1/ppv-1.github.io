// The shared leaderboard (specs/gravity/game.md rule 17). The one file of this game that imports the provider SDK; it is
// loaded only when the board is opened, so nobody contacts Firebase by just playing.
// shortcut: times come from the player's own browser and can be forged; check runs on a server if the board has to be trusted.
import { initializeApp } from 'firebase/app'
import { addDoc, collection, connectFirestoreEmulator, getDocs, getFirestore, limit, orderBy, query, serverTimestamp } from 'firebase/firestore/lite'

export interface Entry {
  id: string
  name: string
  ms: number
}

const TOP = 10
const CALL_TIMEOUT_MS = 15_000

const env = import.meta.env
const db = getFirestore(initializeApp({ apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID }))
if (env.DEV && env.VITE_FIREBASE_EMULATORS) connectFirestoreEmulator(db, '127.0.0.1', Number(env.VITE_FIREBASE_EMULATORS.split(',')[1]))
const runs = collection(db, 'gravityRuns')

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: number
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('timeout')), CALL_TIMEOUT_MS)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

export async function topRuns(): Promise<Entry[]> {
  const found = await withTimeout(getDocs(query(runs, orderBy('ms'), limit(TOP))))
  return found.docs.map((d) => ({ id: d.id, name: String(d.get('name')), ms: Number(d.get('ms')) }))
}

/** Returns the id of the new entry. */
export async function saveRun(name: string, ms: number): Promise<string> {
  return (await withTimeout(addDoc(runs, { name, ms, at: serverTimestamp() }))).id
}
