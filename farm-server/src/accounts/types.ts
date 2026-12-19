// The server's account seam (specs/farm/accounts.md rules 4 to 8). firebase.ts and memory.ts implement it.
import type { ErrCode, WorldDoc, WorldMember } from '../../../src/farm/protocol/index.ts'

/** The server's lease on a running world. */
export interface Lease {
  holder: string
  /** Wall-clock ms. */ until: number
}

export interface NewWorld {
  uid: string
  playerId: string
  memberName: string
  name: string
  save: string
  holder: string
  /** The same for every try of one create; stored as the first writer, so a try whose answer was lost is found again. */
  createId: string
}

export interface WorldWrite {
  worldId: string
  holder: string
  /** The revision this room last wrote or loaded. */ expectedRev: number
  ownerUid: string
  memberUids: string[]
  members: Record<string, WorldMember>
  save: string
  /** An earlier write of this session got no answer, so the stored revision may be several ahead and still be ours. */
  unconfirmed?: boolean
}

export type OpenResult = { kind: 'ok'; doc: WorldDoc } | { kind: 'refused'; code: ErrCode }
export type WriteResult = { kind: 'ok'; rev: number; at: number } | { kind: 'lost' }

/** Every method rejects when the provider cannot be reached; a refusal is a value. */
export interface AccountsBackend {
  /** The account of a valid, unexpired, unrevoked token, else null. */
  verify(token: string): Promise<{ uid: string } | null>
  /** True when the token is genuine (signature, audience, issuer, expiry) but its account has been deleted. */
  isDeletedAccount(token: string): Promise<boolean>
  /**
   * Makes a co-op world at rev 1 with a lease, in the first free slot; ERR.worldLimit when none. A slot already
   * written by `holder` is that world made by an earlier try of this call, and is returned instead.
   */
  createWorld(input: NewWorld): Promise<OpenResult>
  /**
   * One transaction: missing or not a member -> notMember; foreign unexpired lease -> worldBusy; `check(doc)` gives a
   * code -> that, with nothing written. Else takes the lease, and turns a solo world into `coop` at rev + 1.
   */
  openWorld(input: { worldId: string; uid: string; holder: string; check(doc: WorldDoc): ErrCode | null }): Promise<OpenResult>
  /** One transaction, rule 6.3. A rev one ahead with our own holder is our own lost answer, not a loss. */
  saveWorld(input: WorldWrite): Promise<WriteResult>
  /** Ends our lease; does nothing when it is not ours. */
  releaseWorld(worldId: string, holder: string): Promise<void>
  worldsOf(uid: string): Promise<string[]>
  /** One transaction, rule 8, for a world that is not running. Already gone -> ok. */
  removeMember(worldId: string, uid: string): Promise<'ok' | 'busy'>
  deleteUser(uid: string): Promise<void>
}
