// The shared leaderboard (specs/gravity/game.md rule 17). The one file of this game that imports the provider SDK; it is
// loaded only for the board and for the ghost, so with the ghost off nobody contacts Firebase by just playing.
// shortcut: times come from the player's own browser and can be forged; check runs on a server if the board has to be trusted.
import { initializeApp } from 'firebase/app'
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, serverTimestamp, writeBatch } from 'firebase/firestore/lite'
import type { CollectionReference } from 'firebase/firestore/lite'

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

/** The board that existed before there were several maps. Its runs stay where they are. */
const FIRST_BOARD = 'first-line-1'

/** Collections of one map's board. A recording has the id of its run, apart from it so that listing the board stays small. */
function collections(board: string): { runs: CollectionReference; ghosts: CollectionReference } {
  const parent = board === FIRST_BOARD ? '' : `gravityMaps/${board}/`
  return { runs: collection(db, `${parent}gravityRuns`), ghosts: collection(db, `${parent}gravityGhosts`) }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: number
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('timeout')), CALL_TIMEOUT_MS)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

export async function topRuns(board: string): Promise<Entry[]> {
  const found = await withTimeout(getDocs(query(collections(board).runs, orderBy('ms'), limit(TOP))))
  return found.docs.map((d) => ({ id: d.id, name: String(d.get('name')), ms: Number(d.get('ms')) }))
}

/** Returns the id of the new entry. The run and its recording are saved together or not at all. */
export async function saveRun(board: string, name: string, ms: number, recording: string | null): Promise<string> {
  const { runs, ghosts } = collections(board)
  const run = doc(runs)
  const batch = writeBatch(db)
  batch.set(run, { name, ms, at: serverTimestamp() })
  if (recording !== null) batch.set(doc(ghosts, run.id), { data: recording, at: serverTimestamp() })
  await withTimeout(batch.commit())
  return run.id
}

/** The fastest run of the board that has a recording: the first one, unless that is too long or older than ghosts. */
export async function bestGhost(board: string): Promise<{ entry: Entry; data: string } | null> {
  for (const entry of await topRuns(board)) {
    const found = await withTimeout(getDoc(doc(collections(board).ghosts, entry.id)))
    if (found.exists()) return { entry, data: String(found.get('data')) }
  }
  return null
}
