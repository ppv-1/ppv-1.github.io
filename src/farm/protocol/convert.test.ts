import { Decoder, Encoder } from '@colyseus/schema'
import { describe, expect, it } from 'vitest'
import {
  CROPS as CROP_TABLE,
  DEFAULT_SETTINGS,
  INVENTORY_SLOTS,
  MAP_H,
  MAP_W,
  MAX_BIN_COUNT,
  MAX_GOLD,
  MAX_PACK_DRAWS,
  MAX_RIBBONS,
  MAX_TALLY,
  MAX_TIME,
  MAX_YEAR,
  MS_PER_DAY,
  RARITIES,
  SETTING_VALUES,
  TICK_MS,
  cropDef,
  fromSave,
  maxStackOf,
  tileAt,
  tileIndex,
  toSave,
} from '../engine/index.ts'
import type { CropId, FarmState, ItemId } from '../engine/index.ts'
import { addAbsent, addPlayer, makeState, setCrop, setPlot } from '../engine/test-helpers.ts'
import { ITEM_CODES } from './codes.ts'
import { MAX_SAVE_CHARS, PROTOCOL_VERSION } from './constants.ts'
import { parseCreateOptions } from './messages.ts'
import { applyToSchema, buildFarmState, roomMembers, type RoomMeta } from './convert.ts'
import { BinEntrySchema, FarmRoomState, PlayerSchema, PlotSchema } from './schema.ts'
import type { FarmRoomStateType } from './schema.ts'

const KEY_A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const KEY_B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const KEY_C = 'cccccccccccccccccccccccccccccccc'
const CROPS: readonly CropId[] = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot']
const FIELD_SETTINGS = { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'hard', energy: 150, recap: 'topOnly', moveSpeed: 'fast', rarity: 'lucky' } as const

/** Every non-null item, cycled to fill all INVENTORY_SLOTS slots. */
const ALL_ITEMS = ITEM_CODES.filter((i): i is ItemId => i !== null)

/** The N-AC-7 fixture: 3 players, 20 plots (every crop, withered, watered, empty), a 3-entry bin, a full inventory. */
function richState(): FarmState {
  const s = makeState({ seed: 4242, time: 123450, clockMs: 72000, year: 2, season: 'autumn', day: 9, gold: 98765, settings: FIELD_SETTINGS })
  s.rng = 987654321
  let n = 0
  for (const kind of CROPS) {
    setCrop(s, 3 + n, 8, { kind, days: 1 })
    setCrop(s, 3 + n, 9, { kind, days: 2, withered: true })
    setCrop(s, 3 + n, 10, { kind, days: 0 }, true)
    n += 1
  }
  setCrop(s, 6, 10, { kind: 'brindlehusk', days: cropDef('brindlehusk').growthDays, rarity: 'epic' }, true)
  setPlot(s, 12, 11)
  setPlot(s, 13, 11, { watered: true, crop: null })
  s.channels = [172, 173, 260]
  s.upgrades = { hoe: 3, wateringCan: 2, basket: 1, sluice: 3 }
  s.orders = { size: 4, progress: [5, 0, 2, 0, 100] }
  s.ribbons = { spring: 1, summer: 0, autumn: 3, winter: 2 }
  s.packDraws = 41
  s.packBought = true
  expect(Object.keys(s.plots)).toHaveLength(20)
  s.bin = [
    { item: 'sunpod', count: 12 },
    { item: 'brindlehusk', count: 1 },
    { item: 'brindlehusk', count: 2, rarity: 'rare' },
    { item: 'snowknot', count: 99 },
    { item: 'gildplum', count: 3, rarity: 'mythic' },
  ]
  const full = Array.from({ length: INVENTORY_SLOTS }, (_, i) => {
    const item = ALL_ITEMS[i % ALL_ITEMS.length] ?? 'hoe'
    const count = item === 'hoe' || item === 'wateringCan' ? 1 : 1 + ((i * 7) % 99)
    // Only produce carries a rarity.
    return Object.hasOwn(CROP_TABLE, item) && i % 3 !== 0 ? { item, count, rarity: RARITIES[1 + (i % 4)] } : { item, count }
  })
  const a = addPlayer(s, KEY_A, { name: 'Ada', inventory: full, selectedSlot: 5, energy: 77, facing: 'left', today: { earned: 9, harvested: 5 }, thisSeason: { earned: 99 } })
  a.moveX = -1
  a.moveY = 1
  const b = addPlayer(s, KEY_B, { name: 'Bo', tile: { x: 10, y: 12 }, facing: 'up', asleep: true, energy: 0 })
  b.x += 137
  addPlayer(s, KEY_C, { name: 'Cy 😀', facing: 'right' })
  addAbsent(s, 'dddddddddddddddddddddddddddddddd')
  return s
}

