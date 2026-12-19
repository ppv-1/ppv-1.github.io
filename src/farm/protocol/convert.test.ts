import { Decoder, Encoder } from '@colyseus/schema'
import { describe, expect, it } from 'vitest'
import {
  INVENTORY_SLOTS,
  MAX_BIN_COUNT,
  MAX_ENERGY,
  MAX_GOLD,
  MAX_TIME,
  MAX_YEAR,
  MS_PER_DAY,
  TICK_MS,
  cropDef,
  fromSave,
  maxStackOf,
  toSave,
} from '../engine/index.ts'
import type { CropId, FarmState, ItemId } from '../engine/index.ts'
import { addAbsent, addPlayer, makeState, setCrop, setPlot } from '../engine/test-helpers.ts'
import { ITEM_CODES } from './codes.ts'
import { applyToSchema, buildFarmState, roomMembers, type RoomMeta } from './convert.ts'
import { FarmRoomState, PlayerSchema, PlotSchema } from './schema.ts'
import type { FarmRoomStateType } from './schema.ts'

const KEY_A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const KEY_B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const KEY_C = 'cccccccccccccccccccccccccccccccc'
const CROPS: readonly CropId[] = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot']

/** Every non-null item, cycled to fill all INVENTORY_SLOTS slots. */
const ALL_ITEMS = ITEM_CODES.filter((i): i is ItemId => i !== null)

/** The N-AC-7 fixture: 3 players, 20 plots (every crop, withered, watered, empty), a 3-entry bin, a full inventory. */
function richState(): FarmState {
  const s = makeState({ seed: 4242, time: 123450, clockMs: 72000, year: 2, season: 'autumn', day: 17, gold: 98765 })
  s.rng = 987654321
  let n = 0
  for (const kind of CROPS) {
    setCrop(s, 3 + n, 8, { kind, days: 1 })
    setCrop(s, 3 + n, 9, { kind, days: 2, withered: true })
    setCrop(s, 3 + n, 10, { kind, days: 0 }, true)
    n += 1
  }
  setPlot(s, 12, 11)
  setPlot(s, 13, 11, { watered: true, crop: null })
  expect(Object.keys(s.plots)).toHaveLength(20)
  s.bin = [
    { item: 'sunpod', count: 12 },
    { item: 'brindlehusk', count: 1 },
    { item: 'snowknot', count: 99 },
  ]
  const full = Array.from({ length: INVENTORY_SLOTS }, (_, i) => {
    const item = ALL_ITEMS[i % ALL_ITEMS.length] ?? 'hoe'
    return { item, count: item === 'hoe' || item === 'wateringCan' ? 1 : 1 + ((i * 7) % 99) }
  })
  const a = addPlayer(s, KEY_A, { name: 'Ada', inventory: full, selectedSlot: 5, energy: 77, facing: 'left' })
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

function expected(s: FarmState): FarmState {
  return { ...structuredClone(s), rng: 0, absent: {} }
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
    const a = s.players[KEY_A]
    if (a === undefined) throw new Error('fixture')
    a.energy = MAX_ENERGY
    a.selectedSlot = 7
    a.inventory = a.inventory.map((slot) => (slot === null ? null : { item: slot.item, count: maxStackOf(slot.item) }))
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
    expect(w.server.bin.length).toBe(2)
    expect(w.server.plots.size).toBe(19)
    w.sync()
    expect(w.client.players.has(KEY_B)).toBe(false)
    expect(w.client.bin.length).toBe(2)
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
    expect(target.bin.length).toBe(4)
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
