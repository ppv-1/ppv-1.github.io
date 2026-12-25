// The version 4 to 5 migration and the checks of machines, casts, tallies, extras and `mostPlayers` (specs/farm/pantry.md rules 9.2 and 9.3), with every
// switch on. Whole old saves are in save-compat.test.ts, the biggest farm in save-stock.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { farmMinute } from './clock.ts'
import { FISH_IDS, isRawId, MACHINE_IDS, productOf } from './common.ts'
import { CHEST_SLOTS, ITEM_NAMES, MACHINES, MAP_H, MAP_W, MAX_BIN_COUNT, MAX_CASTS, MAX_STACK, MAX_TALLY, MAX_YEAR, PRODUCTS, RARITIES } from './constants.ts'
import { advance } from './farm.ts'
import { tileIndex } from './map.ts'
import { withRarity } from './rarity.ts'
import { addPantryFields } from './save-pantry.ts'
import { fromSave, toSave } from './save.ts'
import { addAbsent, addPlayer, clockMsAt, joinIntent, makeState, playerOf, setPlot, slotsWith } from './test-helpers.ts'
import type { FarmState, ItemId, MachineId, ProductId } from './types.ts'

vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  STORAGE_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
  FISHING_ON: true,
  MACHINES_ON: true,
  PANTRY_ORDERS_ON: true,
}))

type Json = Record<string, Record<string, unknown>>
const at = (x: number, y: number): string => String(tileIndex(x, y))
const copy = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json
const PRESS = at(5, 10)
const RACK = at(6, 10)
const PRODUCT_IDS = Object.keys(PRODUCTS) as ProductId[]
const RAW_IDS = (Object.keys(ITEM_NAMES) as ItemId[]).filter(isRawId)

/** Day 4, 20:00 on default settings: farm minute 5160 (rule 5.6). Every machine, busy, done and empty, and fish and products wherever they may be. */
function pantryState(): FarmState {
  const state = makeState({ day: 4, clockMs: clockMsAt(20, 0) })
  state.mostPlayers = 2
  state.machines = {
    [PRESS]: { kind: 'pulpPress', load: { item: 'hushcap', rarity: 'mythic', readyAt: 5160 + 360 } },
    [RACK]: { kind: 'sunRack', load: { item: 'veilpear', readyAt: 0 } },
    [at(7, 10)]: { kind: 'paddleChurn', load: { item: 'lumbrelCream', rarity: 'rare', readyAt: 5160 } },
    [at(8, 10)]: { kind: 'emberBox', load: null },
  }
  setPlot(state, 5, 17)
  state.channels = [tileIndex(6, 17)]
  state.chests = { [at(7, 17)]: Array.from({ length: CHEST_SLOTS }, (_, i) => (i === 0 ? { item: 'moonladleSmoked' as const, count: 3, rarity: 'epic' as const } : i === 1 ? { item: 'emberBox' as const, count: 2 } : null)) }
  state.pens = { [at(13, 14)]: { species: null, trough: 0, animals: [] } }
  state.trees = { [at(8, 17)]: { kind: 'veilpear', days: 1 } }
  state.decor = { [at(9, 17)]: 'paver' }
  state.objects = { [PRESS]: null }
  state.bin = [{ item: 'siltwink', count: 2 }, { item: 'siltwink', count: 1, rarity: 'rare' }, { item: 'dewbulbDried', count: 4 }]
  state.orders = { size: 1, progress: [0, 0, 0, 0, 0, 0, 0], animals: 0, extras: { catch: true, make: true } }
  const p1 = addAbsent(state, 'p1', { casts: 7, inventory: slotsWith({ 0: { item: 'withyRod', count: 1 }, 1: { item: 'stormlug', count: 1, rarity: 'legendary' }, 2: { item: 'pulpPress', count: 9 } }) })
  Object.assign(p1.today, { fished: 3, made: 1 })
  Object.assign(p1.thisSeason, { fished: 9, made: 4 })
  return state
}

function load(edit: (save: Json) => void = () => undefined): FarmState | null {
  const save = copy(toSave(pantryState()))
  edit(save)
  return fromSave(save)
}
const loadMachines = (machines: unknown, mostPlayers: unknown) => load((s) => Object.assign(s, { machines, mostPlayers }))
const row = (kind: MachineId, n: number, y: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [at(23 + i, y), { kind, load: null }]))

