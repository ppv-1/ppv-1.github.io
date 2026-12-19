import { describe, expect, it } from 'vitest'
import { MAX_SEQ, ERR, MAX_SAVE_CHARS, PROTOCOL_VERSION } from './constants.ts'
import {
  parseActMessage,
  parseCreateOptions,
  parseEndedMessage,
  parseEventsMessage,
  parseJoinOptions,
  parseSnapshotMessage,
  pruneSave,
  toIntent,
} from './messages.ts'
import { fromSave, isIntent, toSave } from '../engine/index.ts'
import type { FarmSave, GameEvent } from '../engine/index.ts'
import { addAbsent, addPlayer, makeState, setPlot } from '../engine/test-helpers.ts'

const KEY = '0123456789abcdef0123456789abcdef'

function validSave(): FarmSave {
  const s = makeState({ gold: 321 })
  addPlayer(s, KEY, { name: 'Ada' })
  addAbsent(s, 'b'.repeat(32), { name: 'Bo' })
  setPlot(s, 4, 6, { watered: true, crop: null })
  return toSave(s)
}

describe('parseCreateOptions and parseJoinOptions (N-AC-4)', () => {
  const base = { v: PROTOCOL_VERSION, playerId: KEY, name: '  Ada\n  Lovelace ' }

  it('N-AC-4 returns version for v 0 and 2', () => {
    for (const v of [0, 2]) {
      expect(parseJoinOptions({ ...base, v })).toBe(ERR.version)
      expect(parseCreateOptions({ ...base, v, save: null })).toBe(ERR.version)
    }
  })

  it('N-AC-4 returns badOptions for a non-object, a bad key and an empty or whitespace name', () => {
    for (const bad of [null, 'x', 7, [], undefined]) {
      expect(parseJoinOptions(bad)).toBe(ERR.badOptions)
      expect(parseCreateOptions(bad)).toBe(ERR.badOptions)
    }
    for (const playerId of ['ABC', KEY.toUpperCase(), KEY + '0', 5]) {
      expect(parseJoinOptions({ ...base, playerId })).toBe(ERR.badOptions)
      expect(parseCreateOptions({ ...base, playerId, save: null })).toBe(ERR.badOptions)
    }
    for (const name of ['', '   ', 3]) {
      expect(parseJoinOptions({ ...base, name })).toBe(ERR.badOptions)
      expect(parseCreateOptions({ ...base, name, save: null })).toBe(ERR.badOptions)
    }
  })

  it('N-AC-4 checks version before the key', () => {
    expect(parseJoinOptions({ v: 2, playerId: 'bad', name: '' })).toBe(ERR.version)
  })

  it('N-AC-4 returns badSave for a refused save and one over MAX_SAVE_CHARS', () => {
    expect(parseCreateOptions({ ...base, save: { ...validSave(), gold: -1 } })).toBe(ERR.badSave)
    expect(parseCreateOptions({ ...base, save: 'nope' })).toBe(ERR.badSave)
    expect(parseCreateOptions({ ...base })).toBe(ERR.badSave)
    const big = { ...validSave(), pad: 'x'.repeat(MAX_SAVE_CHARS) }
    expect(fromSave(big)).not.toBeNull()
    expect(parseCreateOptions({ ...base, save: big })).toBe(ERR.badSave)
  })

  it('N-AC-4 a valid one returns fresh options with the cleaned name', () => {
    const save = validSave()
    const created = parseCreateOptions({ ...base, save, extra: 1 })
    expect(created).toEqual({ v: PROTOCOL_VERSION, playerId: KEY, name: 'Ada Lovelace', save })
    if (typeof created === 'number' || created.save === null) throw new Error('expected options')
    expect(created.save).not.toBe(save)
    expect(parseCreateOptions({ ...base, save: null })).toEqual({ v: 5, playerId: KEY, name: 'Ada Lovelace', save: null })
    expect(parseJoinOptions({ ...base, save, extra: 1 })).toEqual({ v: 5, playerId: KEY, name: 'Ada Lovelace' })
  })
})

const ACTIONS = [
  { type: 'move', run: true, dx: -1, dy: 1 },
  { type: 'selectSlot', slot: 7 },
  { type: 'moveItem', from: 0, to: 23 },
  { type: 'useItem', tx: 39, ty: 27 },
  { type: 'harvest', tx: 0, ty: 0 },
  { type: 'buy', item: 'brindlehuskSeed', count: 99 },
  { type: 'ship', slot: 23, count: 1 },
  { type: 'sleep' },
  { type: 'wake' },
] as const