const META: RoomMeta = {
  hostId: KEY_A,
  timeScale: 1,
  members: { [KEY_A]: { connected: true, lastSeq: 41 }, [KEY_B]: { connected: false, lastSeq: 7 } },
}

/** What a client builds: no rng, no absent, tallies zero (almanac.md rule 11.4). */
function expected(s: FarmState): FarmState {
  const out: FarmState = { ...structuredClone(s), rng: 0, absent: {} }
  for (const p of Object.values(out.players)) {
    p.today = { earned: 0, tilled: 0, planted: 0, watered: 0, harvested: 0 }
    p.thisSeason = { ...p.today }
  }
  return out
}

/** Server schema plus its encoder, and a client schema decoding its patches, as Colyseus wires them. */
function wire(): { server: FarmRoomStateType; encoder: Encoder; client: FarmRoomStateType; sync: () => void } {
  const server = new FarmRoomState()
  const encoder = new Encoder(server)
  const client = new FarmRoomState()
  const decoder = new Decoder(client)
  let first = true
  return {
    server,
    encoder,
    client,
    sync: () => {
      const bytes = first ? encoder.encodeAll() : encoder.encode()
      first = false
      decoder.decode(bytes)
      encoder.discardChanges()
    },
  }
}

describe('applyToSchema and buildFarmState (rule 7)', () => {
  it('N-AC-7 round trip: buildFarmState(applyToSchema(s)) deep-equals s with rng 0 and absent {}', () => {
    const s = richState()
    const target = new FarmRoomState()
    applyToSchema(s, META, target)
    expect(buildFarmState(target)).toEqual(expected(s))
  })

  it('N-AC-7 round trip through the encoder and a client decoder', () => {
    const s = richState()
    const w = wire()
    applyToSchema(s, META, w.server)
    w.sync()
    const built = buildFarmState(w.client)
    expect(built).toEqual(expected(s))
    expect(w.client.hostId).toBe(KEY_A)
    expect(w.client.timeScale).toBe(1)
  })

  it('N-AC-7 a state at every save cap survives the encoder and a client decoder unchanged', () => {
    const s = richState()
    Object.assign(s, { seed: 0xffffffff, time: MAX_TIME, clockMs: MS_PER_DAY - TICK_MS, year: MAX_YEAR, gold: MAX_GOLD, day: 7 })
    s.bin = CROPS.map((item) => ({ item, count: MAX_BIN_COUNT }))
    s.bin.push({ item: 'gildplum', count: MAX_BIN_COUNT, rarity: 'mythic' })
    s.ribbons = { spring: MAX_RIBBONS, summer: MAX_RIBBONS, autumn: MAX_RIBBONS, winter: MAX_RIBBONS }
    s.packDraws = MAX_PACK_DRAWS
    s.orders = { size: 4, progress: [1, 1, 1, 1, 1] }
    const a = s.players[KEY_A]
    if (a === undefined) throw new Error('fixture')
    a.energy = s.settings.energy
    a.selectedSlot = 7
    a.inventory = a.inventory.map((slot) => (slot === null ? null : { ...slot, count: maxStackOf(slot.item) }))
    // The absent fixture record is named after its 32-character id; a save needs 1..16.
    for (const record of Object.values(s.absent)) record.name = 'Di'
    // richState keeps live crops of every kind; wither the out-of-season ones so the state is also a valid save.
    for (const plot of Object.values(s.plots)) {
      if (plot.crop !== null && !cropDef(plot.crop.kind).seasons.includes(s.season)) plot.crop.withered = true
    }
    expect(fromSave(toSave(s))).not.toBeNull()
    const w = wire()
    applyToSchema(s, META, w.server)
    w.sync()
    expect(buildFarmState(w.client)).toEqual(expected(s))
  })

  it('N-AC-7 a second applyToSchema of the same state records no change in the encoder', () => {
    const s = richState()
    const w = wire()
    applyToSchema(s, META, w.server)
    w.sync()
    expect(w.encoder.hasChanges).toBe(false)
    applyToSchema(structuredClone(s), META, w.server)
    expect(w.encoder.hasChanges).toBe(false)
    // The probe works: one changed field is recorded.
    const moved = structuredClone(s)
    const mover = moved.players[KEY_C]
    if (mover === undefined) throw new Error('fixture')
    mover.x += 40
    applyToSchema(moved, META, w.server)
    expect(w.encoder.hasChanges).toBe(true)
    w.sync()
    expect(buildFarmState(w.client)).toEqual(expected(moved))
  })

  it('N-AC-7 a removed player, plot and bin entry are deleted on the server and the client', () => {
    const s = richState()
    const w = wire()
    applyToSchema(s, META, w.server)
    w.sync()
    const next = structuredClone(s)
    delete next.players[KEY_B]
    delete next.plots[Object.keys(next.plots)[0] ?? '']
    next.bin.splice(1, 1)
    applyToSchema(next, META, w.server)
    expect(w.server.players.has(KEY_B)).toBe(false)
    expect(w.server.bin.length).toBe(s.bin.length - 1)
    expect(w.server.plots.size).toBe(19)
    w.sync()
    expect(w.client.players.has(KEY_B)).toBe(false)
    expect(w.client.bin.length).toBe(s.bin.length - 1)
    expect(buildFarmState(w.client)).toEqual(expected(next))
    // An emptied bin (day end) trims to zero; a new player is added with full inventory arrays.
    next.bin = []
    addPlayer(next, KEY_B, { name: 'Bo again' })
    applyToSchema(next, META, w.server)
    w.sync()
    expect(w.client.bin.length).toBe(0)
    expect(w.client.players.get(KEY_B)?.invItem.length).toBe(INVENTORY_SLOTS)
    expect(buildFarmState(w.client)).toEqual(expected(next))
  })

  it('N-AC-7 a changed bin entry is replaced and the bin extends', () => {
    const s = richState()
    const target = new FarmRoomState()
    applyToSchema(s, META, target)
    const kept = target.bin[0]
    const next = structuredClone(s)
    next.bin[1] = { item: 'dewbulb', count: 3 }
    next.bin.push({ item: 'flarecurl', count: 2 })
    applyToSchema(next, META, target)
    expect(target.bin[0]).toBe(kept)
    expect(target.bin.length).toBe(s.bin.length + 1)
    expect(buildFarmState(target).bin).toEqual(next.bin)
  })

  it('N-AC-7 member meta: given members sync connected and lastSeq, a missing one gets true and 0', () => {
    const target = new FarmRoomState()
    applyToSchema(richState(), META, target)
    expect(target.players.get(KEY_A)?.lastSeq).toBe(41)
    expect(target.players.get(KEY_B)?.connected).toBe(false)
    expect(target.players.get(KEY_B)?.lastSeq).toBe(7)
    expect(target.players.get(KEY_C)?.connected).toBe(true)
    expect(target.players.get(KEY_C)?.lastSeq).toBe(0)
  })

  it('N-AC-7 buildFarmState returns a new object each call', () => {
    const target = new FarmRoomState()
    applyToSchema(richState(), META, target)
    const one = buildFarmState(target)
    const two = buildFarmState(target)
    expect(one).not.toBe(two)
    expect(one.players).not.toBe(two.players)
    expect(one.players[KEY_A]?.inventory).not.toBe(two.players[KEY_A]?.inventory)
    expect(one).toEqual(two)
  })

  it('N-AC-7 buildFarmState decodes unknown codes defensively and never throws', () => {
    const target = new FarmRoomState()
    target.season = 9
    const plot = new PlotSchema()
    plot.crop = 200
    plot.days = 3
    target.plots.set('300', plot)
    const p = new PlayerSchema()
    p.facing = 7
    p.moveX = 5
    for (let i = 0; i < INVENTORY_SLOTS; i++) {
      p.invItem.push(i === 0 ? 99 : 0)
      p.invCount.push(i === 0 ? 4 : 0)
    }
    target.players.set(KEY_A, p)
    const built = buildFarmState(target)
    expect(built.season).toBe('spring')
    expect(built.plots['300']).toEqual({ watered: false, crop: null })
    expect(built.players[KEY_A]?.facing).toBe('down')
    expect(built.players[KEY_A]?.moveX).toBe(0)
    expect(built.players[KEY_A]?.inventory[0]).toBeNull()
    // A player entry with short inventory arrays still yields INVENTORY_SLOTS slots.
    target.players.set(KEY_B, new PlayerSchema())
    expect(buildFarmState(target).players[KEY_B]?.inventory).toHaveLength(INVENTORY_SLOTS)
  })
})

