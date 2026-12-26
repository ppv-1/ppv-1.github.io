import { Decoder, Encoder } from '@colyseus/schema'
import { describe, expect, it } from 'vitest'
import {
  CHEST_SLOTS,
  COAT_COLOURS,
  CROPS as CROP_TABLE,
  DEFAULT_SETTINGS,
  GOALS_PER_YEAR,
  HOUSE_COLOURS,
  INVENTORY_SLOTS,
  MACHINES,
  MACHINE_IDS,
  MAP_H,
  MAP_W,
  MAX_BIN_COUNT,
  MAX_CASTS,
  MAX_CHESTS,
  MAX_GOLD,
  MAX_LOG_COUNT,
  MAX_MACHINES,
  MAX_PACK_DRAWS,
  MAX_PENS,
  MAX_PLAYERS,
  MAX_RIBBONS,
  MAX_STAMPS,
  MAX_TALLY,
  MAX_TIME,
  MAX_TREES,
  MAX_YEAR,
  MS_PER_DAY,
  RARITIES,
  SETTING_VALUES,
  SKILL_LEVELS,
  TICK_MS,
  cropDef,
  currentGoals,
  farmMinute,
  fromSave,
  isFishId,
  isMachineId,
  isProduceId,
  isProductId,
  isStockItemId,
  maxStackOf,
  penCover,
  tileAt,
  tileIndex,
  toSave,
  zeroTally,
} from '../engine/index.ts'
import type { CropId, FarmState, InventorySlot, ItemId, Machine, MachineLoad, Pen, Player, Plot } from '../engine/index.ts'
import { addAbsent, addPlayer, makeState, setCrop, setPlot } from '../engine/test-helpers.ts'
import { ITEM_CODES } from './codes.ts'
import { MAX_SAVE_CHARS, MAX_WORLD_GUEST_RECORDS, MAX_WORLD_MEMBERS, PROTOCOL_VERSION } from './constants.ts'
import { parseCreateOptions } from './messages.ts'
import { applyToSchema, buildFarmState, roomMembers, type RoomMeta } from './convert.ts'
import { BinEntrySchema, ChestSchema, FarmRoomState, MachineSchema, PenSchema, PlayerSchema, PlotSchema, TreeSchema } from './schema.ts'
import type { FarmRoomStateType } from './schema.ts'

const KEY_A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const KEY_B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const KEY_C = 'cccccccccccccccccccccccccccccccc'
const CROPS: readonly CropId[] = ['dewbulb', 'sunpod', 'flarecurl', 'brindlehusk', 'duskgourd', 'snowknot']
const FIELD_SETTINGS = { dayMinutes: 12, seasonDays: 14, weather: 'gentle', orders: 'hard', energy: 150, recap: 'topOnly', moveSpeed: 'fast', rarity: 'lucky', overgrowth: 'wild' } as const

/** Every non-null item, cycled to fill all INVENTORY_SLOTS slots. */
const ALL_ITEMS = ITEM_CODES.filter((i): i is ItemId => i !== null)

const emptyChest = (): InventorySlot[] => Array.from({ length: CHEST_SLOTS }, () => null)

function plotOf(s: FarmState, x: number, y: number): Plot {
  const plot = s.plots[tileIndex(x, y)]
  if (plot === undefined) throw new Error('fixture')
  return plot
}

function penOf(s: FarmState, x: number, y: number): Pen {
  const pen = s.pens[tileIndex(x, y)]
  if (pen === undefined) throw new Error('fixture')
  return pen
}

function chestOf(s: FarmState, x: number, y: number): InventorySlot[] {
  const slots = s.chests[tileIndex(x, y)]
  if (slots === undefined) throw new Error('fixture')
  return slots
}

function machineOf(s: FarmState, x: number, y: number): Machine {
  const machine = s.machines[tileIndex(x, y)]
  if (machine === undefined) throw new Error('fixture')
  return machine
}

