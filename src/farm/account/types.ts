// The account seam (specs/farm/accounts.md). Types only: `AccountProvider` is what a provider implements
// (firebase.ts, fake.ts); `Accounts` is what the UI drives. Nothing here imports a provider.
import type { FarmSave } from '../engine/index.ts'
import type { CloudStatus, WorldDoc, WorldKind } from '../protocol/index.ts'

export type AccountErrorKind =
  | 'offline'
  | 'cancelled'
  | 'popupBlocked'
  | 'badCredentials'
  | 'emailInUse'
  | 'weakPassword'
  | 'badEmail'
  | 'tooMany'
  | 'denied'
  | 'worldLimit'
  | 'notFound'
  | 'unreadable'
  | 'newerSave'
  | 'serverOff'
  /** The copy that was not picked could not be kept, so a conflict was left as it was. */
  | 'backupFailed'
  | 'unknown'

/** What a provider throws; anything else is treated as `unknown`. */
export class AccountError extends Error {
  readonly kind: AccountErrorKind
  constructor(kind: AccountErrorKind, message: string = kind) {
    super(message)
    this.name = 'AccountError'
    this.kind = kind
  }
}

export interface ProviderUser {
  uid: string
  /** E-mail or display name, shown to this player only. */
  label: string
}

export type SoloWrite = { kind: 'ok'; rev: number; updatedAt: number } | { kind: 'conflict'; doc: WorldDoc | null }

export interface AccountProvider {
  /** Resolves once the stored session is known. */
  ready(): Promise<ProviderUser | null>
  onUser(listener: (user: ProviderUser | null) => void): () => void
  signInGoogle(): Promise<void>
  signInEmail(email: string, password: string): Promise<void>
  signUpEmail(email: string, password: string): Promise<void>
  sendReset(email: string): Promise<void>
  signOut(): Promise<void>
  /** A current id token, refreshed when needed. */
  token(): Promise<string>
  /** Every world the user is a member of. */
  listWorlds(): Promise<WorldDoc[]>
  getWorld(id: string): Promise<WorldDoc | null>
  /** A new solo world in the first free slot; AccountError('worldLimit') when none. */
  createSolo(input: { name: string; playerId: string; memberName: string; writer: string; save: string }): Promise<WorldDoc>
  /** Writes `expectedRev + 1` if the cloud is at `expectedRev`, else reports what is there. */
  saveSolo(input: { id: string; expectedRev: number; writer: string; save: string }): Promise<SoloWrite>
}

export interface KeyValue {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface AccountUser extends ProviderUser {
  playerId: string
}

/** One line of "My worlds". */
export interface WorldRow {
  id: string
  name: string
  kind: WorldKind
  isOwner: boolean
  memberCount: number
  /** Date fields of the save, or null when it cannot be read. */
  date: Pick<FarmSave, 'season' | 'day' | 'year'> | null
  readable: 'ok' | 'corrupt' | 'newer'
  /** Wall-clock ms. */ lastPlayed: number
  /** `device` = the cloud could not be reached; this is the copy kept in the browser. */ source: 'cloud' | 'device'
}

export interface AccountsState {
  /**
   * off: not configured. loading: `user` is the remembered account when `start` loads it, null when a guest is
   * signing in; after a retry from `unavailable` the kept worlds stay listed. unavailable: signed in before, but the SDK did not load; then `user` is the remembered
   * account of this browser (null if none was stored), `worlds` are this browser's solo worlds (source 'device',
   * worldsPhase 'offline'), `openSolo` plays them, and their cloud writes wait for the next successful `start`.
   */
  phase: 'off' | 'signedOut' | 'loading' | 'signedIn' | 'unavailable'
  user: AccountUser | null
  worlds: readonly WorldRow[]
  worldsPhase: 'idle' | 'loading' | 'ready' | 'offline'
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: AccountErrorKind }

export interface CopyInfo {
  date: Pick<FarmSave, 'season' | 'day' | 'year'> | null
  /** Wall-clock ms. */ savedAt: number
}

export interface Conflict {
  mine: CopyInfo
  theirs: CopyInfo
  /** False when the cloud copy is now a co-op world or cannot be replaced. */
  canKeepMine: boolean
}

/** An opened solo world. `conflict()` may be set as soon as it is opened: ask before playing. */
export interface SoloWorld {
  readonly id: string
  readonly name: string
  /** The newest save known: what a session should start from. */
  save(): FarmSave
  /** The session's save sink: browser first, then the cloud. True when the browser copy was written. */
  readonly store: { write(save: FarmSave): boolean }
  cloud(): CloudStatus
  conflict(): Conflict | null
  /** Settles the conflict and returns the save to go on with. `theirs` of a co-op world gives error 'notFound'. */
  resolve(pick: 'mine' | 'theirs'): Promise<Result<FarmSave>>
  /** Waits until the cloud has the newest save; false when it does not within `ms`. */
  flush(ms: number): Promise<boolean>
  /** Stops timers after the pending write. */
  close(): void
}

/** The whole account feature as the UI sees it. Methods never throw. `getState` is stable between changes. */
export interface Accounts {
  getState(): AccountsState
  subscribe(listener: () => void): () => void
  /** Loads the SDK if this browser was signed in before. Call once at start, and again to retry from `unavailable`. */
  start(): void
  /** Loads the SDK ahead of a click, so the Google popup opens inside that click. Call when the sign-in sheet opens. */
  prepare(): void
  signInGoogle(): Promise<Result<null>>
  signInEmail(email: string, password: string): Promise<Result<null>>
  signUpEmail(email: string, password: string): Promise<Result<null>>
  sendReset(email: string): Promise<Result<null>>
  signOut(): Promise<Result<null>>
  /** Rule 8: cloud data first, then the account, then the browser copies. Can take a minute while the server wakes. */
  deleteAccount(): Promise<Result<null>>
  /** Rule 8a: deletes the world, or leaves it to its other members; then the browser copy. */
  deleteWorld(id: string): Promise<Result<null>>
  token(): Promise<string>
  refresh(): Promise<void>
  createSolo(name: string, memberName: string, save: FarmSave): Promise<Result<SoloWorld>>
  openSolo(id: string): Promise<Result<SoloWorld>>
  /** Rule 2.4: copies a browser farm into a new solo world; `localKey` is the browser's player key. */
  upload(name: string, memberName: string, save: FarmSave, localKey: string): Promise<Result<WorldRow>>
  /** The name this account uses in that world, if any. */
  memberName(worldId: string): string | null
  /** True once per account and browser, until `uploadAnswered`. */
  shouldOfferUpload(): boolean
  uploadAnswered(): void
}