describe('almanac fields (almanac.md rule 11)', () => {
  it('AL-AC-21 a lifted channel removes its map key, here and on the client; a second apply changes nothing', () => {
    const s = richState()
    const w = wire()
    applyToSchema(s, META, w.server)
    w.sync()
    expect([...w.client.channels.keys()].sort()).toEqual(['172', '173', '260'])
    const next = structuredClone(s)
    next.channels = [172, 260, 261]
    applyToSchema(next, META, w.server)
    expect(w.server.channels.has('173')).toBe(false)
    w.sync()
    expect([...w.client.channels.keys()].sort()).toEqual(['172', '260', '261'])
    expect(buildFarmState(w.client).channels).toEqual([172, 260, 261])
    applyToSchema(structuredClone(next), META, w.server)
    expect(w.encoder.hasChanges).toBe(false)
  })

  it('AL-AC-21 each new field is recorded when it changes, and nothing else is', () => {
    const w = wire()
    const s = richState()
    applyToSchema(s, META, w.server)
    w.sync()
    const edits: ((n: FarmState) => void)[] = [
      (n) => { n.upgrades.basket = 2 },
      (n) => { n.orders.progress[3] = 9 },
      (n) => { n.orders.size = 2 },
      (n) => { n.ribbons.winter = 5 },
      (n) => { n.packDraws += 3 },
      (n) => { n.packBought = false },
      (n) => { n.bin[2] = { item: 'brindlehusk', count: 2, rarity: 'legendary' } },
      (n) => { setCrop(n, 6, 10, { kind: 'brindlehusk', days: 4, rarity: 'mythic' }, true) },
      (n) => { if (n.players[KEY_C] !== undefined) n.players[KEY_C].inventory[2] = { item: 'dewbulb', count: 4, rarity: 'rare' } },
    ]
    let state = s
    for (const edit of edits) {
      state = structuredClone(state)
      edit(state)
      applyToSchema(state, META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(true)
      w.sync()
      expect(buildFarmState(w.client)).toEqual(expected(state))
    }
  })

  it('AL-AC-21 settings cross the wire as positions in each list, every listed value', () => {
    const target = new FarmRoomState()
    for (const [key, values] of Object.entries(SETTING_VALUES)) {
      for (const value of values) {
        const s = richState()
        Object.assign(s.settings, { [key]: value })
        applyToSchema(s, META, target)
        expect(buildFarmState(target).settings).toEqual(s.settings)
      }
    }
    expect(target.settings.length).toBe(8)
  })

  it('AL-AC-21 wire values out of range decode to defaults and never throw', () => {
    const target = new FarmRoomState()
    applyToSchema(richState(), META, target)
    target.settings[0] = 99
    target.settings[2] = 200
    target.upgrades[1] = 0
    target.upgrades[2] = 9
    target.orderSize = 0
    target.channels.set('999999', 1)
    target.channels.set('-3', 1)
    target.channels.set('x', 1)
    const plot = new PlotSchema()
    plot.crop = 4
    plot.rarity = 77
    target.plots.set('300', plot)
    target.bin[0] = new BinEntrySchema({ item: 12, count: 1, rarity: 200 })
    target.players.get(KEY_A)?.invRarity.splice(0)
    const built = buildFarmState(target)
    expect(built.settings.dayMinutes).toBe(DEFAULT_SETTINGS.dayMinutes)
    expect(built.settings.weather).toBe(DEFAULT_SETTINGS.weather)
    expect(built.settings.orders).toBe('hard')
    expect([built.upgrades.wateringCan, built.upgrades.basket]).toEqual([1, 1])
    expect(built.orders.size).toBe(1)
    expect(built.channels).toEqual([172, 173, 260])
    expect(built.plots['300']).toEqual({ watered: false, crop: { kind: 'brindlehusk', days: 0, withered: false } })
    expect(built.bin[0]).toEqual({ item: 'brindlehusk', count: 1 })
    expect(built.players[KEY_A]?.inventory.every((slot) => slot === null || slot.rarity === undefined)).toBe(true)
    // A fresh schema holds no arrays: everything reads as a new farm.
    const fresh = buildFarmState(new FarmRoomState())
    expect(fresh.settings).toEqual(DEFAULT_SETTINGS)
    expect(fresh.upgrades).toEqual({ hoe: 1, wateringCan: 1, basket: 1, sluice: 1 })
    expect(fresh.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0] })
    expect(fresh.ribbons).toEqual({ spring: 0, summer: 0, autumn: 0, winter: 0 })
  })

  it('AL-AC-21 rarity never appears as the string common, and plots without a crop carry none', () => {
    const target = new FarmRoomState()
    applyToSchema(richState(), META, target)
    expect(target.plots.get(String(11 * MAP_W + 12))?.rarity).toBe(0)
    const built = buildFarmState(target)
    const all = JSON.stringify(built)
    expect(all).not.toContain('"common"')
    expect(all).toContain('"epic"')
  })
})

