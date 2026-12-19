// Accounts and saved worlds: the shapes and pure rules the client and the farm server share
// (specs/farm/accounts.md rules 2, 3, 6). World data wraps a FarmSave; the engine never sees it.
import { SAVE_VERSION, fromSave, toSave } from '../engine/index.ts'
import type { FarmSave, FarmState, PlayerRecord } from '../engine/index.ts'
import {
  MAX_SAVE_CHARS,
  MAX_WORLDS_PER_ACCOUNT,
  MAX_WORLD_MEMBERS,
  MAX_WORLD_NAME_LENGTH,
  PLAYER_KEY_LENGTH,
} from './constants.ts'
import { isPlayerKey } from './identity.ts'

export type WorldKind = 'solo' | 'coop'

export interface WorldMember {
  playerId: string
  name: string
}

/** One document of the `worlds` collection, without the server-only lease (accounts.md rule 3). */
export interface WorldDoc {
  id: string
  kind: WorldKind
  name: string
  ownerUid: string
  memberUids: string[]
  /** Key = account uid. */
  members: Record<string, WorldMember>
  /** 1 for a new world, +1 for every write of the save. */
  rev: number
  /** Random id of the session that wrote `rev`, so a write whose answer was lost is recognised. */
  writer: string
  /** Wall-clock ms, set by the provider. */
  updatedAt: number
  /** JSON text of a FarmSave. Kept as text so an unreadable or newer save survives untouched. */
  save: string
}

/** The tag positions are the version and variant digits of a UUID v4, where a guest key always holds '4' and 8..b. */
const TAG_A_INDEX = 12
const TAG_A = 'a'
const TAG_B_INDEX = 16
const TAG_B = 'f'
const PLAYER_ID_SALT = 'tillwick-player:'

/** Rule 2.2. True for a player key that only an account may use. */
export function isAccountPlayerId(key: string): boolean {
  return key[TAG_A_INDEX] === TAG_A && key[TAG_B_INDEX] === TAG_B
}

/** Rule 2.2. The one engine playerId of an account: SHA-256 of the salted uid, cut to a player key and tagged. */
export async function accountPlayerId(uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(PLAYER_ID_SALT + uid)
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))
  let hex = ''
  for (const byte of digest) hex += byte.toString(16).padStart(2, '0')
  const chars = hex.slice(0, PLAYER_KEY_LENGTH).split('')
  chars[TAG_A_INDEX] = TAG_A
  chars[TAG_B_INDEX] = TAG_B
  return chars.join('')
}

/** Rule 3.2. World ids are `<owner uid>-<slot>`, so the cap on owned worlds holds without a counter. */
export function worldIdFor(uid: string, slot: number): string {
  if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_WORLDS_PER_ACCOUNT) throw new RangeError(`bad world slot ${slot}`)
  return `${uid}-${slot}`
}

export function worldSlotIds(uid: string): string[] {
  return Array.from({ length: MAX_WORLDS_PER_ACCOUNT }, (_, slot) => worldIdFor(uid, slot))
}

const WORLD_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}-[0-9]$/

export function isWorldId(v: unknown): v is string {
  return typeof v === 'string' && WORLD_ID_PATTERN.test(v)
}

export type SaveRead = { kind: 'ok'; state: FarmState; save: FarmSave } | { kind: 'corrupt' } | { kind: 'newer'; version: number }

/** Rule 6.1. Reads stored save text through `fromSave`; never throws and never changes the text. */
export function readSaveText(text: string): SaveRead {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { kind: 'corrupt' }
  }
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    const version = (parsed as { version?: unknown }).version
    if (typeof version === 'number' && Number.isInteger(version) && version > SAVE_VERSION) return { kind: 'newer', version }
  }
  const state = fromSave(parsed)
  return state === null ? { kind: 'corrupt' } : { kind: 'ok', state, save: toSave(state) }
}

/** Rule 2.4. Moves the record of `from` to `to`, replacing any record `to` had. Other records are kept. */
export function rekeySave(save: FarmSave, from: string, to: string): FarmSave {
  const out = structuredClone(save)
  const moved = out.players.find((r) => r.id === from)
  if (moved === undefined || from === to) return out
  const players: PlayerRecord[] = out.players.filter((r) => r.id !== from && r.id !== to)
  players.push({ ...moved, id: to })
  players.sort((a, b) => (a.id < b.id ? -1 : 1))
  return { ...out, players }
}

/**
 * Rule 6.6. The records a saved world keeps: every member, always; then at most `maxGuests` other records, in the
 * order of `guests` (most recently seen first).
 */
export function pruneWorldSave(save: FarmSave, members: ReadonlySet<string>, guests: readonly string[], maxGuests: number): FarmSave {
  const kept = new Set(guests.filter((id) => !members.has(id)).slice(0, maxGuests))
  return { ...save, players: save.players.filter((r) => members.has(r.id) || kept.has(r.id)) }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** A world document of the right shape (the save text is not read), else null. */
export function parseWorldDoc(id: string, v: unknown): WorldDoc | null {
  if (!isObj(v)) return null
  const { kind, name, ownerUid, memberUids, members, rev, writer, updatedAt, save } = v
  if (kind !== 'solo' && kind !== 'coop') return null
  if (typeof name !== 'string' || name.length < 1 || name.length > MAX_WORLD_NAME_LENGTH) return null
  if (typeof ownerUid !== 'string' || typeof writer !== 'string') return null
  if (typeof save !== 'string' || save.length > MAX_SAVE_CHARS) return null
  if (typeof rev !== 'number' || !Number.isSafeInteger(rev) || rev < 1) return null
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return null
  if (!Array.isArray(memberUids) || memberUids.length < 1 || memberUids.length > MAX_WORLD_MEMBERS || !isObj(members)) return null
  const outMembers: Record<string, WorldMember> = {}
  const uids: string[] = []
  for (const uid of memberUids) {
    if (typeof uid !== 'string' || uids.includes(uid) || !Object.hasOwn(members, uid)) return null
    const m = members[uid]
    if (!isObj(m) || !isPlayerKey(m.playerId) || typeof m.name !== 'string') return null
    uids.push(uid)
    outMembers[uid] = { playerId: m.playerId, name: m.name }
  }
  if (Object.keys(members).length !== uids.length || !uids.includes(ownerUid)) return null
  return { id, kind, name, ownerUid, memberUids: uids, members: outMembers, rev, writer, updatedAt, save }
}