describe('parseActMessage (N-AC-5)', () => {
  it('N-AC-5 accepts one example of each of the 9 action types', () => {
    for (const action of ACTIONS) {
      expect(parseActMessage({ seq: 1, action })).toEqual({ seq: 1, action })
    }
  })

  it('N-AC-5 rejects join, leave and unknown types', () => {
    expect(parseActMessage({ seq: 1, action: { type: 'join', name: 'a', record: null } })).toBeNull()
    expect(parseActMessage({ seq: 1, action: { type: 'leave' } })).toBeNull()
    expect(parseActMessage({ seq: 1, action: { type: 'fly' } })).toBeNull()
    expect(parseActMessage({ seq: 1, action: null })).toBeNull()
    expect(parseActMessage({ seq: 1 })).toBeNull()
    expect(parseActMessage(null)).toBeNull()
    expect(parseActMessage([1])).toBeNull()
  })

  it('N-AC-5 rejects seq 0, MAX_SEQ + 1, 1.5 and non-numbers; accepts MAX_SEQ', () => {
    const action = { type: 'sleep' }
    for (const seq of [0, -1, MAX_SEQ + 1, 1.5, '1', NaN, Infinity]) {
      expect(parseActMessage({ seq, action })).toBeNull()
    }
    expect(parseActMessage({ seq: MAX_SEQ, action })).toEqual({ seq: MAX_SEQ, action })
  })

  it('N-AC-5 rejects each out-of-range or non-integer field', () => {
    const bad: unknown[] = [
      { type: 'move', run: false, dx: 2, dy: 0 },
      { type: 'move', run: false, dx: 0, dy: -2 },
      { type: 'move', run: false, dx: 0.5, dy: 0 },
      { type: 'move', run: false, dx: 0 },
      { type: 'move', dx: 0, dy: 1 },
      { type: 'move', run: 1, dx: 0, dy: 1 },
      { type: 'selectSlot', slot: 8 },
      { type: 'selectSlot', slot: -1 },
      { type: 'selectSlot', slot: 1.5 },
      { type: 'moveItem', from: 24, to: 0 },
      { type: 'moveItem', from: 0, to: -1 },
      { type: 'moveItem', from: 0, to: '1' },
      { type: 'useItem', tx: 40, ty: 0 },
      { type: 'useItem', tx: 0, ty: 28 },
      { type: 'useItem', tx: -1, ty: 0 },
      { type: 'harvest', tx: 1.5, ty: 0 },
      { type: 'harvest', tx: 0, ty: 28 },
      { type: 'buy', item: 'hoe', count: 1 },
      { type: 'buy', item: 'dewbulb', count: 1 },
      { type: 'buy', item: 'dewbulbSeed', count: 0 },
      { type: 'buy', item: 'dewbulbSeed', count: 100 },
      { type: 'buy', item: 'dewbulbSeed', count: 2.5 },
      { type: 'ship', slot: 24, count: 1 },
      { type: 'ship', slot: 0, count: 0 },
      { type: 'ship', slot: 0, count: 100 },
      { type: 'ship', slot: 0.5, count: 1 },
    ]
    for (const action of bad) expect(parseActMessage({ seq: 1, action }), JSON.stringify(action)).toBeNull()
  })

  it('N-AC-5 strips t, playerId and extra fields into a fresh object', () => {
    const action = { type: 'useItem', tx: 3, ty: 4, t: 99, playerId: 'evil', extra: true }
    const msg = { seq: 5, action, t: 1, playerId: 'evil', more: 2 }
    const parsed = parseActMessage(msg)
    expect(parsed).toEqual({ seq: 5, action: { type: 'useItem', tx: 3, ty: 4 } })
    expect(parsed?.action).not.toBe(action)
    expect(Object.keys(parsed?.action ?? {})).toEqual(['type', 'tx', 'ty'])
  })
})

describe('toIntent (N-AC-6)', () => {
  it('N-AC-6 toIntent of every parsed action passes isIntent', () => {
    for (const raw of ACTIONS) {
      const parsed = parseActMessage({ seq: 1, action: raw })
      if (parsed === null) throw new Error(`refused ${raw.type}`)
      const intent = toIntent(parsed.action, KEY, 1230)
      expect(isIntent(intent)).toBe(true)
      expect(intent).toMatchObject({ ...raw, t: 1230, playerId: KEY })
    }
  })
})

