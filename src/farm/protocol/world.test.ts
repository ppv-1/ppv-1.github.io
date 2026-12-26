import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SAVE_VERSION, advance, createFarm, fromSave, toSave } from '../engine/index.ts'
import type { FarmSave } from '../engine/index.ts'
import { ACCOUNT_PROTOCOL_VERSION, ERR, MAX_TOKEN_CHARS, MAX_WORLDS_PER_ACCOUNT, PROTOCOL_VERSION } from './constants.ts'
import { isPlayerKey } from './identity.ts'
import { parseCloudMessage, parseCreateOptions, parseEndedMessage, parseJoinOptions } from './messages.ts'
import {
  accountPlayerId,
  isAccountPlayerId,
  isWorldId,
  parseWorldDoc,
  pruneWorldSave,
  readSaveText,
  rekeySave,
  worldIdFor,
  worldSlotIds,
} from './world.ts'

const key = (n: number): string => n.toString(16).padStart(32, '0')

function saveWith(...ids: string[]): FarmSave {
  const state = createFarm(7)
  // Join and leave one by one, so more than four records fit.
  for (const id of ids) {
    advance(state, [{ type: 'join', t: state.time, playerId: id, name: 'P', record: null }], state.time + 10)
    advance(state, [{ type: 'leave', t: state.time, playerId: id }], state.time + 10)
  }
  return toSave(state)
}

describe('account player ids (W-AC-1)', () => {
  it('is stable, a valid player key, tagged, and different per account', async () => {
    const a = await accountPlayerId('uidA')
    expect(await accountPlayerId('uidA')).toBe(a)
    expect(isPlayerKey(a)).toBe(true)
    expect(isAccountPlayerId(a)).toBe(true)
    expect(await accountPlayerId('uidB')).not.toBe(a)
  })

  it('never matches a key a browser makes', () => {
    for (let i = 0; i < 2000; i++) expect(isAccountPlayerId(crypto.randomUUID().replace(/-/g, ''))).toBe(false)
  })
})

describe('account options (W-AC-2)', () => {
  it('refuses an account player id without a token', async () => {
    const playerId = await accountPlayerId('uidA')
    const base = { v: PROTOCOL_VERSION, playerId, name: 'Ada' }
    expect(parseJoinOptions(base)).toBe(ERR.auth)
    expect(parseCreateOptions({ ...base, save: null })).toBe(ERR.auth)
    expect(parseJoinOptions({ ...base, token: 't' })).toBe(ERR.auth)
  })

  it('needs a usable token at the account version', () => {
    const base = { v: ACCOUNT_PROTOCOL_VERSION, playerId: key(1), name: 'Ada' }
    expect(parseJoinOptions(base)).toBe(ERR.version)
    for (const token of ['', 5, null, 'x'.repeat(MAX_TOKEN_CHARS + 1)]) expect(parseJoinOptions({ ...base, token })).toBe(ERR.auth)
    expect(parseJoinOptions({ ...base, token: 'tok' })).toEqual({ ...base, token: 'tok' })
  })

  it('takes a world choice and never a save', () => {
    const base = { v: ACCOUNT_PROTOCOL_VERSION, playerId: key(1), name: 'Ada', token: 'tok', save: null }
    expect(parseCreateOptions({ ...base, world: { open: 'uid-3' } })).toEqual({ ...base, world: { open: 'uid-3' } })
    const fresh = { settings: { ...DEFAULT_SETTINGS }, startingGold: 500 }
    const created = { ...base, ...fresh, world: { create: 'Our farm', key: key(5) } }
    expect(parseCreateOptions({ ...base, ...fresh, world: { create: '  Our\n farm ', key: key(5) } })).toEqual(created)
    for (const world of [undefined, null, {}, { open: 'x' }, { open: 'a/b-1' }, { create: ' ', key: key(5) }, { create: 'a' }, { create: 'a', key: 'x' }, { open: 'uid-3', create: 'a' }]) {
      expect(parseCreateOptions({ ...base, ...fresh, world })).toBe(ERR.badOptions)
    }
    // AL-AC-36: creating needs listed settings and starting gold; opening ignores them.
    expect(parseCreateOptions({ ...created, settings: undefined })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...created, settings: { ...DEFAULT_SETTINGS, seasonDays: 8 } })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...created, startingGold: undefined })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...created, startingGold: 200 })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...base, ...fresh, world: { open: 'uid-3' } })).toEqual({ ...base, world: { open: 'uid-3' } })
    expect(parseCreateOptions({ ...base, settings: 'junk', world: { open: 'uid-3' } })).toEqual({ ...base, world: { open: 'uid-3' } })
    expect(parseCreateOptions({ ...base, world: { open: 'uid-3' }, save: saveWith(key(1)) })).toBe(ERR.badOptions)
  })

  it('reads cloud and worldLost messages', () => {
    expect(parseCloudMessage({ state: 'saved', at: 5 })).toEqual({ state: 'saved', at: 5 })
    expect(parseCloudMessage({ state: 'saving', at: null })).toEqual({ state: 'saving', at: null })
    for (const bad of [null, {}, { state: 'x', at: 1 }, { state: 'saved' }]) expect(parseCloudMessage(bad)).toBeNull()
    expect(parseEndedMessage({ reason: 'worldLost' })).toEqual({ reason: 'worldLost' })
  })
})