function playerOf(s: FarmState, id: string): Player {
  const player = s.players[id]
  if (player === undefined) throw new Error('fixture')
  return player
}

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
  setPlot(s, 13, 11, { watered: true, crop: null, compost: 'rich' })
  plotOf(s, 3, 8).compost = 'quick'
  s.channels = [172, 173, 260]
  s.upgrades = { hoe: 3, wateringCan: 2, basket: 1, sluice: 3, tanglehook: 2, rubblemaul: 3, energy: 2, withyRod: 3 }
  s.orders = { size: 4, progress: [5, 0, 2, 0, 100, 7, 3, 1], animals: 5, extras: { catch: true, make: true } }
  s.mostPlayers = 3
  s.ribbons = { spring: 1, summer: 0, autumn: 3, winter: 2 }
  s.packDraws = 41
  s.packBought = true
  s.clearHome = true
  expect(Object.keys(s.plots)).toHaveLength(20)
  // A cleared tile, damaged objects, a weed that came back, and a cleared tile under a plot.
  s.objects = {
    [tileIndex(40, 11)]: null,
    [tileIndex(42, 11)]: { kind: 'boulder', hp: 6 },
    [tileIndex(43, 11)]: { kind: 'log', hp: 1 },
    [tileIndex(44, 11)]: { kind: 'weed', hp: 1 },
    [tileIndex(12, 11)]: null,
  }
  s.chests = { [tileIndex(50, 20)]: emptyChest(), [tileIndex(51, 20)]: emptyChest() }
  const stocked = s.chests[tileIndex(50, 20)]
  if (stocked === undefined) throw new Error('fixture')
  stocked[0] = { item: 'wood', count: 99 }
  stocked[CHEST_SLOTS - 1] = { item: 'hushcap', count: 2, rarity: 'mythic' }
  // The 19 items of the Stock update, products and fruit with a rarity.
  ALL_ITEMS.filter((item) => isStockItemId(item) || (isProduceId(item) && !Object.hasOwn(CROP_TABLE, item) && !isFishId(item) && !isProductId(item))).forEach((item, i) => {
    stocked[i + 1] = { item, count: i + 1, ...(isProduceId(item) ? { rarity: 'epic' as const } : {}) }
  })
  s.pens = {
    [tileIndex(54, 20)]: {
      species: 'fennock',
      trough: 15,
      animals: [
        { happiness: 100, tended: true, product: 'common' },
        { happiness: 0, tended: false, product: null },
        { happiness: 70, tended: false, product: 'mythic' },
      ],
    },
    [tileIndex(54, 24)]: { species: null, trough: 3, animals: [] },
  }
  s.trees = {
    [tileIndex(58, 20)]: { kind: 'veilpear', days: 0 },
    [tileIndex(58, 21)]: { kind: 'frostmedlar', days: 7, rarity: 'legendary' },
    [tileIndex(58, 22)]: { kind: 'rustquince', days: 7 },
  }
  s.decor = { [tileIndex(59, 20)]: 'railFence', [tileIndex(60, 20)]: 'fieldGate', [tileIndex(61, 20)]: 'paver' }
  // The fish, machines and products of the Pond and pantry update, in chests of their own.
  const pantry = ALL_ITEMS.filter((item) => isFishId(item) || isMachineId(item) || isProductId(item))
  expect(pantry).toHaveLength(65)
  for (let i = 0; i * CHEST_SLOTS < pantry.length; i++) {
    const slots = pantry.slice(i * CHEST_SLOTS, (i + 1) * CHEST_SLOTS).map((item) => ({ item, count: 1 + i, ...(isMachineId(item) ? {} : { rarity: 'rare' as const }) }))
    s.chests[tileIndex(50 + i, 21)] = [...slots, ...emptyChest()].slice(0, CHEST_SLOTS)
  }
  s.machines = {
    [tileIndex(66, 20)]: { kind: 'pulpPress', load: null },
    [tileIndex(63, 20)]: { kind: 'emberBox', load: { item: 'moonladle', rarity: 'mythic', readyAt: 480 } },
    [tileIndex(64, 20)]: { kind: 'paddleChurn', load: { item: 'quibbinEgg', readyAt: 0 } },
  }
  s.skills = { field: 99, stock: 4500, water: 0, workshop: 1001 }
  s.log = [
    { item: 'snowknot', count: 1200, rarity: 'legendary' },
    { item: 'dewbulb', count: 3 },
    { item: 'dewbulb', count: 1, rarity: 'rare' },
  ]
  s.goals = { size: 3, progress: [1, 0, 7, 40, 4000] }
  s.stamps = 7
  s.house = 'honey'
  s.bin = [
    { item: 'sunpod', count: 12 },
    { item: 'brindlehusk', count: 1 },
    { item: 'brindlehusk', count: 2, rarity: 'rare' },
    { item: 'snowknot', count: 99 },
    { item: 'gildplum', count: 3, rarity: 'mythic' },
    { item: 'quibbinEgg', count: 4, rarity: 'epic' },
    { item: 'veilpear', count: 5 },
    { item: 'stormlug', count: 2 },
    { item: 'gildplumDried', count: 1, rarity: 'legendary' },
  ]
  const full = Array.from({ length: INVENTORY_SLOTS }, (_, i) => {
    const item = ALL_ITEMS[i % ALL_ITEMS.length] ?? 'hoe'
    const count = item === 'hoe' || item === 'wateringCan' ? 1 : 1 + ((i * 7) % 99)
    // Only produce carries a rarity.
    return Object.hasOwn(CROP_TABLE, item) && i % 3 !== 0 ? { item, count, rarity: RARITIES[1 + (i % 4)] } : { item, count }
  })
  const a = addPlayer(s, KEY_A, { name: 'Ada', inventory: full, selectedSlot: 5, energy: 77, facing: 'left', today: { earned: 9, harvested: 5 }, thisSeason: { earned: 99 }, thisYear: { earned: 500 } })
  a.coat = 'spruce'
  a.moveX = -1
  a.moveY = 1
  a.casts = 12
  const b = addPlayer(s, KEY_B, { name: 'Bo', tile: { x: 10, y: 12 }, facing: 'up', asleep: true, energy: 0 })
  b.x += 137
  // The bite may be up to 9 s past the end of the day (pantry.md rule 10.3).
  addPlayer(s, KEY_C, { name: 'Cy 😀', facing: 'right' }).line = { tx: MAP_W - 1, ty: MAP_H - 1, biteAt: MS_PER_DAY + 9000 }
  addAbsent(s, 'dddddddddddddddddddddddddddddddd')
  return s
}

