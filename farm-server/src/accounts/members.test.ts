import { describe, expect, it } from 'vitest'
import { createFarm, toSave, zeroTally } from '../../../src/farm/engine/index.ts'
import type { WorldDoc } from '../../../src/farm/protocol/index.ts'
import { pkey } from '../test-helpers.ts'
import { removeMemberFromDoc } from './members.ts'

function doc(uids: string[], save?: string): WorldDoc {
  const farm = toSave(createFarm(1))
  farm.players = uids.map((u, i) => ({
    id: pkey(i + 1),
    name: u,
    inventory: Array.from({ length: 24 }, () => null),
    selectedSlot: 0,
    energy: 50,
    today: zeroTally(),
    thisSeason: zeroTally(),
    casts: 0,
    thisYear: zeroTally(),
    coat: 'own',
  }))
  const members: WorldDoc['members'] = {}
  uids.forEach((u, i) => {
    members[u] = { playerId: pkey(i + 1), name: u }
  })
  return {
    id: `${uids[0] ?? ''}-0`,
    kind: 'coop',
    name: 'W',
    ownerUid: uids[0] ?? '',
    memberUids: uids,
    members,
    rev: 4,
    writer: 'w',
    updatedAt: 1,
    save: save ?? JSON.stringify(farm),
  }
}

describe('removeMemberFromDoc (accounts rule 8)', () => {
  it('removes a member and the record, and keeps the owner', () => {
    const next = removeMemberFromDoc(doc(['a', 'b', 'c']), 'b')
    expect(next?.memberUids).toEqual(['a', 'c'])
    expect(next?.members.b).toBeUndefined()
    expect(next?.ownerUid).toBe('a')
    const ids = (JSON.parse(next?.save ?? '') as { players: { id: string }[] }).players.map((p) => p.id)
    expect(ids).toEqual([pkey(1), pkey(3)])
  })

  it('hands an owner over to the earliest other member', () => {
    const next = removeMemberFromDoc(doc(['a', 'b', 'c']), 'a')
    expect(next?.ownerUid).toBe('b')
    expect(next?.memberUids).toEqual(['b', 'c'])
  })

  it('returns null when nobody is left, and the same doc for a stranger', () => {
    expect(removeMemberFromDoc(doc(['a']), 'a')).toBeNull()
    const d = doc(['a', 'b'])
    expect(removeMemberFromDoc(d, 'zed')).toBe(d)
  })

  it('leaves save text it cannot read alone, byte for byte', () => {
    const broken = '{"version":1,"seed'
    expect(removeMemberFromDoc(doc(['a', 'b'], broken), 'b')?.save).toBe(broken)
    const newer = JSON.stringify({ version: 999, players: [{ id: pkey(2) }] })
    expect(removeMemberFromDoc(doc(['a', 'b'], newer), 'b')?.save).toBe(newer)
  })
})
