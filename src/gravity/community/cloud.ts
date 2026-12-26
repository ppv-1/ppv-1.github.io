// Submitting, reviewing and reading community levels (specs/gravity/editor.md rules 6 to 9). `firestore.rules` holds the
// same limits; nothing here is trusted by them. Loaded only when a community screen or link is opened.
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, where } from 'firebase/firestore/lite'
import type { DocumentSnapshot, QueryDocumentSnapshot } from 'firebase/firestore/lite'
import { randomId } from '../editor/draft.ts'
import type { Draft } from '../editor/draft.ts'
import { levelMap, parseLevel } from '../engine/index.ts'
import type { MapDef } from '../engine/index.ts'
import { accountKnown, db, profiles, withTimeout } from '../leaderboard.ts'

const SLOTS = [0, 1, 2] as const
const PAGE = 20

const submissions = collection(db, 'gravitySubmissions')
const levels = collection(db, 'gravityLevels')
const levelData = collection(db, 'gravityLevelData')

export interface Submission {
  slot: string
  uid: string
  draft: string
  name: string
  hint: string
  closed: boolean
  text: string
  ms: number
  recording: string
  status: 'waiting' | 'rejected'
  note: string
}

export interface LevelInfo {
  id: string
  name: string
  hint: string
  author: string
  closed: boolean
  likes: number
  hidden: boolean
}

const toSubmission = (d: DocumentSnapshot): Submission => ({ ...(d.data() as Omit<Submission, 'slot'>), slot: d.id })
const toInfo = (d: DocumentSnapshot): LevelInfo => ({ ...(d.data() as Omit<LevelInfo, 'id'>), id: d.id })

export async function isReviewer(uid: string): Promise<boolean> {
  return (await withTimeout(getDoc(doc(db, 'gravityAdmins', uid)))).exists()
}

export async function playerName(uid: string): Promise<string> {
  const found = await withTimeout(getDoc(doc(profiles, uid)))
  return found.exists() ? String(found.get('name')) : ''
}

/** The account's slots that are in use. */
export async function ownSubmissions(uid: string): Promise<Submission[]> {
  const found = await withTimeout(Promise.all(SLOTS.map((n) => getDoc(doc(submissions, `${uid}-${n}`)))))
  return found.filter((d) => d.exists()).map(toSubmission)
}

/** Sends a proven draft: over its own earlier submission, else to a free slot, else over a rejected one. False when all wait. */
export async function submit(uid: string, draft: Draft, closed: boolean): Promise<boolean> {
  const used = await ownSubmissions(uid)
  const free = SLOTS.map((n) => `${uid}-${n}`).find((slot) => !used.some((s) => s.slot === slot))
  const slot = used.find((s) => s.draft === draft.id)?.slot ?? free ?? used.find((s) => s.status === 'rejected')?.slot
  if (slot === undefined || draft.proof === null) return false
  const { ms, recording } = draft.proof
  await withTimeout(setDoc(doc(submissions, slot), { uid, draft: draft.id, name: draft.name.trim(), hint: draft.hint.trim(), closed, text: draft.text, ms, recording, status: 'waiting', note: '', at: serverTimestamp() }))
  return true
}

export const withdraw = (slot: string): Promise<void> => withTimeout(deleteDoc(doc(submissions, slot)))

/** For reviewers. */
export async function waiting(): Promise<Submission[]> {
  return (await withTimeout(getDocs(query(submissions, where('status', '==', 'waiting'), limit(PAGE))))).docs.map(toSubmission)
}

export const reject = (slot: string, note: string): Promise<void> => withTimeout(updateDoc(doc(submissions, slot), { status: 'rejected', note }))

/** Publishes exactly what was reviewed. Returns the level's id, or null when the submission has changed since. */
export async function approve(seen: Submission): Promise<string | null> {
  // Whatever the creator's browser claimed, only a readable level is published, labelled as it is.
  const level = parseLevel(seen.text)
  if (level === null) throw new Error('not a level')
  const id = randomId()
  const from = doc(submissions, seen.slot)
  const board = `gravityMaps/u-${id}-1`
  return withTimeout(
    runTransaction(db, async (change) => {
      const [now, profile] = await Promise.all([change.get(from), change.get(doc(profiles, seen.uid))])
      if (!now.exists() || now.get('text') !== seen.text || now.get('name') !== seen.name || now.get('hint') !== seen.hint || now.get('ms') !== seen.ms) return null
      const { uid, name, hint, text, ms, recording } = seen
      const author = String(profile.get('name'))
      const at = serverTimestamp()
      change.set(doc(levels, id), { uid, author, name, hint, closed: level.closed, likes: 0, hidden: false, at })
      change.set(doc(levelData, id), { text })
      change.set(doc(db, `${board}/gravityPlayers/${uid}`), { name: author, best: ms, times: [ms], at })
      change.set(doc(db, `${board}/gravityGhosts/best`), { uid, data: recording, ms, at })
      change.delete(from)
      return id
    }),
  )
}

export const setHidden = (id: string, hidden: boolean): Promise<void> => withTimeout(updateDoc(doc(levels, id), { hidden }))

export async function hasLiked(id: string, uid: string): Promise<boolean> {
  return (await withTimeout(getDoc(doc(levels, id, 'gravityLikes', uid)))).exists()
}

/** Likes a level or takes the like back. Returns the new count. */
export async function setLike(id: string, uid: string, on: boolean): Promise<number> {
  const level = doc(levels, id)
  const mine = doc(levels, id, 'gravityLikes', uid)
  return withTimeout(
    runTransaction(db, async (change) => {
      const [now, like] = await Promise.all([change.get(level), change.get(mine)])
      const likes = Number(now.get('likes'))
      // Done already, for example in another tab.
      if (like.exists() === on) return likes
      if (on) change.set(mine, { at: serverTimestamp() })
      else change.delete(mine)
      change.update(level, { likes: likes + (on ? 1 : -1) })
      return likes + (on ? 1 : -1)
    }),
  )
}

export interface LevelPage {
  levels: LevelInfo[]
  /** Pass it on for the next page; null at the end. */
  next: QueryDocumentSnapshot | null
}

export async function listLevels(order: 'at' | 'likes', after: QueryDocumentSnapshot | null): Promise<LevelPage> {
  const from = after ? [startAfter(after)] : []
  const { docs } = await withTimeout(getDocs(query(levels, where('hidden', '==', false), orderBy(order, 'desc'), ...from, limit(PAGE))))
  return { levels: docs.map(toInfo), next: docs.length === PAGE ? docs.at(-1)! : null }
}

/** A level by its id, ready to play; null when there is none, it is hidden, or its text is not a level. */
export async function openLevel(id: string): Promise<{ info: LevelInfo; map: MapDef } | null> {
  if (!/^[a-z0-9]{12}$/.test(id)) return null
  try {
    // A reviewer may open a hidden level, but only as themselves.
    await accountKnown()
    const found = await withTimeout(getDoc(doc(levels, id)))
    if (!found.exists()) return null
    const info = toInfo(found)
    const level = parseLevel(String((await withTimeout(getDoc(doc(levelData, id)))).get('text')))
    return level && { info, map: levelMap(level, `u-${id}`, info.name, info.hint) }
  } catch (reason) {
    // The rules answer a hidden level like this.
    if ((reason as { code?: unknown } | null)?.code === 'permission-denied') return null
    throw reason
  }
}