describe('the version 4 to 5 migration (rule 9.2)', () => {
  it('changes nothing but the new fields, and does not edit its input', () => {
    const tally = { earned: 5 }
    const v4 = { version: 4, gold: 7, orders: { size: 3, progress: [1], animals: 2 }, players: [{ id: 'a', today: tally, thisSeason: tally }] }
    const before = JSON.stringify(v4)
    const counted = { earned: 5, fished: 0, made: 0 }
    expect(addPantryFields(v4)).toEqual({
      version: 5,
      gold: 7,
      orders: { size: 3, progress: [1], animals: 2, extras: { catch: false, make: false } },
      players: [{ id: 'a', today: counted, thisSeason: counted, casts: 0 }],
      machines: {},
      mostPlayers: 3,
    })
    expect(JSON.stringify(v4)).toBe(before)
  })
})

describe('PP-AC-21 Pantry fields in a save (rule 9.3)', () => {
  it('a round trip with busy, done and empty machines is equal, and shares nothing', () => {
    expect(load()).toEqual(pantryState())
    const save = toSave(pantryState())
    const loaded = fromSave(save) as FarmState
    save.machines[PRESS]!.load!.readyAt = 1
    expect(loaded).toEqual(pantryState())
  })

  it('every machine takes each item of its group at every rarity, and nothing else', () => {
    for (const kind of MACHINE_IDS) {
      for (const item of RAW_IDS) {
        for (const rarity of RARITIES) {
          const machine = { kind, load: withRarity({ item, readyAt: 9 }, rarity) }
          expect(loadMachines({ [PRESS]: machine }, 1)?.machines ?? null).toEqual(productOf(kind, item) === null ? null : { [PRESS]: machine })
        }
      }
      for (const item of [undefined, null, 'constructor', 'dewbulbSeed', 'wood', 'hoe', 'feedMix', kind, ...PRODUCT_IDS]) expect(loadMachines({ [PRESS]: { kind, load: { item, readyAt: 9 } } }, 1)).toBeNull()
    }
  })

  it('a load is done at most one full run after the save, on every length of day', () => {
    for (const dayMinutes of [6, 8, 12, 16] as const) {
      const state = makeState({ year: MAX_YEAR, season: 'winter', day: 7, clockMs: 60_010, settings: { dayMinutes } })
      for (const kind of MACHINE_IDS) {
        const item = RAW_IDS.find((raw) => productOf(kind, raw) !== null)!
        const loads = (readyAt: unknown) => fromSave({ ...toSave(state), machines: { [PRESS]: { kind, load: { item, readyAt } } } }) !== null
        const latest = farmMinute(state) + MACHINES[kind].minutes
        expect([0, latest, latest + 1, -1, 0.5, '9', null, undefined, NaN].map(loads)).toEqual([true, true, false, false, false, false, false, false, false])
      }
    }
  })

  it('every other invalid machine gives null', () => {
    const good = { item: 'dewbulb', readyAt: 9 }
    const bad: unknown[] = [undefined, null, [], 'pulpPress', {}, { load: null }, { kind: 'pulpPress' }]
    for (const kind of [undefined, null, 0, 'pen', 'chest', 'constructor', 'dewbulb']) bad.push({ kind, load: null })
    for (const value of [undefined, [], 'dewbulb', 0, false, {}]) bad.push({ kind: 'pulpPress', load: value })
    for (const rarity of [null, 'common', 'shiny', 1]) bad.push({ kind: 'pulpPress', load: { ...good, rarity } })
    for (const machine of bad) expect(load((s) => (s.machines![PRESS] = machine))).toBeNull()
    expect(load((s) => (s.machines![PRESS] = { kind: 'pulpPress', load: good }))).not.toBeNull()
    for (const machines of [undefined, null, [], 'x', 0]) expect(loadMachines(machines, 1)).toBeNull()
  })

  it('a machine on a tile that is not free soil gives null', () => {
    // Path, map tree, water, odd keys, off the map; then a plot, a channel, a chest, a tree, decor, and the first and last tile of a pen.
    const terrain = [at(20, 10), '0', at(31, 1), '007', '-1', '1.5', 'x', String(MAP_W * MAP_H)]
    for (const key of [...terrain, at(5, 17), at(6, 17), at(7, 17), at(8, 17), at(9, 17), at(13, 14), at(15, 16)]) {
      expect(load((s) => (s.machines![key] = { kind: 'emberBox', load: null }))).toBeNull()
    }
    expect(load((s) => (s.machines![at(16, 16)] = { kind: 'emberBox', load: null }))).not.toBeNull()
  })

  it('a valid mark under a machine is dropped, an invalid one refuses the save', () => {
    const want = pantryState()
    delete want.objects[PRESS]
    expect(load((s) => (s.objects![PRESS] = { kind: 'rock', hp: 2 }))).toEqual(want)
    expect(load((s) => (s.objects![PRESS] = { kind: 'rock', hp: 9 }))).toBeNull()
  })

  it('PP-AC-35 the limit is of each kind and follows `mostPlayers`, 1 to 4', () => {
    for (const mostPlayers of [1, 2, 3, 4]) {
      const most = 3 + mostPlayers
      const full = Object.assign({}, ...MACHINE_IDS.map((kind, i) => row(kind, most, 46 + i))) as object
      expect(Object.keys(loadMachines(full, mostPlayers)?.machines ?? {})).toHaveLength(4 * most)
      for (const kind of MACHINE_IDS) expect(loadMachines(row(kind, most + 1, 46), mostPlayers)).toBeNull()
    }
    for (const mostPlayers of [undefined, null, 0, 5, 1.5, '2']) expect(loadMachines({}, mostPlayers)).toBeNull()
  })

  it('casts and both new tallies are checked', () => {
    const player = (edit: (p: Json) => void) => load((s) => edit((s.players as unknown as Json[])[0]!))
    for (const casts of [undefined, null, -1, 0.5, '1', MAX_CASTS + 1]) expect(player((p) => Object.assign(p, { casts }))).toBeNull()
    expect(player((p) => Object.assign(p, { casts: MAX_CASTS }))?.absent.p1?.casts).toBe(MAX_CASTS)
    for (const tally of ['today', 'thisSeason']) {
      for (const key of ['fished', 'made']) {
        for (const value of [undefined, null, -1, 0.5, MAX_TALLY + 1]) expect(player((p) => (p[tally]![key] = value))).toBeNull()
        expect(player((p) => (p[tally]![key] = MAX_TALLY))).not.toBeNull()
      }
    }
  })

  it('extras are two booleans, with one entry of progress for each', () => {
    const orders = (extras: unknown, length: number) => load((s) => Object.assign(s.orders!, { extras, progress: Array.from({ length }, () => 0) }))
    for (const extras of [undefined, null, [], 'x', {}, { catch: true }, { make: true }, { catch: 1, make: false }, { catch: false, make: null }]) {
      for (const length of [5, 6, 7]) expect(orders(extras, length)).toBeNull()
    }
    for (const [extras, length] of [[{ catch: false, make: false }, 5], [{ catch: true, make: false }, 6], [{ catch: false, make: true }, 6], [{ catch: true, make: true }, 7]] as const) {
      expect(orders(extras, length)?.orders.extras).toEqual(extras)
      expect([orders(extras, length - 1), orders(extras, length + 1)]).toEqual([null, null])
    }
  })

  it('rule 9.3c fish and products are legal in the bin, bags and chests at every rarity; the rod and machines have none and never ship', () => {
    const inBag = (stack: object) => load((s) => ((s.players as unknown as { inventory: unknown[] }[])[0]!.inventory[9] = stack))
    const inChest = (stack: object) => load((s) => ((s.chests![at(7, 17)] as unknown[])[9] = stack))
    const inBin = (stack: object) => load((s) => Object.assign(s, { bin: [stack] }))
    for (const item of [...FISH_IDS, ...PRODUCT_IDS]) {
      for (const rarity of RARITIES) {
        const stack = withRarity({ item, count: MAX_STACK }, rarity)
        expect([inBag(stack)?.absent.p1?.inventory[9], inChest(stack)?.chests[at(7, 17)]?.[9]]).toEqual([stack, stack])
        const most = { ...stack, count: MAX_BIN_COUNT }
        expect(inBin(most)?.bin).toEqual([most])
      }
      expect([inBag({ item, count: 1, rarity: 'common' }), inBin({ item, count: MAX_BIN_COUNT + 1 })]).toEqual([null, null])
    }
    for (const item of MACHINE_IDS) {
      expect([inBag({ item, count: MAX_STACK }), inChest({ item, count: MAX_STACK })]).not.toContain(null)
      expect([inBag({ item, count: 1, rarity: 'rare' }), inChest({ item, count: 1, rarity: 'rare' }), inBin({ item, count: 1 })]).toEqual([null, null, null])
    }
    const rod = { item: 'withyRod', count: 1 }
    expect(inBag(rod)).not.toBeNull()
    expect([inBag({ ...rod, count: 2 }), inBag({ ...rod, rarity: 'rare' }), inChest(rod), inBin(rod)]).toEqual([null, null, null, null])
  })

  it('rule 9.5 a line that is out is not saved; the energy stays spent and the casts stay counted', () => {
    const state = makeState()
    Object.assign(addPlayer(state, 'p1', { energy: 94 }), { casts: 1, line: { tx: 11, ty: 10, biteAt: 5000 } })
    const save = toSave(state)
    expect(JSON.stringify(save)).not.toContain('biteAt')
    const loaded = fromSave(save) as FarmState
    advance(loaded, [joinIntent(loaded.time, 'p1')], loaded.time + 10)
    expect(playerOf(loaded, 'p1')).toMatchObject({ line: null, casts: 1, energy: 94 })
  })
})