describe('world ids (W-AC-3)', () => {
  it('gives each account its fixed slots', () => {
    const ids = worldSlotIds('uidA')
    expect(new Set(ids).size).toBe(MAX_WORLDS_PER_ACCOUNT)
    expect(ids.every(isWorldId)).toBe(true)
    expect(() => worldIdFor('uidA', MAX_WORLDS_PER_ACCOUNT)).toThrow(RangeError)
    for (const bad of ['', 'uid', 'uid-', 'uid-12a', '../x-1', 7]) expect(isWorldId(bad)).toBe(false)
  })
})

describe('save helpers (W-AC-4)', () => {
  it('reads ok, corrupt and newer text', () => {
    const save = saveWith(key(1))
    expect(readSaveText(JSON.stringify(save))).toMatchObject({ kind: 'ok', save })
    expect(readSaveText('{')).toEqual({ kind: 'corrupt' })
    expect(readSaveText('{}')).toEqual({ kind: 'corrupt' })
    expect(readSaveText(JSON.stringify({ ...save, version: SAVE_VERSION + 1 }))).toEqual({ kind: 'newer', version: SAVE_VERSION + 1 })
  })

  it('moves the local record to the account and keeps the others', async () => {
    const id = await accountPlayerId('uidA')
    const save = saveWith(key(1), key(2), id)
    const mine = save.players.find((r) => r.id === key(1))
    if (mine === undefined) throw new Error('no record')
    mine.inventory[10] = { item: 'sunpod', count: 3 }
    const before = structuredClone(save)
    const out = rekeySave(save, key(1), id)
    expect(save).toEqual(before)
    expect(out.players).toHaveLength(2)
    expect(out.players.find((r) => r.id === id)?.inventory[10]).toEqual({ item: 'sunpod', count: 3 })
    const state = fromSave(out)
    expect(state === null ? null : toSave(state)).toEqual(out)
    expect(rekeySave(save, key(9), id)).toEqual(save)
  })

  it('keeps every member past the 8-record limit and the newest guests', () => {
    const members = Array.from({ length: 12 }, (_, i) => key(i + 1))
    const guests = Array.from({ length: 6 }, (_, i) => key(i + 100))
    const save = saveWith(...members, ...guests)
    const out = pruneWorldSave(save, new Set(members), [...guests].reverse(), 4)
    expect(out.players.map((r) => r.id)).toEqual([...members, ...guests.slice(2)])
    expect(fromSave(out)).not.toBeNull()
  })
})

describe('parseWorldDoc (W-AC-3)', () => {
  const doc = {
    kind: 'coop',
    name: 'Farm',
    ownerUid: 'u1',
    memberUids: ['u1', 'u2'],
    members: { u1: { playerId: key(1), name: 'A' }, u2: { playerId: key(2), name: 'B' } },
    rev: 3,
    writer: 'w',
    updatedAt: 10,
    save: '{"version":9}',
  }

  it('keeps an unreadable save as it is and refuses wrong shapes', () => {
    expect(parseWorldDoc('u1-0', { ...doc, live: { holder: 'h', until: 1 } })).toEqual({ id: 'u1-0', ...doc })
    const bad = [
      null,
      { ...doc, kind: 'x' },
      { ...doc, rev: 0 },
      { ...doc, memberUids: ['u2'] },
      { ...doc, memberUids: ['u1', 'u1'] },
      { ...doc, ownerUid: 'u9' },
      { ...doc, save: 5 },
      { ...doc, name: '' },
    ]
    for (const v of bad) expect(parseWorldDoc('u1-0', v)).toBeNull()
  })
})
