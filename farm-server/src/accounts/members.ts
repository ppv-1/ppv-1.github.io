// Pure removal of an account from a world (specs/farm/accounts.md rule 8). Shared by the providers and the running room.
import type { WorldDoc } from '../../../src/farm/protocol/index.ts'
import { readSaveText } from '../../../src/farm/protocol/index.ts'

/**
 * The world without `uid`: member and record gone, an owner who leaves hands over to the earliest other member.
 * Null when nobody is left (the world is to be deleted). The same doc comes back when `uid` is not a member.
 * Save text that cannot be read is left alone, byte for byte.
 */
export function removeMemberFromDoc(doc: WorldDoc, uid: string): WorldDoc | null {
  const leaving = doc.members[uid]
  if (!doc.memberUids.includes(uid)) return doc
  const memberUids = doc.memberUids.filter((m) => m !== uid)
  if (memberUids.length === 0) return null
  const members = { ...doc.members }
  delete members[uid]
  let save = doc.save
  if (leaving !== undefined) {
    const read = readSaveText(doc.save)
    if (read.kind === 'ok') {
      save = JSON.stringify({ ...read.save, players: read.save.players.filter((r) => r.id !== leaving.playerId) })
    }
  }
  const ownerUid = doc.ownerUid === uid ? (memberUids[0] ?? doc.ownerUid) : doc.ownerUid
  return { ...doc, memberUids, members, ownerUid, save }
}
