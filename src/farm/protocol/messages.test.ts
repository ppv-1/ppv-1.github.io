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
import { CHEST_SLOTS, COAT_COLOURS, DEFAULT_SETTINGS, HOUSE_COLOURS, INVENTORY_SLOTS, ITEM_NAMES, isMachineId, isStockItemId, MAP_H, MAP_W, MAX_TALLY, SAVE_VERSION, cropDef, fromSave, isIntent, toSave } from '../engine/index.ts'
import type { FarmSave, GameEvent } from '../engine/index.ts'
import { addAbsent, addPlayer, makeState, setCrop, setPlot, setSlot } from '../engine/test-helpers.ts'

const KEY = '0123456789abcdef0123456789abcdef'
const NEW_FARM = { settings: { ...DEFAULT_SETTINGS }, startingGold: 150 }

function validSave(): FarmSave {
  const s = makeState({ gold: 321 })
  addPlayer(s, KEY, { name: 'Ada' })
  addAbsent(s, 'b'.repeat(32), { name: 'Bo' })
  setPlot(s, 4, 6, { watered: true, crop: null })
  return toSave(s)
}

describe('parseCreateOptions and parseJoinOptions (N-AC-4)', () => {
  const base = { v: PROTOCOL_VERSION, playerId: KEY, name: '  Ada\n  Lovelace ' }

  it('N-AC-4 returns version for v 0, 2, 3 and 4', () => {
    for (const v of [0, 2, 3, 4]) {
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
      expect(parseCreateOptions({ ...base, playerId, save: null, ...NEW_FARM })).toBe(ERR.badOptions)
    }
    for (const name of ['', '   ', 3]) {
      expect(parseJoinOptions({ ...base, name })).toBe(ERR.badOptions)
      expect(parseCreateOptions({ ...base, name, save: null, ...NEW_FARM })).toBe(ERR.badOptions)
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
    expect(parseCreateOptions({ ...base, save: null, ...NEW_FARM })).toEqual({ v: PROTOCOL_VERSION, playerId: KEY, name: 'Ada Lovelace', save: null, ...NEW_FARM })
    expect(parseJoinOptions({ ...base, save, extra: 1 })).toEqual({ v: PROTOCOL_VERSION, playerId: KEY, name: 'Ada Lovelace' })
  })

  it('CL-AC-39 a mark under a plot is dropped from a client save, a cleared one is kept (clearing.md rule 11.4d)', () => {
    const save = validSave()
    const tile = Object.keys(save.plots)[0] ?? ''
    const sent = { ...save, objects: { [tile]: { kind: 'log', hp: 3 } } }
    expect(parseCreateOptions({ ...base, save: sent })).toMatchObject({ save: { objects: {} } })
    expect(parseSnapshotMessage({ reason: 'dayEnd', save: sent })?.save.objects).toEqual({})
    const cleared = { ...save, objects: { [tile]: null } }
    expect(parseCreateOptions({ ...base, save: cleared })).toMatchObject({ save: { objects: { [tile]: null } } })
  })

  it('AL-AC-36 a new farm needs listed settings and starting gold; with a save they are ignored', () => {
    const fresh = parseCreateOptions({ ...base, save: null, settings: { ...DEFAULT_SETTINGS, junk: 1 }, startingGold: 1500 })
    expect(fresh).toEqual({ v: PROTOCOL_VERSION, playerId: KEY, name: 'Ada Lovelace', save: null, settings: DEFAULT_SETTINGS, startingGold: 1500 })
    const none = { ...base, save: null }
    expect(parseCreateOptions(none)).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...none, settings: DEFAULT_SETTINGS })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...none, startingGold: 150 })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...none, ...NEW_FARM, startingGold: 151 })).toBe(ERR.badOptions)
    expect(parseCreateOptions({ ...none, ...NEW_FARM, startingGold: '150' })).toBe(ERR.badOptions)
    for (const settings of [null, 5, [], { ...DEFAULT_SETTINGS, energy: 120 }, { ...DEFAULT_SETTINGS, weather: undefined }]) {
      expect(parseCreateOptions({ ...none, settings, startingGold: 150 }), JSON.stringify(settings)).toBe(ERR.badOptions)
    }
    // Every listed starting gold is taken.
    for (const startingGold of [150, 500, 1500]) expect(parseCreateOptions({ ...none, ...NEW_FARM, startingGold })).toMatchObject({ startingGold })
    // A save wins: the extras are neither checked nor kept.
    const withSave = parseCreateOptions({ ...base, save: validSave(), settings: 'junk', startingGold: -1 })
    expect(withSave).toEqual({ v: PROTOCOL_VERSION, playerId: KEY, name: 'Ada Lovelace', save: validSave() })
  })
})

