// The version 2 to 3 migration and the checks of marks and chests (specs/farm/clearing.md rules 11.3 and 11.4). Whole old saves are in
// save-compat.test.ts.
import { describe, expect, it } from 'vitest'
import { cachesOf } from './caches.ts'
import { MAP_H, MAP_W, MAX_CHESTS, OBJECTS } from './constants.ts'
import { createFarm } from './farm.ts'
import { tileIndex } from './map.ts'
import { addClearingFields } from './save-clearing.ts'
import { fromSave, toSave } from './save.ts'
import { addAbsent, emptySlots, makeState, setCrop, setPlot, slotsWith } from './test-helpers.ts'
import type { FarmState } from './types.ts'

const at = (x: number, y: number): string => String(tileIndex(x, y))
const EMPTY = { watered: false, crop: null }

/** A version 2 save: today's fields without the ones the migration adds. */
function v2Save(edit: Record<string, unknown> = {}): Record<string, unknown> {
  const save = JSON.parse(JSON.stringify(toSave(createFarm(7)))) as Record<string, unknown>
  for (const key of ['objects', 'chests', 'clearHome']) delete save[key]
  return { ...save, version: 2, ...edit }
}

describe('the version 2 to 3 migration (rule 11.3)', () => {
  it('CL-AC-38 every index of the old map goes to the same x and y, in the same order', () => {
    const old = Array.from({ length: 40 * 28 }, (_, i) => i)
    const moved = addClearingFields(v2Save({ channels: old, plots: Object.fromEntries(old.map((i) => [String(i), i])) }))
    const want = old.map((i) => tileIndex(i % 40, Math.floor(i / 40)))
    expect(moved.channels).toEqual(want)
    expect(moved.plots).toEqual(Object.fromEntries(want.map((tile, i) => [String(tile), i])))
    expect(want.at(-1)).toBe(27 * 96 + 39)
  })

  it('CL-AC-38 a plot key that is not the plain text of a tile of the old map refuses the save', () => {
    expect(fromSave(v2Save({ plots: { '244': EMPTY } }))?.plots).toEqual({ [at(4, 6)]: EMPTY })
    for (const key of ['1120', '007', '0244', '-1', '-0', '244.0', '244.5', ' 244', '2.44e2', '', 'x', '__proto__']) {
      expect(fromSave(v2Save({ plots: JSON.parse(`{"${key}":{"watered":false,"crop":null}}`) as unknown }))).toBeNull()
    }
  })

  it('a channel outside the old map, or not an integer, refuses the save', () => {
    expect(fromSave(v2Save({ channels: [246] }))?.channels).toEqual([tileIndex(6, 6)])
    for (const tile of [1120, -1, 246.5, '246', null]) expect(fromSave(v2Save({ channels: [tile] }))).toBeNull()
  })

  it('a wrong shape refuses the save and is never turned into an empty farm', () => {
    for (const plots of [undefined, null, [], [EMPTY], '', 7]) expect(fromSave(v2Save({ plots }))).toBeNull()
    for (const channels of [undefined, null, {}, '', 7]) expect(fromSave(v2Save({ channels }))).toBeNull()
    for (const players of [undefined, null, {}, [null], [7]]) expect(fromSave(v2Save({ players }))).toBeNull()
    for (const key of ['settings', 'upgrades']) expect(fromSave(v2Save({ [key]: null }))).toBeNull()
  })
})