const META: RoomMeta = {
  hostId: KEY_A,
  timeScale: 1,
  members: { [KEY_A]: { connected: true, lastSeq: 41 }, [KEY_B]: { connected: false, lastSeq: 7 } },
}

/** What a client builds: no rng, no absent, tallies zero (almanac.md rule 11.4), no casts (pantry.md rule 10.5). */
function expected(s: FarmState): FarmState {
  const out: FarmState = { ...structuredClone(s), rng: 0, absent: {} }
  for (const p of Object.values(out.players)) {
    p.today = zeroTally()
    p.thisSeason = zeroTally()
    p.thisYear = zeroTally()
    p.casts = 0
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
    s.orders = { size: 4, progress: [1, 1, 1, 1, 1, 1, 1, 1], animals: 12, extras: { catch: true, make: true } }
    s.mostPlayers = MAX_PLAYERS
    s.skills = { field: 4500, stock: 4500, water: 4500, workshop: 4500 }
    s.log = [{ item: 'gildplum', count: MAX_LOG_COUNT, rarity: 'mythic' }]
    s.goals = { size: 4, progress: [MAX_TALLY, MAX_TALLY, MAX_TALLY, MAX_TALLY, MAX_TALLY] }
    s.stamps = MAX_STAMPS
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
      p.invItem.push(i === 0 ? 200 : 0)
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

  it('AL-AC-21, CL-AC-41 each new field is recorded when it changes, and nothing else is', () => {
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
      (n) => { n.clearHome = false },
      (n) => { n.objects[tileIndex(45, 11)] = { kind: 'cache', hp: 2 } },
      (n) => { n.objects[tileIndex(45, 11)] = { kind: 'cache', hp: 1 } },
      (n) => { n.objects[tileIndex(45, 11)] = null },
      (n) => { n.objects[tileIndex(40, 11)] = { kind: 'weed', hp: 1 } },
      (n) => { delete n.objects[tileIndex(42, 11)] },
      (n) => { chestOf(n, 50, 20)[0] = { item: 'wood', count: 98 } },
      (n) => { chestOf(n, 50, 20)[1] = { item: 'echopod', count: 1, rarity: 'rare' } },
      (n) => { chestOf(n, 50, 20)[CHEST_SLOTS - 1] = null },
      (n) => { n.chests[tileIndex(52, 20)] = emptyChest() },
      (n) => { delete n.chests[tileIndex(51, 20)] },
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

  it('SK-AC-28 each fixture entry can be added, changed and removed by one patch, and a second apply changes nothing', () => {
    const w = wire()
    let state = richState()
    applyToSchema(state, META, w.server)
    w.sync()
    const edits: ((n: FarmState) => void)[] = [
      (n) => { n.pens[tileIndex(50, 24)] = { species: null, trough: 0, animals: [] } },
      (n) => { Object.assign(penOf(n, 50, 24), { species: 'lumbrel', animals: [{ happiness: 50, tended: false, product: null }] }) },
      (n) => { penOf(n, 50, 24).trough = 9 },
      (n) => { Object.assign(penOf(n, 50, 24).animals[0] ?? {}, { tended: true }) },
      (n) => { Object.assign(penOf(n, 50, 24).animals[0] ?? {}, { happiness: 58, tended: false, product: 'common' }) },
      (n) => { penOf(n, 54, 20).animals.pop() },
      (n) => { Object.assign(penOf(n, 50, 24), { species: null, animals: [] }) },
      (n) => { delete n.pens[tileIndex(50, 24)] },
      (n) => { n.trees[tileIndex(58, 23)] = { kind: 'veilpear', days: 6 } },
      (n) => { n.trees[tileIndex(58, 23)] = { kind: 'veilpear', days: 7, rarity: 'rare' } },
      (n) => { delete n.trees[tileIndex(58, 23)] },
      (n) => { n.decor[tileIndex(59, 21)] = 'railFence' },
      (n) => { n.decor[tileIndex(59, 21)] = 'fieldGate' },
      (n) => { delete n.decor[tileIndex(59, 21)] },
      (n) => { plotOf(n, 12, 11).compost = 'quick' },
      (n) => { delete plotOf(n, 12, 11).compost },
      (n) => { n.orders = { size: 2, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } } },
      (n) => { n.orders = { size: 2, progress: [0, 0, 0, 0, 0, 3], animals: 12, extras: { catch: false, make: false } } },
    ]
    for (const edit of edits) {
      state = structuredClone(state)
      edit(state)
      applyToSchema(state, META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(true)
      w.sync()
      expect(buildFarmState(w.client), edit.toString()).toEqual(expected(state))
      applyToSchema(structuredClone(state), META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(false)
    }
    expect([w.client.pens.size, w.client.trees.size, w.client.decor.size]).toEqual([2, 3, 3])
  })

  it('PP-AC-23 lines, machines, their loads and the extra orders change by one patch each, and a second apply changes nothing', () => {
    const w = wire()
    let state = richState()
    applyToSchema(state, META, w.server)
    w.sync()
    const edits: ((n: FarmState) => void)[] = [
      (n) => { playerOf(n, KEY_A).line = { tx: 0, ty: 0, biteAt: 3000 } },
      (n) => { playerOf(n, KEY_A).line = { tx: 0, ty: 1, biteAt: 9000 } },
      (n) => { playerOf(n, KEY_A).line = null },
      (n) => { n.machines[tileIndex(65, 20)] = { kind: 'sunRack', load: null } },
      (n) => { machineOf(n, 65, 20).load = { item: 'veilpear', readyAt: 4_000_000 } },
      (n) => { machineOf(n, 65, 20).load = { item: 'veilpear', rarity: 'epic', readyAt: 4_000_000 } },
      (n) => { machineOf(n, 65, 20).load = null },
      (n) => { delete n.machines[tileIndex(65, 20)] },
      (n) => { n.mostPlayers = 4 },
      (n) => { n.orders = { size: 2, progress: [0, 0, 0, 0, 0, 0], animals: 0, extras: { catch: true, make: false } } },
      (n) => { n.orders = { size: 2, progress: [0, 0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: true } } },
    ]
    for (const edit of edits) {
      state = structuredClone(state)
      edit(state)
      applyToSchema(state, META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(true)
      w.sync()
      expect(buildFarmState(w.client), edit.toString()).toEqual(expected(state))
      applyToSchema(structuredClone(state), META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(false)
    }
    expect(w.client.machines.size).toBe(3)
    // `casts` never crosses the wire (rule 10.5).
    playerOf(state, KEY_A).casts += 1
    applyToSchema(state, META, w.server)
    expect(w.encoder.hasChanges).toBe(false)
  })

  it('LG-AC-25, LG-AC-36 each Ledger field changes by one patch, and a second apply changes nothing', () => {
    const w = wire()
    let state = richState()
    applyToSchema(state, META, w.server)
    w.sync()
    const edits: ((n: FarmState) => void)[] = [
      (n) => { n.skills.water = 100 },
      (n) => { n.log.push({ item: 'moonladle', count: 2, rarity: 'mythic' }) },
      (n) => { n.goals.progress[2] = 8 },
      (n) => { n.goals = { size: 1, progress: [0, 0, 0, 0, 0] } },
      (n) => { n.stamps = 8 },
      ...HOUSE_COLOURS.map((house) => (n: FarmState) => { n.house = house }),
      ...COAT_COLOURS.map((coat) => (n: FarmState) => { playerOf(n, KEY_B).coat = coat }),
    ]
    playerOf(state, KEY_B).coat = 'dusk'
    for (const edit of edits) {
      state = structuredClone(state)
      edit(state)
      applyToSchema(state, META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(true)
      w.sync()
      expect(buildFarmState(w.client), edit.toString()).toEqual(expected(state))
      applyToSchema(structuredClone(state), META, w.server)
      expect(w.encoder.hasChanges, edit.toString()).toBe(false)
    }
    expect([KEY_A, KEY_B].map((id) => buildFarmState(w.client).players[id]?.coat)).toEqual(['spruce', 'dusk'])
    // The year's tally never crosses the wire (rule 10.3).
    playerOf(state, KEY_A).thisYear.earned += 1
    applyToSchema(state, META, w.server)
    expect(w.encoder.hasChanges).toBe(false)
  })

  it('LG-AC-25 one booked item replaces only its own log entry', () => {
    const s = richState()
    const target = new FarmRoomState()
    applyToSchema(s, META, target)
    const kept = [target.log[0], target.log[2]]
    const next = structuredClone(s)
    next.log[1] = { item: 'dewbulb', count: 4 }
    applyToSchema(next, META, target)
    expect([target.log[0], target.log[2]].every((entry, i) => entry === kept[i])).toBe(true)
    expect(buildFarmState(target).log).toEqual(next.log)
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
    expect(target.settings.length).toBe(9)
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
    target.objects.set('700', 7 * 16 + 1)
    target.objects.set('701', 16 + 9)
    const chest = new ChestSchema()
    chest.item.push(200, 30)
    chest.count.push(5)
    target.chests.set('702', chest)
    const pen = new PenSchema()
    pen.species = 9
    pen.happiness.push(50)
    target.pens.set('703', pen)
    const halfPen = new PenSchema()
    halfPen.species = 1
    halfPen.happiness.push(50)
    halfPen.product.push(77)
    target.pens.set('704', halfPen)
    target.trees.set('705', new TreeSchema())
    target.decor.set('706', 4)
    const composted = new PlotSchema()
    composted.compost = 3
    target.plots.set('707', composted)
    target.mostPlayers = 9
    target.house = 6
    target.goalSize = 9
    target.log[0] = new BinEntrySchema({ item: 200, count: 1 })
    Object.assign(target.players.get(KEY_A) ?? {}, { coat: 6 })
    target.machines.set('708', new MachineSchema())
    // Seeds are no raw item, so the machine reads as empty.
    target.machines.set('709', new MachineSchema({ kind: 1, item: 3, readyAt: 5 }))
    target.machines.set('710', new MachineSchema({ kind: 4, item: 62, rarity: 200, readyAt: 5 }))
    const built = buildFarmState(target)
    expect([built.machines['708'], built.machines['709'], built.machines['710']]).toEqual([undefined, { kind: 'pulpPress', load: null }, { kind: 'emberBox', load: { item: 'siltwink', readyAt: 5 } }])
    expect(built.mostPlayers).toBe(MAX_PLAYERS)
    expect([built.house, built.goals.size, built.log.length, built.players[KEY_A]?.coat]).toEqual(['plain', MAX_PLAYERS, 2, 'own'])
    expect(built.pens['703']).toEqual({ species: null, trough: 0, animals: [] })
    expect(built.pens['704']).toEqual({ species: 'quibbin', trough: 0, animals: [{ happiness: 50, tended: false, product: null }] })
    expect([built.trees['705'], built.decor['706']]).toEqual([undefined, undefined])
    expect(built.plots['707']).toEqual({ watered: false, crop: null })
    expect(built.settings.dayMinutes).toBe(DEFAULT_SETTINGS.dayMinutes)
    expect(built.settings.weather).toBe(DEFAULT_SETTINGS.weather)
    expect(built.settings.orders).toBe('hard')
    expect([built.upgrades.wateringCan, built.upgrades.basket]).toEqual([1, 1])
    expect(built.orders.size).toBe(1)
    expect(built.channels).toEqual([172, 173, 260])
    expect(built.plots['300']).toEqual({ watered: false, crop: { kind: 'brindlehusk', days: 0, withered: false } })
    expect(built.bin[0]).toEqual({ item: 'brindlehusk', count: 1 })
    expect(built.players[KEY_A]?.inventory.every((slot) => slot === null || slot.rarity === undefined)).toBe(true)
    expect([built.objects['700'], built.objects['701']]).toEqual([null, null])
    expect(built.chests['702']).toHaveLength(CHEST_SLOTS)
    expect(built.chests['702']?.[0]).toBeNull()
    expect(built.chests['702']?.[1]).toEqual({ item: 'wood', count: 0 })
    // A fresh schema holds no arrays: everything reads as a new farm.
    const fresh = buildFarmState(new FarmRoomState())
    expect(fresh.settings).toEqual(DEFAULT_SETTINGS)
    expect(fresh.upgrades).toEqual({ hoe: 1, wateringCan: 1, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 })
    expect(fresh.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } })
    expect([fresh.pens, fresh.trees, fresh.decor, fresh.machines, fresh.mostPlayers]).toEqual([{}, {}, {}, {}, 1])
    expect([fresh.skills, fresh.log, fresh.goals, fresh.stamps, fresh.house]).toEqual([{ field: 0, stock: 0, water: 0, workshop: 0 }, [], { size: 1, progress: [0, 0, 0, 0, 0] }, 0, 'plain'])
    expect(fresh.ribbons).toEqual({ spring: 0, summer: 0, autumn: 0, winter: 0 })
  })

  it('AL-AC-21 rarity never appears as the string common, and plots without a crop carry none', () => {
    const target = new FarmRoomState()
    applyToSchema(richState(), META, target)
    expect(target.plots.get(String(11 * MAP_W + 12))?.rarity).toBe(0)
    const built = buildFarmState(target)
    // Only the waiting product of an animal is spelled out: null means that there is none.
    const all = JSON.stringify({ ...built, pens: {} })
    expect(all).not.toContain('"common"')
    expect(all).toContain('"epic"')
  })
})

/** Spawn points of game.md rule 5.2. */
const isSpawnTile = (x: number, y: number): boolean => y === 5 && [3, 4, 6, 7].includes(x)

/** Free 3x3 blocks of soil for MAX_PENS pens, and the MAX_TREES soil tiles after them. */
const PEN_CORNERS = Array.from({ length: MAX_PENS }, (_, i) => tileIndex(64 + 4 * i, 45))
const TREE_TILES = Array.from({ length: MAX_TREES }, (_, i) => tileIndex(64 + i, 50))
/** Every machine a farm of four players may have (pantry.md rule 6.4), on the soil tiles after the trees. */
const MACHINE_KINDS = MACHINE_IDS.flatMap((kind) => Array.from({ length: MAX_MACHINES + MAX_PLAYERS - 1 }, () => kind))
const MACHINE_TILES = MACHINE_KINDS.map((_, i) => tileIndex(64 + i, 53))
const LONGEST_LOAD = { pulpPress: 'brindlehusk', sunRack: 'brindlehusk', paddleChurn: 'fennockFloss', emberBox: 'dapplegill' } as const

describe('the biggest legal farm (CL-AC-40, SK-AC-29, PP-AC-24, LG-AC-24)', () => {
  // A plot with a crop and compost is longer than any fixture, so decor would only make the save smaller, and so do pens, trees and machines.
  it.each([['only crops', false], ['full pens, ripe trees and busy machines', true]] as const)('fits MAX_SAVE_CHARS and survives the save checks: %s', (_, fixtures) => {
    const s = makeState({ settings: FIELD_SETTINGS, year: MAX_YEAR, season: 'autumn', day: 9, gold: MAX_GOLD, time: MAX_TIME })
    // The longest legal text of each part: names, flags and rarities.
    const ripe = { kind: 'brindlehusk', days: cropDef('brindlehusk').growthDays, withered: false, rarity: 'legendary' } as const
    const full = Array.from({ length: INVENTORY_SLOTS }, () => ({ item: 'lumbrelCreamChurned', count: 99, rarity: 'legendary' }) as const)
    const path: number[] = []
    const fixtureTiles = new Set(fixtures ? [...PEN_CORNERS.flatMap(penCover), ...TREE_TILES, ...MACHINE_TILES] : [])
    if (fixtures) {
      const animals = Array.from({ length: 3 }, () => ({ happiness: 100, tended: false, product: 'legendary' }) as const)
      for (const corner of PEN_CORNERS) s.pens[corner] = { species: 'quibbin', trough: 15, animals: [...animals] }
      for (const tile of TREE_TILES) s.trees[tile] = { kind: 'frostmedlar', days: 7, rarity: 'legendary' }
      s.orders = { size: 4, progress: [0, 0, 0, 0, 0, 0, 0, 0], animals: 12, extras: { catch: true, make: true } }
      MACHINE_KINDS.forEach((kind, i) => {
        const load: MachineLoad = { item: LONGEST_LOAD[kind], rarity: 'legendary', readyAt: farmMinute(s) + MACHINES[kind].minutes }
        s.machines[MACHINE_TILES[i] ?? 0] = { kind, load }
      })
    }
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const tile = tileAt(x, y)
        if (tile === 'soil') {
          const key = String(tileIndex(x, y))
          s.objects[key] = null
          // The last row of soil holds the chests, where the indices are longest.
          if (y === MAP_H - 2 && x > MAP_W - 2 - MAX_CHESTS) s.chests[key] = [...full]
          else if (!fixtureTiles.has(Number(key))) s.plots[key] = { watered: false, crop: { ...ripe }, compost: 'quick' }
        }
        else if (tile === 'path' && !isSpawnTile(x, y)) path.push(tileIndex(x, y))
      }
    }
    s.channels = path
    s.mostPlayers = MAX_PLAYERS
    s.bin = ALL_ITEMS.filter(isProduceId).flatMap((item) =>
      RARITIES.map((rarity) => ({ item, count: MAX_BIN_COUNT, ...(rarity === 'common' ? {} : { rarity }) })),
    ) as FarmState['bin']
    s.log = s.bin.map((stack) => ({ ...stack, count: MAX_LOG_COUNT }))
    expect(s.log).toHaveLength(415)
    const top = Math.max(...SKILL_LEVELS)
    s.skills = { field: top, stock: top, water: top, workshop: top }
    s.goals = { size: MAX_PLAYERS, progress: [] }
    s.goals.progress = Array.from({ length: GOALS_PER_YEAR }, (_, i) => currentGoals(s)[i]?.amount ?? 0)
    s.stamps = MAX_STAMPS
    s.house = 'meadow'
    for (let i = 0; i < MAX_WORLD_MEMBERS + MAX_WORLD_GUEST_RECORDS; i++) {
      const id = i.toString(16).repeat(32)
      const record = addAbsent(s, id, { name: 'N'.repeat(16), inventory: [...full], energy: s.settings.energy, casts: MAX_CASTS })
      record.today = { earned: MAX_TALLY, tilled: MAX_TALLY, planted: MAX_TALLY, watered: MAX_TALLY, harvested: MAX_TALLY, cleared: MAX_TALLY, tended: MAX_TALLY, collected: MAX_TALLY, fished: MAX_TALLY, made: MAX_TALLY }
      record.thisSeason = { ...record.today }
      record.thisYear = { ...record.today }
      record.coat = 'spruce'
    }
    const save = toSave(s)
    expect([Object.keys(s.objects).length, Object.keys(s.plots).length, Object.keys(s.chests).length]).toEqual([5086, 5078 - fixtureTiles.size, MAX_CHESTS])
    expect([Object.keys(s.pens).length, Object.keys(s.trees).length, Object.keys(s.machines).length, fixtureTiles.size]).toEqual(fixtures ? [MAX_PENS, MAX_TREES, 28, 88] : [0, 0, 0, 0])
    expect(fromSave(save)).not.toBeNull()
    const size = JSON.stringify(save).length
    console.info(`LG-AC-24: biggest legal save is ${size} of ${MAX_SAVE_CHARS} characters; ${Object.keys(s.plots).length} plots, ${path.length} channels`)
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