const ACTIONS = [
  { type: 'move', run: true, dx: -1, dy: 1 },
  { type: 'selectSlot', slot: 7 },
  { type: 'moveItem', from: 0, to: 23 },
  { type: 'useItem', tx: MAP_W - 1, ty: MAP_H - 1 },
  { type: 'harvest', tx: 0, ty: 0 },
  { type: 'buy', item: 'brindlehuskSeed', count: 99 },
  { type: 'ship', slot: 23, count: 1 },
  { type: 'sleep' },
  { type: 'wake' },
  { type: 'buy', item: 'channel', count: 1 },
  { type: 'buy', item: 'gildplumSeed', count: 1 },
  { type: 'buy', item: 'chest', count: 1 },
  { type: 'deliver', order: 4, slot: 23, count: 99 },
  { type: 'deliver', order: 0, slot: 0, count: 1 },
  { type: 'upgrade', line: 'sluice', level: 3 },
  { type: 'buyPack', size: 3 },
  { type: 'buyPack', size: 10 },
  { type: 'ping', kind: 'look', tx: MAP_W - 1, ty: MAP_H - 1 },
  { type: 'ping', kind: 'cheer', tx: 0, ty: 0 },
  { type: 'store', to: 'chest', tx: MAP_W - 1, ty: MAP_H - 1, slot: INVENTORY_SLOTS - 1, item: 'hushcap', count: 99 },
  { type: 'store', to: 'bag', tx: 0, ty: 0, slot: CHEST_SLOTS - 1, item: 'wood', count: 1 },
  { type: 'sortBag' },
  { type: 'tend', tx: 0, ty: 0 },
  { type: 'tend', tx: MAP_W - 1, ty: MAP_H - 1 },
  { type: 'buy', item: 'pen', count: 1 },
  { type: 'buy', item: 'paver', count: 99 },
  { type: 'upgrade', line: 'rubblemaul', level: 3 },
  { type: 'cast', tx: 0, ty: 0 },
  { type: 'cast', tx: MAP_W - 1, ty: MAP_H - 1 },
  { type: 'reel', hits: 0 },
  { type: 'reel', hits: 3 },
  { type: 'buy', item: 'withyRod', count: 1 },
  { type: 'buy', item: 'emberBox', count: 99 },
  ...HOUSE_COLOURS.map((colour) => ({ type: 'paintHouse', colour }) as const),
  ...COAT_COLOURS.map((colour) => ({ type: 'wearCoat', colour }) as const),
] as const