describe('marks and chests in a save (rule 11.4)', () => {
  const CACHE = cachesOf(1)[0]?.tile ?? -1

  /** Seed 1 with a plot, a channel, two chests, and marks: every kind damaged, a cleared tile, and a null one under each of the three. */
  function markedState(): FarmState {
    const state = makeState()
    setCrop(state, 5, 10, { kind: 'dewbulb', days: 1 })
    state.channels = [tileIndex(7, 10)]
    state.chests = {
      [at(9, 10)]: slotsWith({ 0: { item: 'wood', count: 99 }, 1: { item: 'dewbulb', count: 2, rarity: 'epic' }, 2: { item: 'chest', count: 3 }, 23: { item: 'hushcapSeed', count: 1 } }),
      [at(50, 20)]: emptySlots(),
    }
    state.objects = {
      [at(5, 10)]: null,
      [at(7, 10)]: null,
      [at(9, 10)]: null,
      [at(11, 10)]: { kind: 'weed', hp: 1 },
      [at(12, 10)]: null,
      [at(50, 11)]: { kind: 'log', hp: 3 },
      [at(51, 11)]: { kind: 'rock', hp: 1 },
      [at(52, 11)]: { kind: 'stump', hp: 5 },
      [at(53, 11)]: { kind: 'boulder', hp: 6 },
      [String(CACHE)]: { kind: 'cache', hp: 2 },
    }
    return state
  }

  function load(edit: (save: Record<string, Record<string, unknown>>) => void = () => undefined): FarmState | null {
    const save = JSON.parse(JSON.stringify(toSave(markedState()))) as Record<string, Record<string, unknown>>
    edit(save)
    return fromSave(save)
  }

  it('CL-AC-39 a version 3 round trip is equal, with marks, chests and a null mark under a plot, and shares nothing', () => {
    const state = markedState()
    expect(load()).toEqual(state)
    const save = toSave(state)
    const loaded = fromSave(save) as FarmState
    Object.assign(save.objects[at(50, 11)] as object, { hp: 1 })
    Object.assign(save.chests[at(9, 10)]?.[0] as object, { count: 1 })
    expect([state, loaded]).toEqual([markedState(), markedState()])
  })

  it('CL-AC-39 every invalid mark gives null, also one under a plot', () => {
    const marks: unknown[] = [undefined, 0, false, 'weed', [], {}, { kind: 'weed' }, { hp: 1 }, { kind: 'tree', hp: 1 }, { kind: 'constructor', hp: 1 }]
    for (const [kind, { hp }] of Object.entries(OBJECTS)) for (const bad of [0, -1, 0.5, '1', null, hp + 1]) marks.push({ kind, hp: bad })
    for (const mark of marks) for (const key of [String(CACHE), at(50, 11), at(5, 10)]) expect(load((s) => (s.objects![key] = mark))).toBeNull()
    for (const key of [at(20, 10), '0', '007', '-1', '1.5', String(MAP_W * MAP_H), 'x']) expect(load((s) => (s.objects![key] = null))).toBeNull()
    for (const objects of [undefined, null, [], 'x']) expect(load((s) => Object.assign(s, { objects }))).toBeNull()
  })

  it("CL-AC-53 a cache mark is legal only on one of the farm's own cache tiles", () => {
    for (const { tile } of cachesOf(1)) for (const hp of [1, 2, 3]) expect(load((s) => (s.objects![String(tile)] = { kind: 'cache', hp }))).not.toBeNull()
    expect(load((s) => (s.objects![String(CACHE)] = { kind: 'cache', hp: 4 }))).toBeNull()
    expect(load((s) => (s.objects![String(CACHE + 1)] = { kind: 'cache', hp: 3 }))).toBeNull()
    expect(load((s) => Object.assign(s, { seed: 2 }))).toBeNull() // the caches of another farm
  })

  it('rule 11.4d a valid mark under a plot, a channel or a chest is dropped, and the save loads', () => {
    const covered = [at(5, 10), at(7, 10), at(9, 10)]
    const loaded = load((s) => covered.forEach((key) => (s.objects![key] = { kind: 'rock', hp: 2 })))
    const want = markedState()
    for (const key of covered) delete want.objects[key]
    expect(loaded).toEqual(want)
  })

  it('CL-AC-39 every invalid chest gives null', () => {
    const slots = (stack: unknown): unknown[] => [stack, ...emptySlots().slice(1)]
    const bad: unknown[] = [null, {}, 'x', [], emptySlots().slice(1), [...emptySlots(), null], slots(undefined), slots('wood'), slots({ item: 'wood', count: 0 }), slots({ item: 'wood', count: 100 })]
    for (const item of ['hoe', 'wateringCan', 'tanglehook', 'rubblemaul', 'gold']) bad.push(slots({ item, count: 1 }))
    for (const item of ['wood', 'stone', 'fibre', 'chest', 'channel', 'hushcapSeed']) bad.push(slots({ item, count: 1, rarity: 'rare' }))
    for (const chest of bad) expect(load((s) => (s.chests![at(9, 10)] = chest))).toBeNull()
    // Path, tree, not a plain index, off the map, a plot, a channel.
    for (const key of [at(20, 10), '0', '007', String(MAP_W * MAP_H), at(5, 10), at(7, 10)]) expect(load((s) => (s.chests![key] = emptySlots()))).toBeNull()
    for (const chests of [undefined, null, [], 'x']) expect(load((s) => Object.assign(s, { chests }))).toBeNull()
  })

  it('MAX_CHESTS chests load and one more does not', () => {
    const chests = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [at(45 + i, 20), emptySlots()]))
    expect(Object.keys(load((s) => (s.chests = chests(MAX_CHESTS)))?.chests ?? {})).toHaveLength(MAX_CHESTS)
    expect(load((s) => (s.chests = chests(MAX_CHESTS + 1)))).toBeNull()
  })

  it('CL-AC-39 clearHome, overgrowth and the two new levels are checked', () => {
    for (const clearHome of [undefined, null, 0, 'true']) expect(load((s) => Object.assign(s, { clearHome }))).toBeNull()
    for (const overgrowth of [undefined, 'heavy', 1]) expect(load((s) => (s.settings!.overgrowth = overgrowth))).toBeNull()
    for (const line of ['tanglehook', 'rubblemaul']) for (const level of [undefined, 0, 4, 1.5]) expect(load((s) => (s.upgrades![line] = level))).toBeNull()
  })

  it('rule 11.4c wild crops, their seeds and materials are legal in plots, bags and the bin; materials have no rarity', () => {
    const state = makeState({ season: 'winter' })
    setPlot(state, 5, 10)
    setCrop(state, 60, 50, { kind: 'hushcap', days: 3, rarity: 'legendary' })
    state.bin = [{ item: 'hushcap', count: 2, rarity: 'rare' }]
    addAbsent(state, 'p1', { inventory: slotsWith({ 0: { item: 'hushcapSeed', count: 9 }, 1: { item: 'stone', count: 99 }, 2: { item: 'tanglehook', count: 1 } }) })
    const save = JSON.parse(JSON.stringify(toSave(state))) as { players: { inventory: unknown[] }[] }
    expect(fromSave(save)).toEqual(state)
    for (const item of ['stone', 'tanglehook', 'chest']) {
      save.players[0]!.inventory[1] = { item, count: 1, rarity: 'rare' }
      expect(fromSave(save)).toBeNull()
    }
  })
})
