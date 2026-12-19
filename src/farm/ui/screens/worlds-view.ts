// Texts and decisions of the account screens (specs/farm/ui.md rule 16). Pure: wall-clock time and the time zone
// are passed in.
import type { AccountErrorKind, AccountsState, WorldRow } from '../../account/types.ts'
import { cleanWorldName, MAX_WORLD_NAME_LENGTH, MAX_WORLDS_PER_ACCOUNT } from '../../protocol/index.ts'
import { clockTime } from '../panels/last-save.ts'
import { dateLabel } from '../storage.ts'

const MS_PER_MINUTE = 60_000
const MS_PER_DAY = 86_400_000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

export const WORLD_LIMIT_TEXT = `You own ${MAX_WORLDS_PER_ACCOUNT} worlds, which is the limit.`
const NEEDS_CLOUD_TEXT = 'This needs the cloud, which is not reachable right now.'
const NEEDS_ACCOUNT_TEXT = 'This needs your account, which could not be loaded.'
export const ACCOUNT_LOADING_TEXT = 'Loading your account.'
export const ACCOUNT_UNAVAILABLE_TEXT = 'Your account could not be loaded. The farm in this browser still works.'
export const WORLD_NAME_RULE_TEXT = `Use 1 to ${MAX_WORLD_NAME_LENGTH} characters for the world name.`

/** Minutes to subtract from UTC for local time at that moment (it changes with daylight saving). */
export type TzOffset = (atMs: number) => number

export const localTz: TzOffset = (atMs) => new Date(atMs).getTimezoneOffset()

/** "today 14:02", "yesterday 14:02", "12 Dec", or "12 Dec 2025" in another year. */
export function whenText(atMs: number, nowMs: number, tz: TzOffset): string {
  const offset = tz(atMs)
  // Shifted so that the UTC fields read as local time.
  const at = atMs - offset * MS_PER_MINUTE
  const now = nowMs - tz(nowMs) * MS_PER_MINUTE
  const daysAgo = Math.floor(now / MS_PER_DAY) - Math.floor(at / MS_PER_DAY)
  if (daysAgo === 0) return `today ${clockTime(atMs, offset)}`
  if (daysAgo === 1) return `yesterday ${clockTime(atMs, offset)}`
  const date = new Date(at)
  const short = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ''}`
  return date.getUTCFullYear() === new Date(now).getUTCFullYear() ? short : `${short} ${date.getUTCFullYear()}`
}

export interface WorldRowView {
  id: string
  name: string
  /** "Spring 3, year 1", or null when the save cannot be read. */ date: string | null
  /** "Solo, played today 14:02". */ detail: string
  /** Why it cannot be opened, or null. */ blocked: string | null
  action: 'play' | 'open' | null
  canShare: boolean
  /** Leave: the other members keep the world. Null: only this browser's copy is known. */ removal: 'delete' | 'leave' | null
}

const BLOCKED_TEXT = {
  corrupt: 'This save could not be read. The save is untouched.',
  newer: 'Saved by a newer version of Tillwick. Reload the page. The save is untouched.',
} as const

export function worldRowView(row: WorldRow, nowMs: number, tz: TzOffset): WorldRowView {
  const ok = row.readable === 'ok'
  const kind = row.kind === 'solo' ? 'Solo' : `Co-op, ${row.memberCount} ${row.memberCount === 1 ? 'member' : 'members'}`
  return {
    id: row.id,
    name: row.name,
    date: row.date === null ? null : dateLabel(row.date.season, row.date.day, row.date.year),
    detail: `${kind}, played ${whenText(row.lastPlayed, nowMs, tz)}`,
    blocked: row.readable === 'ok' ? null : BLOCKED_TEXT[row.readable],
    action: ok ? (row.kind === 'solo' ? 'play' : 'open') : null,
    // Sharing needs the cloud copy, so a row known only from this browser cannot offer it.
    canShare: ok && row.kind === 'solo' && row.isOwner && row.source === 'cloud',
    removal: row.source !== 'cloud' ? null : row.memberCount > 1 ? 'leave' : 'delete',
  }
}

export function atWorldLimit(worlds: readonly WorldRow[]): boolean {
  return worlds.filter((w) => w.isOwner).length >= MAX_WORLDS_PER_ACCOUNT
}

/** The wide menu with "My worlds": for a known account, also while it loads, so no button moves when it has loaded. */
export function worldsMenu(state: AccountsState): boolean {
  return state.phase === 'signedIn' || ((state.phase === 'loading' || state.phase === 'unavailable') && state.user !== null)
}

/** What is out of reach. A failed state holds while another try runs: its rows or phase are still the old ones. */
export function cloudReach(state: AccountsState): 'ok' | 'cloud' | 'account' {
  const offline = state.worldsPhase === 'offline' || state.worlds.some((w) => w.source === 'device')
  if (!offline) return 'ok'
  return state.phase === 'signedIn' ? 'cloud' : 'account'
}

/** Whether a world can be added to the account, and why not (null while the account or the first list loads: the menu says so). */
export function worldMaking(state: AccountsState): { can: boolean; reason: string | null } {
  const reach = cloudReach(state)
  if (reach !== 'ok') return { can: false, reason: reach === 'cloud' ? NEEDS_CLOUD_TEXT : NEEDS_ACCOUNT_TEXT }
  const listed = state.worldsPhase === 'ready' || state.worlds.length > 0
  if (state.phase !== 'signedIn' || !listed) return { can: false, reason: null }
  return atWorldLimit(state.worlds) ? { can: false, reason: WORLD_LIMIT_TEXT } : { can: true, reason: null }
}

/** "Ada's farm": the suggested name of a new world. */
export function suggestedWorldName(playerName: string): string {
  return cleanWorldName(`${playerName}'s farm`.slice(0, MAX_WORLD_NAME_LENGTH)) ?? 'My farm'
}

/** The suggested name, numbered when a world of the list already has it. */
export function copyWorldName(playerName: string, worlds: readonly WorldRow[]): string {
  const base = suggestedWorldName(playerName)
  const taken = new Set(worlds.map((w) => w.name))
  let name = base
  for (let n = 2; taken.has(name); n += 1) {
    const suffix = ` ${n}`
    name = `${base.slice(0, MAX_WORLD_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`
  }
  return name
}

export type SignInAction = 'google' | 'email' | 'reset'
export type ErrorPlace = 'google' | 'email' | 'password' | 'form'

/** Where a sign-in error is shown: at the field or button it is about. Null: the player closed the Google window. */
export function signInErrorPlace(kind: AccountErrorKind, action: SignInAction): ErrorPlace | null {
  if (kind === 'cancelled') return null
  if (action === 'google') return 'google'
  if (kind === 'badEmail' || kind === 'emailInUse') return 'email'
  if (kind === 'badCredentials' || kind === 'weakPassword') return 'password'
  return 'form'
}