describe('parseActMessage (N-AC-5)', () => {
  it('N-AC-5, CL-AC-41 accepts the limits of each action case', () => {
    for (const action of ACTIONS) {
      expect(parseActMessage({ seq: 1, action })).toEqual({ seq: 1, action })
    }
  })

  it('N-AC-37 keeps the tile of a move, drops it elsewhere, and refuses one off the map', () => {
    const action = { type: 'move', run: false, dx: 0, dy: 0 }
    for (const tile of [0, MAP_W * MAP_H - 1]) expect(parseActMessage({ seq: 1, action, tile })).toEqual({ seq: 1, action, tile })
    for (const tile of [-1, MAP_W * MAP_H, 1.5, '1', null, NaN]) expect(parseActMessage({ seq: 1, action, tile })).toBeNull()
    expect(parseActMessage({ seq: 1, action: { type: 'sleep' }, tile: 1 })).toEqual({ seq: 1, action: { type: 'sleep' } })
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
      { type: 'useItem', tx: MAP_W, ty: 0 },
      { type: 'useItem', tx: 0, ty: MAP_H },
      { type: 'useItem', tx: -1, ty: 0 },
      { type: 'harvest', tx: 1.5, ty: 0 },
      { type: 'harvest', tx: 0, ty: MAP_H },
      { type: 'buy', item: 'hoe', count: 1 },
      { type: 'buy', item: 'dewbulb', count: 1 },
      { type: 'buy', item: 'dewbulbSeed', count: 0 },
      { type: 'buy', item: 'dewbulbSeed', count: 100 },
      { type: 'buy', item: 'dewbulbSeed', count: 2.5 },
      { type: 'ship', slot: 24, count: 1 },
      { type: 'ship', slot: 0, count: 0 },
      { type: 'ship', slot: 0, count: 100 },
      { type: 'ship', slot: 0.5, count: 1 },
      { type: 'deliver', order: 5, slot: 0, count: 1 },
      { type: 'deliver', order: -1, slot: 0, count: 1 },
      { type: 'deliver', order: 0.5, slot: 0, count: 1 },
      { type: 'deliver', order: 0, slot: 24, count: 1 },
      { type: 'deliver', order: 0, slot: 0, count: 0 },
      { type: 'deliver', order: 0, slot: 0, count: 100 },
      { type: 'deliver', slot: 0, count: 1 },
      { type: 'upgrade', line: 'plough', level: 2 },
      { type: 'upgrade', line: 1, level: 2 },
      { type: 'upgrade', level: 2 },
      { type: 'upgrade', line: 'hoe' },
      { type: 'upgrade', line: 'hoe', level: 1 },
      { type: 'upgrade', line: 'hoe', level: 4 },
      { type: 'buyPack', size: 4 },
      { type: 'buyPack', size: '3' },
      { type: 'buyPack', size: 0 },
      { type: 'buyPack' },
      { type: 'ping', kind: 'shout', tx: 0, ty: 0 },
      { type: 'ping', kind: 'look', tx: MAP_W, ty: 0 },
      { type: 'ping', kind: 'look', tx: 0, ty: MAP_H },
      { type: 'ping', kind: 'look', tx: -1, ty: 0 },
      { type: 'ping', kind: 'look', tx: 0.5, ty: 0 },
      { type: 'ping', tx: 0, ty: 0 },
      { type: 'buy', item: 'channelSeed', count: 1 },
      { type: 'buy', item: 'quibbinEgg', count: 1 },
      { type: 'buy', item: 'veilpear', count: 1 },
      { type: 'tend', tx: MAP_W, ty: 0 },
      { type: 'tend', tx: 0, ty: MAP_H },
      { type: 'tend', tx: -1, ty: 0 },
      { type: 'tend', tx: 0, ty: -1 },
      { type: 'tend', tx: 0.5, ty: 0 },
      { type: 'tend', tx: 0 },
      { type: 'cast', tx: MAP_W, ty: 0 },
      { type: 'cast', tx: 0, ty: MAP_H },
      { type: 'cast', tx: -1, ty: 0 },
      { type: 'cast', tx: 0, ty: -1 },
      { type: 'cast', tx: 0.5, ty: 0 },
      { type: 'cast', tx: 0 },
      { type: 'reel', hits: 4 },
      { type: 'reel', hits: -1 },
      { type: 'reel', hits: 1.5 },
      { type: 'reel', hits: '3' },
      { type: 'reel' },
      { type: 'buy', item: 'siltwink', count: 1 },
      { type: 'buy', item: 'dewbulbCordial', count: 1 },
      { type: 'paintHouse', colour: 'rust' },
      { type: 'paintHouse', colour: 1 },
      { type: 'paintHouse', colour: ['pond'] },
      { type: 'paintHouse' },
      { type: 'wearCoat', colour: 'pond' },
      { type: 'wearCoat', colour: 'toString' },
      { type: 'wearCoat' },
    ]
    for (const action of bad) expect(parseActMessage({ seq: 1, action }), JSON.stringify(action)).toBeNull()
  })

  it('CL-AC-41 store refuses one step past each limit, and a missing field', () => {
    const good = { type: 'store', to: 'chest', tx: 1, ty: 1, slot: 0, item: 'wood', count: 1 }
    expect(parseActMessage({ seq: 1, action: good })).not.toBeNull()
    const past: Record<string, unknown[]> = {
      to: ['bin', 0, ['chest']],
      tx: [-1, MAP_W, 0.5, '1'],
      ty: [-1, MAP_H, 0.5],
      slot: [-1, INVENTORY_SLOTS, 1.5],
      item: ['gold', '', null, 30],
      count: [0, 100, 1.5],
    }
    for (const [key, values] of Object.entries(past)) {
      for (const value of [undefined, ...values]) {
        expect(parseActMessage({ seq: 1, action: { ...good, [key]: value } }), `${key} ${String(value)}`).toBeNull()
      }
    }
    expect(parseActMessage({ seq: 1, action: { ...good, to: 'bag', slot: CHEST_SLOTS } })).toBeNull()
  })

  it('CL-AC-41 every item id may be named; the engine refuses tools and pack or wild seeds with its own reasons', () => {
    for (const item of Object.keys(ITEM_NAMES)) {
      expect(parseActMessage({ seq: 1, action: { type: 'store', to: 'chest', tx: 1, ty: 1, slot: 0, item, count: 1 } }), item).not.toBeNull()
    }
    expect(parseActMessage({ seq: 1, action: { type: 'buy', item: 'larkspindleSeed', count: 1 } })).not.toBeNull()
    for (const item of Object.keys(ITEM_NAMES).filter((id) => isStockItemId(id) || isMachineId(id))) expect(parseActMessage({ seq: 1, action: { type: 'buy', item, count: 1 } }), item).not.toBeNull()
    for (const item of ['wood', 'tanglehook', 'larkspindle']) expect(parseActMessage({ seq: 1, action: { type: 'buy', item, count: 1 } })).toBeNull()
  })

  it('N-AC-5 strips t, playerId and extra fields into a fresh object', () => {
    const action = { type: 'useItem', tx: 3, ty: 4, t: 99, playerId: 'evil', extra: true }
    const msg = { seq: 5, action, t: 1, playerId: 'evil', more: 2 }
    const parsed = parseActMessage(msg)
    expect(parsed).toEqual({ seq: 5, action: { type: 'useItem', tx: 3, ty: 4 } })
    expect(parsed?.action).not.toBe(action)
    expect(Object.keys(parsed?.action ?? {})).toEqual(['type', 'tx', 'ty'])
  })

  it('AL-AC-20 drops unknown fields of the new actions', () => {
    const extra = { t: 1, playerId: 'evil', more: true }
    expect(parseActMessage({ seq: 1, action: { type: 'deliver', order: 1, slot: 2, count: 3, ...extra } })?.action).toEqual({ type: 'deliver', order: 1, slot: 2, count: 3 })
    expect(parseActMessage({ seq: 1, action: { type: 'upgrade', line: 'hoe', level: 2, ...extra } })?.action).toEqual({ type: 'upgrade', line: 'hoe', level: 2 })
    expect(parseActMessage({ seq: 1, action: { type: 'buyPack', size: 5, ...extra } })?.action).toEqual({ type: 'buyPack', size: 5 })
    expect(parseActMessage({ seq: 1, action: { type: 'ping', kind: 'cheer', tx: 1, ty: 2, ...extra } })?.action).toEqual({ type: 'ping', kind: 'cheer', tx: 1, ty: 2 })
    const store = { type: 'store', to: 'bag', tx: 1, ty: 2, slot: 3, item: 'fibre', count: 4 }
    expect(parseActMessage({ seq: 1, action: { ...store, ...extra } })?.action).toEqual(store)
    expect(parseActMessage({ seq: 1, action: { type: 'sortBag', ...extra } })?.action).toEqual({ type: 'sortBag' })
    expect(parseActMessage({ seq: 1, action: { type: 'wearCoat', colour: 'dusk', ...extra } })?.action).toEqual({ type: 'wearCoat', colour: 'dusk' })
    // A page may not name its catch (pantry.md rule 2.4c).
    expect(parseActMessage({ seq: 1, action: { type: 'reel', hits: 2, fish: 'moonladle', rarity: 'mythic', ...extra } })?.action).toEqual({ type: 'reel', hits: 2 })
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

  it('AL-AC-20 keeps rarity, tallies, channels, orders and settings, and shares nothing with the input', () => {
    const s = makeState({ settings: { orders: 'hard' } })
    const a = addPlayer(s, KEY, { name: 'Ada', today: { earned: 5, harvested: 2 }, thisSeason: { earned: 50 } })
    setSlot(s, KEY, 3, { item: 'dewbulb', count: 2, rarity: 'epic' })
    setCrop(s, 5, 8, { kind: 'dewbulb', days: cropDef('dewbulb').growthDays, rarity: 'rare' })
    s.bin = [{ item: 'dewbulb', count: 1, rarity: 'mythic' }]
    s.channels = [172, 173]
    s.upgrades.hoe = 2
    s.orders = { size: 3, progress: [1, 2, 0, 0, 4], animals: 0, extras: { catch: false, make: false } }
    s.ribbons.winter = 2
    s.packDraws = 7
    s.packBought = true
    expect(a.today.earned).toBe(5)
    const save = toSave(s)
    const pruned = pruneSave(save, [KEY], 8)
    expect(pruned).toEqual(save)
    expect(pruned.settings).not.toBe(save.settings)
    expect(pruned.channels).not.toBe(save.channels)
    expect(pruned.orders.progress).not.toBe(save.orders.progress)
    expect(pruned.players[0]?.inventory[3]).not.toBe(save.players[0]?.inventory[3])
    expect(pruned.bin[0]).not.toBe(save.bin[0])
    expect(fromSave(pruned)).not.toBeNull()
  })
})

describe('server message validators (N-AC-9)', () => {
  const events: GameEvent[] = [
    { type: 'playerJoined', t: 0, playerId: KEY, name: 'Ada', restored: false },
    { type: 'tilled', t: 10, playerId: KEY, tx: 4, ty: 6 },
    { type: 'harvested', t: 10, playerId: KEY, tx: 4, ty: 6, crop: 'sunpod', count: 2, bonus: true, regrows: false, seedBack: false },
    { type: 'harvested', t: 10, playerId: KEY, tx: 4, ty: 6, crop: 'gildplum', count: 4, rarity: 'mythic', bonus: true, regrows: false, seedBack: false },
    { type: 'bought', t: 10, playerId: KEY, item: 'sunpodSeed', count: 3, cost: 60 },
    { type: 'bought', t: 10, playerId: KEY, item: 'channel', count: 3, cost: 90 },
    { type: 'shipped', t: 11, playerId: KEY, item: 'dewbulb', count: 2, rarity: 'epic', value: 200 },
    { type: 'delivered', t: 11, playerId: KEY, order: 4, item: 'echopod', count: 2, value: 80 },
    { type: 'delivered', t: 11, playerId: KEY, order: 1, item: 'dewbulb', count: 1, rarity: 'epic', value: 100 },
    { type: 'orderDone', t: 11, order: 0, reward: 225, ribbon: true },
    { type: 'upgraded', t: 12, playerId: KEY, line: 'wateringCan', level: 3, cost: 2500 },
    { type: 'channelLaid', t: 12, playerId: KEY, tx: 4, ty: 6 },
    { type: 'channelLifted', t: 12, playerId: KEY, tx: 4, ty: 6 },
    { type: 'objectHit', t: 12, playerId: KEY, tx: 4, ty: 6, kind: 'cache', left: 0 },
    { type: 'chestPlaced', t: 12, playerId: KEY, tx: 4, ty: 6 },
    { type: 'chestLifted', t: 12, playerId: KEY, tx: 4, ty: 6 },
    { type: 'stored', t: 12, playerId: KEY, tx: 4, ty: 6, to: 'chest', item: 'wood', count: 99 },
    { type: 'pinged', t: 12, playerId: KEY, kind: 'look', tx: 39, ty: 27 },
    { type: 'packOpened', t: 13, playerId: KEY, size: 3, seeds: ['hastebloomSeed', 'mistcupSeed', 'charmwortSeed'], cost: 150 },
    {
      type: 'dayEnded',
      t: 20,
      earnings: 40,
      breakdown: [{ item: 'dewbulb', count: 2, gold: 40 }, { item: 'rustquince', count: 1, rarity: 'rare', gold: 120 }],
      passedOut: [KEY],
      forced: true,
      year: 1,
      season: 'summer',
      day: 1,
      weather: 'storm',
      paidBack: 150,
      tallies: [{ playerId: KEY, name: 'Ada', earned: MAX_TALLY, tilled: 0, planted: 3, watered: 4, harvested: 5, cleared: 6, tended: 7, collected: 8, fished: 9, made: 10 }],
      seasonTallies: null,
      unfed: 2,
      skillUps: [],
      yearEnd: null,
    },
    {
      type: 'dayEnded',
      t: 20,
      earnings: 0,
      breakdown: [{ item: 'duskgourd', count: 1, rarity: 'legendary', gold: 595 }],
      passedOut: [],
      forced: false,
      year: 1,
      season: 'autumn',
      day: 1,
      weather: 'frost',
      paidBack: 0,
      tallies: [],
      seasonTallies: [{ playerId: KEY, name: 'Ada', earned: 1, tilled: 2, planted: 3, watered: 4, harvested: 5, cleared: 6, tended: 7, collected: 8, fished: 9, made: 10 }],
      unfed: 0,
      skillUps: [{ line: 'field', level: 1 }, { line: 'workshop', level: 4 }, { line: 'workshop', level: 5 }],
      yearEnd: { year: 3, size: 4, progress: [0, 5, MAX_TALLY, 1, 4000], tallies: [{ playerId: KEY, name: 'Ada', earned: 1, tilled: 2, planted: 3, watered: 4, harvested: 5, cleared: 6, tended: 7, collected: 8, fished: 9, made: 10 }] },
    },
    { type: 'goalDone', t: 20, goal: 4, stamps: 9999 },
    { type: 'housePainted', t: 20, playerId: KEY, colour: 'peach' },
    { type: 'withered', t: 20, tiles: [1, 2] },
    { type: 'orderDone', t: 21, order: 5, reward: 75, ribbon: true },
    { type: 'bought', t: 21, playerId: KEY, item: 'pen', count: 1, cost: 400 },
    { type: 'shipped', t: 21, playerId: KEY, item: 'lumbrelCream', count: 2, rarity: 'rare', value: 210 },
    { type: 'placed', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'quibbinCrate' },
    { type: 'lifted', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'railFence' },
    { type: 'fed', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'snowknot', count: 2, servings: 10 },
    { type: 'tended', t: 21, playerId: KEY, tx: 4, ty: 6, species: 'fennock', happiness: 58 },
    { type: 'collected', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'fennockFloss', count: 3, rarity: 'mythic' },
    { type: 'collected', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'veilpear', count: 1 },
    { type: 'composted', t: 21, playerId: KEY, tx: 4, ty: 6, kind: 'quick' },
    { type: 'orderDone', t: 21, order: 7, reward: 240, ribbon: true },
    { type: 'bought', t: 21, playerId: KEY, item: 'withyRod', count: 1, cost: 400 },
    { type: 'bought', t: 21, playerId: KEY, item: 'sunRack', count: 1, cost: 1500 },
    { type: 'shipped', t: 21, playerId: KEY, item: 'siltwinkSmoked', count: 1, rarity: 'rare', value: 36 },
    { type: 'placed', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'pulpPress' },
    { type: 'lifted', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'emberBox' },
    { type: 'collected', t: 21, playerId: KEY, tx: 4, ty: 6, item: 'dewbulbCordial', count: 1, rarity: 'epic' },
    { type: 'lineCast', t: 21, playerId: KEY, tx: 4, ty: 6 },
    { type: 'reeled', t: 21, playerId: KEY, tx: 4, ty: 6, fish: null },
    { type: 'reeled', t: 21, playerId: KEY, tx: 4, ty: 6, fish: 'wickfin' },
    { type: 'reeled', t: 21, playerId: KEY, tx: 4, ty: 6, fish: 'moonladle', rarity: 'mythic' },
    { type: 'machineLoaded', t: 21, playerId: KEY, tx: 4, ty: 6, kind: 'sunRack', item: 'veilpear' },
    { type: 'machineLoaded', t: 21, playerId: KEY, tx: 4, ty: 6, kind: 'emberBox', item: 'siltwink', rarity: 'rare' },
    ...(['alreadyOwned', 'notWater', 'lineOut', 'noLine', 'noBite', 'machineBusy', 'notReady'] as const).map(
      (reason) => ({ type: 'rejected', t: 22, playerId: KEY, intent: reason === 'noBite' ? 'reel' : 'cast', reason }) as const,
    ),
    ...(['limitReached', 'penFull', 'troughFull', 'nothingToTend', 'alreadyComposted'] as const).map(
      (reason) => ({ type: 'rejected', t: 22, playerId: KEY, intent: 'tend', reason }) as const,
    ),
    ...(['paintHouse', 'wearCoat'] as const).map((intent) => ({ type: 'rejected', t: 22, playerId: KEY, intent, reason: 'colourLocked' }) as const),
    { type: 'rejected', t: 30, playerId: KEY, intent: 'useItem', reason: 'outOfReach' },
  ]

  it('N-AC-9 parseEventsMessage accepts a valid message and drops extra fields', () => {
    const withExtra = events.map((e) => ({ ...e, junk: 1 }))
    expect(parseEventsMessage({ t: 30, events: withExtra, x: 1 })).toEqual({ t: 30, events })
    expect(parseEventsMessage({ t: 0, events: [] })).toEqual({ t: 0, events: [] })
  })

  it('N-AC-9 parseEventsMessage rejects wrong shapes', () => {
    const day = events.find((e) => e.type === 'dayEnded')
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
      { t: 1, events: [{ ...day, breakdown: [{ item: 'dewbulb', count: 1 }] }] },
      { t: 1, events: [{ type: 'toString', t: 0 }] },
    ]
    const row = { playerId: KEY, name: 'Ada', earned: 1, tilled: 2, planted: 3, watered: 4, harvested: 5, cleared: 6, tended: 7, collected: 8, fished: 9, made: 10 }
    const year = { year: 3, size: 4, progress: [0, 0, 0, 0, 0], tallies: [row] }
    // A saved world can hold 12 members and 16 more records, and all of them can have a row.
    const rows = (n: number) => ({ t: 1, events: [{ ...day, tallies: Array(n).fill(row) }] })
    expect(parseEventsMessage(rows(28))).not.toBeNull()
    expect(parseEventsMessage(rows(29))).toBeNull()
    const event = (type: string, fields: object) => ({ t: 1, events: [{ type, t: 0, ...fields }] })
    bad.push(
      event('harvested', { playerId: KEY, tx: 4, ty: 6, crop: 'sunpod', count: 1, rarity: 'common', bonus: false, regrows: false, seedBack: false }),
      event('harvested', { playerId: KEY, tx: 4, ty: 6, crop: 'sunpod', count: 1, rarity: 'rarest', bonus: false, regrows: false, seedBack: false }),
      event('shipped', { playerId: KEY, item: 'dewbulb', count: 1, rarity: 3, value: 1 }),
      event('bought', { playerId: KEY, item: 'hoe', count: 1, cost: 1 }),
      event('delivered', { playerId: KEY, order: 5, item: 'dewbulb', count: 1, value: 1 }),
      event('delivered', { playerId: KEY, order: 0, item: 'hoe', count: 1, value: 1 }),
      event('orderDone', { order: 0, reward: 1 }),
      event('upgraded', { playerId: KEY, line: 'hoe', level: 4, cost: 1 }),
      event('upgraded', { playerId: KEY, line: 'plough', level: 1, cost: 1 }),
      event('channelLaid', { playerId: KEY, tx: 1 }),
      event('objectHit', { playerId: KEY, tx: 1, ty: 1, kind: 'tree', left: 0 }),
      event('stored', { playerId: KEY, tx: 1, ty: 1, to: 'bin', item: 'wood', count: 1 }),
      event('stored', { playerId: KEY, tx: 1, ty: 1, to: 'bag', item: null, count: 1 }),
      event('pinged', { playerId: KEY, kind: 'shout', tx: 1, ty: 1 }),
      event('packOpened', { playerId: KEY, size: 4, seeds: [], cost: 1 }),
      event('packOpened', { playerId: KEY, size: 3, seeds: ['dewbulb'], cost: 1 }),
      event('packOpened', { playerId: KEY, size: 3, seeds: Array(11).fill('dewbulbSeed'), cost: 1 }),
      event('orderDone', { order: 8, reward: 1, ribbon: false }),
      event('placed', { playerId: KEY, tx: 1, ty: 1, item: 'chest' }),
      event('lifted', { playerId: KEY, tx: 1, item: 'pen' }),
      event('fed', { playerId: KEY, tx: 1, ty: 1, item: 'hay', count: 1, servings: 1 }),
      event('fed', { playerId: KEY, tx: 1, ty: 1, item: 'feedMix', count: 1 }),
      event('tended', { playerId: KEY, tx: 1, ty: 1, species: 'cow', happiness: 50 }),
      event('collected', { playerId: KEY, tx: 1, ty: 1, item: 'dewbulb', count: 1 }),
      event('collected', { playerId: KEY, tx: 1, ty: 1, item: 'veilpear', count: 1, rarity: 'common' }),
      event('composted', { playerId: KEY, tx: 1, ty: 1, kind: 'richCompost' }),
      event('collected', { playerId: KEY, tx: 1, ty: 1, item: 'siltwink', count: 1 }),
      event('placed', { playerId: KEY, tx: 1, ty: 1, item: 'withyRod' }),
      event('lineCast', { playerId: KEY, tx: 1 }),
      event('reeled', { playerId: KEY, tx: 1, ty: 1 }),
      event('reeled', { playerId: KEY, tx: 1, ty: 1, fish: 'dewbulb' }),
      event('reeled', { playerId: KEY, tx: 1, ty: 1, fish: 'siltwink', rarity: 'common' }),
      event('machineLoaded', { playerId: KEY, tx: 1, ty: 1, kind: 'pen', item: 'dewbulb' }),
      event('machineLoaded', { playerId: KEY, tx: 1, ty: 1, kind: 'pulpPress', item: 'dewbulbDried' }),
      { t: 1, events: [{ ...day, tallies: [{ ...row, made: undefined }] }] },
      { t: 1, events: [{ ...day, unfed: undefined }] },
      ...[undefined, null, [null], [{ line: 'earned', level: 1 }], [{ line: 'field', level: 0 }], [{ line: 'field', level: 6 }], Array(21).fill({ line: 'field', level: 1 })].map(
        (skillUps) => ({ t: 1, events: [{ ...day, skillUps }] }),
      ),
      ...[undefined, [], { ...year, year: '3' }, { ...year, size: 0 }, { ...year, size: 5 }, { ...year, progress: [0, 0, 0, 0] }, { ...year, progress: [0, 0, 0, 0, -1] }, { ...year, tallies: undefined }].map(
        (yearEnd) => ({ t: 1, events: [{ ...day, yearEnd }] }),
      ),
      event('goalDone', { goal: 5, stamps: 1 }),
      event('goalDone', { goal: 0 }),
      event('housePainted', { playerId: KEY, colour: 'rust' }),
      { t: 1, events: [{ ...day, tallies: [{ ...row, tended: undefined }] }] },
      { t: 1, events: [{ ...day, weather: 'hail' }] },
      { t: 1, events: [{ ...day, paidBack: undefined }] },
      { t: 1, events: [{ ...day, tallies: undefined }] },
      { t: 1, events: [{ ...day, seasonTallies: undefined }] },
      { t: 1, events: [{ ...day, tallies: [{ ...row, earned: MAX_TALLY + 1 }] }] },
      { t: 1, events: [{ ...day, tallies: [{ ...row, earned: -1 }] }] },
      { t: 1, events: [{ ...day, tallies: [{ ...row, name: 5 }] }] },
      { t: 1, events: [{ ...day, tallies: [{ playerId: KEY, name: 'Ada', earned: 1 }] }] },
      { t: 1, events: [{ ...day, seasonTallies: [null] }] },
      { t: 1, events: [{ ...day, breakdown: [{ item: 'dewbulb', count: 1, gold: 1, rarity: 'common' }] }] },
    )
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
    expect(parseSnapshotMessage({ reason: 'dayEnd', save: { ...save, version: SAVE_VERSION + 1 } })).toBeNull()
  })

  it('N-AC-9 parseEndedMessage accepts the two reasons and rejects wrong shapes', () => {
    expect(parseEndedMessage({ reason: 'hostLeft', x: 1 })).toEqual({ reason: 'hostLeft' })
    expect(parseEndedMessage({ reason: 'serverError' })).toEqual({ reason: 'serverError' })
    for (const v of [null, 'hostLeft', {}, { reason: 'bored' }, [{ reason: 'hostLeft' }]]) {
      expect(parseEndedMessage(v)).toBeNull()
    }
  })
})