/** Spawn points of game.md rule 5.2. */
const isSpawnTile = (x: number, y: number): boolean => y === 5 && [3, 4, 6, 7].includes(x)

describe('the biggest legal farm (AL-AC-22)', () => {
  it('fits MAX_SAVE_CHARS and survives the save checks', () => {
    const s = makeState({ settings: FIELD_SETTINGS, year: MAX_YEAR, season: 'autumn', day: 9, gold: MAX_GOLD, time: MAX_TIME })
    const ripe = { kind: 'brindlehusk', days: cropDef('brindlehusk').growthDays, withered: false, rarity: 'legendary' } as const
    const path: number[] = []
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const tile = tileAt(x, y)
        if (tile === 'soil') s.plots[String(tileIndex(x, y))] = { watered: true, crop: { ...ripe } }
        else if (tile === 'path' && !isSpawnTile(x, y)) path.push(tileIndex(x, y))
      }
    }
    s.channels = path
    s.bin = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot'].flatMap((item) =>
      RARITIES.map((rarity) => ({ item, count: MAX_BIN_COUNT, ...(rarity === 'common' ? {} : { rarity }) })),
    ) as FarmState['bin']
    for (let i = 0; i < 8; i++) {
      const id = String(i).repeat(32)
      const full = Array.from({ length: INVENTORY_SLOTS }, () => ({ item: 'gildplum', count: 99, rarity: 'mythic' }) as const)
      const record = addAbsent(s, id, { name: 'N'.repeat(16), inventory: full, energy: s.settings.energy })
      record.today = { earned: MAX_TALLY, tilled: MAX_TALLY, planted: MAX_TALLY, watered: MAX_TALLY, harvested: MAX_TALLY }
      record.thisSeason = { ...record.today }
    }
    const save = toSave(s)
    expect(fromSave(save)).not.toBeNull()
    const size = JSON.stringify(save).length
    console.info(`AL-AC-22: biggest legal save is ${size} of ${MAX_SAVE_CHARS} characters; ${Object.keys(s.plots).length} plots, ${path.length} channels`)
    expect(size).toBeLessThan(MAX_SAVE_CHARS)
    expect(parseCreateOptions({ v: PROTOCOL_VERSION, playerId: KEY_A, name: 'Ada', save })).toMatchObject({ save })
  })
})

describe('roomMembers (rule 7)', () => {
  it('N-AC-7 lists present players in ascending id with name, connected and host flag', () => {
    const target = new FarmRoomState()
    const s = richState()
    applyToSchema(s, { ...META, hostId: KEY_B }, target)
    expect(roomMembers(target)).toEqual([
      { id: KEY_A, name: 'Ada', connected: true, isHost: false },
      { id: KEY_B, name: 'Bo', connected: false, isHost: true },
      { id: KEY_C, name: 'Cy 😀', connected: true, isHost: false },
    ])
  })
})