describe('pruneSave (N-AC-8)', () => {
  function bigSave(): FarmSave {
    const s = makeState()
    for (const c of 'abcdefghijkl') addAbsent(s, c.repeat(32), { name: c })
    return toSave(s)
  }

  it('N-AC-8 keeps the first max keys of keep, in the save id order, and passes fromSave', () => {
    const save = bigSave()
    const before = JSON.stringify(save)
    const keep = ['k', 'c', 'h', 'a', 'l', 'b', 'j', 'e', 'd', 'f'].map((c) => c.repeat(32))
    const pruned = pruneSave(save, keep, 8)
    expect(pruned.players.map((r) => r.id[0])).toEqual(['a', 'b', 'c', 'e', 'h', 'j', 'k', 'l'])
    expect(fromSave(pruned)).not.toBeNull()
    expect(JSON.stringify(save)).toBe(before)
    expect(pruned.players[0]).not.toBe(save.players[0])
  })

  it('N-AC-8 keeps the farm fields and ignores keep ids not in the save', () => {
    const save = validSave()
    const pruned = pruneSave(save, ['z'.repeat(32), KEY], 8)
    expect(pruned).toEqual({ ...save, players: save.players.filter((r) => r.id === KEY) })
    expect(pruned.plots).not.toBe(save.plots)
  })
})

describe('server message validators (N-AC-9)', () => {
  const events: GameEvent[] = [
    { type: 'playerJoined', t: 0, playerId: KEY, name: 'Ada', restored: false },
    { type: 'tilled', t: 10, playerId: KEY, tx: 4, ty: 6 },
    { type: 'harvested', t: 10, playerId: KEY, tx: 4, ty: 6, crop: 'sunpod', count: 2, bonus: true, regrows: false },
    { type: 'bought', t: 10, playerId: KEY, item: 'sunpodSeed', count: 3, cost: 60 },
    {
      type: 'dayEnded',
      t: 20,
      earnings: 40,
      breakdown: [{ item: 'dewbulb', count: 2, gold: 40 }],
      passedOut: [KEY],
      forced: true,
      year: 1,
      season: 'summer',
      day: 1,
    },
    { type: 'withered', t: 20, tiles: [1, 2] },
    { type: 'rejected', t: 30, playerId: KEY, intent: 'useItem', reason: 'outOfReach' },
  ]

  it('N-AC-9 parseEventsMessage accepts a valid message and drops extra fields', () => {
    const withExtra = events.map((e) => ({ ...e, junk: 1 }))
    expect(parseEventsMessage({ t: 30, events: withExtra, x: 1 })).toEqual({ t: 30, events })
    expect(parseEventsMessage({ t: 0, events: [] })).toEqual({ t: 0, events: [] })
  })

  it('N-AC-9 parseEventsMessage rejects wrong shapes', () => {
    const bad: unknown[] = [
      null,
      [],
      { events: [] },
      { t: 1.5, events: [] },
      { t: -1, events: [] },
      { t: 1, events: {} },
      { t: 1, events: [null] },
      { t: 1, events: [{ type: 'nope', t: 0 }] },
      { t: 1, events: [{ type: 'playerLeft' }] },
      { t: 1, events: [{ type: 'playerLeft', t: 0 }] },
      { t: 1, events: [{ type: 'tilled', t: 0, playerId: KEY, tx: '4', ty: 6 }] },
      { t: 1, events: [{ type: 'planted', t: 0, playerId: KEY, tx: 4, ty: 6, crop: 'weed' }] },
      { t: 1, events: [{ type: 'rejected', t: 0, playerId: KEY, intent: 'useItem', reason: 'because' }] },
      { t: 1, events: [{ type: 'withered', t: 0, tiles: [1.5] }] },
      { t: 1, events: [{ ...events[4], breakdown: [{ item: 'dewbulb', count: 1 }] }] },
      { t: 1, events: [{ type: 'toString', t: 0 }] },
    ]
    for (const v of bad) expect(parseEventsMessage(v), JSON.stringify(v)).toBeNull()
  })

  it('N-AC-9 parseSnapshotMessage accepts a valid save and rejects wrong shapes', () => {
    const save = validSave()
    expect(parseSnapshotMessage({ reason: 'dayEnd', save, extra: 1 })).toEqual({ reason: 'dayEnd', save })
    for (const reason of ['interval', 'request', 'reconnect']) {
      expect(parseSnapshotMessage({ reason, save })?.reason).toBe(reason)
    }
    expect(parseSnapshotMessage(null)).toBeNull()
    expect(parseSnapshotMessage({ reason: 'later', save })).toBeNull()
    expect(parseSnapshotMessage({ reason: 'dayEnd' })).toBeNull()
    expect(parseSnapshotMessage({ reason: 'dayEnd', save: { ...save, version: 2 } })).toBeNull()
  })

  it('N-AC-9 parseEndedMessage accepts the two reasons and rejects wrong shapes', () => {
    expect(parseEndedMessage({ reason: 'hostLeft', x: 1 })).toEqual({ reason: 'hostLeft' })
    expect(parseEndedMessage({ reason: 'serverError' })).toEqual({ reason: 'serverError' })
    for (const v of [null, 'hostLeft', {}, { reason: 'bored' }, [{ reason: 'hostLeft' }]]) {
      expect(parseEndedMessage(v)).toBeNull()
    }
  })
})
