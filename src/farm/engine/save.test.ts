import { describe, expect, it } from 'vitest'
import { boardOf } from './board.ts'
import { DEFAULT_SETTINGS, MAP_H, MAP_W, MAX_GOLD, MAX_TALLY, MS_PER_DAY, SAVE_MIGRATIONS, SAVE_VERSION, TICK_MS } from './constants.ts'
import { zeroTally } from './common.ts'
import { advance, createFarm } from './farm.ts'
import { hashState } from './hash.ts'
import { countBigDay, countHarvest } from './orders.ts'
import { fromSave, fromSaveWith, isPlayerRecord, playerRecord, toSave, validateSave } from './save.ts'
import { emptyLedger } from './ledger.ts'
import { tileIndex } from './map.ts'
import {
  addAbsent,
  addPlayer,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setPlot,
  slotsWith,
  starterSlots,
} from './test-helpers.ts'
import type { FarmState, GameEvent, SaveMigration } from './types.ts'

const SAVE_KEYS = [
  'bin',
  'channels',
  'chests',
  'clearHome',
  'clockMs',
  'day',
  'decor',
  'goals',
  'gold',
  'house',
  'log',
  'machines',
  'mostPlayers',
  'objects',
  'orders',
  'packBought',
  'packDraws',
  'pens',
  'players',
  'plots',
  'ribbons',
  'rng',
  'season',
  'seed',
  'settings',
  'skills',
  'stamps',
  'time',
  'trees',
  'upgrades',
  'version',
  'year',
]
const RECORD_KEYS = ['casts', 'coat', 'energy', 'id', 'inventory', 'name', 'selectedSlot', 'thisSeason', 'thisYear', 'today']

/** Soil tiles (row 10 is soil except x 0, 20, 39) and one path tile. */
const SOIL_A = { x: 5, y: 10 }
const SOIL_B = { x: 6, y: 10 }
const SOIL_C = { x: 25, y: 12 }
const PATH = { x: 20, y: 10 }

function indexOf(tile: { x: number; y: number }): string {
  return String(tile.y * MAP_W + tile.x)
}

/** A busy farm: plots (empty, growing, withered), a bin, present and absent players. */
function sampleState(): FarmState {
  const state = makeState({ seed: 77, time: 123450, clockMs: 72000, year: 2, season: 'spring', day: 4, gold: 321 })
  state.rng = 4000000000
  setCrop(state, SOIL_C.x, SOIL_C.y, { kind: 'flarecurl', days: 2, withered: true })
  setPlot(state, SOIL_A.x, SOIL_A.y, { watered: true, crop: null })
  setCrop(state, SOIL_B.x, SOIL_B.y, { kind: 'sunpod', days: 4 }, true)
  state.bin = [
    { item: 'sunpod', count: 3 },
    { item: 'dewbulb', count: 2 },
  ]
  addPlayer(state, 'zed', { energy: 40, selectedSlot: 2, asleep: true, facing: 'left' })
  addPlayer(state, 'amy', { inventory: slotsWith({ 0: { item: 'hoe', count: 1 }, 23: { item: 'dewbulb', count: 99 } }) })
  addAbsent(state, 'mo', { name: 'Mo', energy: 7 })
  return state
}

/** A valid save as JSON data, ready to be broken one field at a time. */
function sampleSave(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(toSave(sampleState()))) as Record<string, unknown>
}

function sampleRecord(): Record<string, unknown> {
  return { id: 'p1', name: 'Pat', inventory: starterSlots(), selectedSlot: 0, energy: 100, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' }
}

/** Runs `edit` on a fresh save and expects fromSave to give null without throwing. */
function expectRejected(edit: (save: Record<string, unknown>) => void): void {
  const save = sampleSave()
  edit(save)
  let result: FarmState | null | 'threw' = 'threw'
  expect(() => {
    result = fromSave(save)
  }).not.toThrow()
  expect(result).toBeNull()
}

function players(save: Record<string, unknown>): Record<string, unknown>[] {
  return save.players as Record<string, unknown>[]
}

function plots(save: Record<string, unknown>): Record<string, unknown> {
  return save.plots as Record<string, unknown>
}

describe('toSave (rule 17.1)', () => {
  it('G-AC-49 has exactly the rule-17.1 keys, players sorted by id, no transient fields, survives JSON', () => {
    const state = sampleState()
    const save = toSave(state)
    expect(Object.keys(save).sort()).toEqual(SAVE_KEYS)
    expect(save.version).toBe(SAVE_VERSION)
    expect(save.players.map((p) => p.id)).toEqual(['amy', 'mo', 'zed'])
    for (const p of save.players) expect(Object.keys(p).sort()).toEqual(RECORD_KEYS)
    expect(save.players[2]).toEqual({ id: 'zed', name: 'zed', inventory: starterSlots(), selectedSlot: 2, energy: 40, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' })
    expect(JSON.parse(JSON.stringify(save))).toEqual(save)
    expect(save).toMatchObject({ seed: 77, time: 123450, clockMs: 72000, year: 2, season: 'spring', day: 4, gold: 321 })
    expect(save.rng).toBe(4000000000)
  })

  it('G-AC-49 deep copies: editing the save does not touch the state', () => {
    const state = sampleState()
    const save = toSave(state)
    const plot = save.plots[indexOf(SOIL_B)]
    if (plot?.crop) plot.crop.days = 0
    const bin = save.bin[0]
    if (bin) bin.count = 50
    const slot = save.players[0]?.inventory[0]
    if (slot) slot.count = 9
    expect(state.plots[indexOf(SOIL_B)]?.crop?.days).toBe(4)
    expect(state.bin[0]?.count).toBe(3)
    expect(playerOf(state, 'amy').inventory[0]?.count).toBe(1)
  })
})

describe('playerRecord (rule 19)', () => {
  it('returns a deep copy of a present or absent record, else null', () => {
    const state = sampleState()
    const amy = playerRecord(state, 'amy')
    expect(amy && Object.keys(amy).sort()).toEqual(RECORD_KEYS)
    expect(playerRecord(state, 'mo')).toEqual({ id: 'mo', name: 'Mo', inventory: starterSlots(), selectedSlot: 0, energy: 7, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' })
    expect(playerRecord(state, 'nobody')).toBeNull()
    expect(playerRecord(state, 'constructor')).toBeNull()
    const slot = amy?.inventory[0]
    if (slot) slot.count = 5
    expect(playerOf(state, 'amy').inventory[0]?.count).toBe(1)
  })
})

describe('fromSave (rules 17.2 to 17.5)', () => {
  it('G-AC-50 round trip: toSave(fromSave(toSave(s))) deep-equals toSave(s)', () => {
    const state = sampleState()
    const save = toSave(state)
    const loaded = fromSave(JSON.parse(JSON.stringify(save)))
    expect(loaded).not.toBeNull()
    if (loaded === null) return
    expect(toSave(loaded)).toEqual(save)
  })

  it('G-AC-50 fromSave yields players {} and every record in absent', () => {
    const loaded = fromSave(toSave(sampleState()))
    expect(loaded?.players).toEqual({})
    expect(Object.keys(loaded?.absent ?? {}).sort()).toEqual(['amy', 'mo', 'zed'])
    expect(loaded?.absent.zed).toEqual({ id: 'zed', name: 'zed', inventory: starterSlots(), selectedSlot: 2, energy: 40, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' })
  })

  it("ids '__proto__' and 'constructor' keep their records through a save, a migration and a rejoin", () => {
    const state = createFarm(5)
    advance(state, [joinIntent(0, '__proto__', 'P'), joinIntent(0, 'constructor', 'C')], 10)
    playerOf(state, '__proto__').energy = 11
    advance(state, [{ type: 'leave', t: 10, playerId: 'constructor' }], 20)
    const save = toSave(state)
    expect(save.players.map((r) => r.id)).toEqual(['__proto__', 'constructor'])
    const json: unknown = JSON.parse(JSON.stringify(save))
    const migrated = fromSaveWith({ ...(json as Record<string, unknown>), version: 1 }, [(s) => ({ ...s, version: 2 })])
    for (const loaded of [fromSave(json), migrated]) {
      expect(loaded).not.toBeNull()
      if (loaded === null) return
      expect(Object.getPrototypeOf(loaded.absent)).toBe(Object.prototype)
      expect(Object.keys(loaded.absent).sort()).toEqual(['__proto__', 'constructor'])
      expect(toSave(loaded)).toEqual(save)
      const events = advance(loaded, [joinIntent(loaded.time, '__proto__', 'P'), joinIntent(loaded.time, 'constructor', 'C')], loaded.time + 10)
      expect(events.map((e) => (e.type === 'playerJoined' ? e.restored : e.type))).toEqual([true, true])
      expect(playerOf(loaded, '__proto__').energy).toBe(11)
      expect(Object.keys(loaded.absent)).toEqual([])
    }
  })

  it("fixtures with ids '__proto__' and 'constructor' save and load as own keys", () => {
    const state = makeState()
    addPlayer(state, '__proto__', { energy: 9 })
    addAbsent(state, 'constructor', { energy: 8 })
    setPlot(state, SOIL_A.x, SOIL_A.y)
    expect(Object.keys(state.players)).toEqual(['__proto__'])
    expect(Object.keys(state.absent)).toEqual(['constructor'])
    const save = toSave(state)
    expect(save.players.map((r) => [r.id, r.energy])).toEqual([
      ['__proto__', 9],
      ['constructor', 8],
    ])
    expect(toSave(fromSave(JSON.parse(JSON.stringify(save))) ?? state)).toEqual(save)
  })

  it("an unknown own '__proto__' field in a migrated save is dropped, not turned into a prototype", () => {
    const text = JSON.stringify({ ...sampleSave(), version: 1 }).replace('{', '{"__proto__":{"gold":1},')
    const loaded = fromSaveWith(JSON.parse(text), [(s) => ({ ...s, version: 2 })])
    expect(loaded).not.toBeNull()
    expect(loaded?.gold).toBe(321)
  })

  it('G-AC-50 with no present player the hash survives the round trip', () => {
    const state = sampleState()
    state.players = {}
    addAbsent(state, 'amy', { energy: 3 })
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(state))))
    expect(loaded).not.toBeNull()
    if (loaded === null) return
    expect(loaded).toEqual(state)
    expect(hashState(loaded)).toBe(hashState(state))
  })

  it('G-AC-50 drops unknown fields and does not mutate its input', () => {
    const save = sampleSave()
    save.extra = 1
    players(save)[0]!.spawnIndex = 2
    ;(plots(save)[indexOf(SOIL_A)] as Record<string, unknown>).colour = 'red'
    const before = JSON.parse(JSON.stringify(save)) as unknown
    const loaded = fromSave(save)
    expect(save).toEqual(before)
    expect(loaded && Object.keys(loaded).sort()).toEqual(Object.keys(makeState()).sort())
    expect(loaded?.absent.amy && Object.keys(loaded.absent.amy).sort()).toEqual(RECORD_KEYS)
    expect(loaded?.plots[indexOf(SOIL_A)]).toEqual({ watered: true, crop: null })
  })

  it('G-AC-50 accepts the edge values', () => {
    const save = sampleSave()
    Object.assign(save, { seed: 0xffffffff, rng: 0, time: 0, clockMs: MS_PER_DAY - TICK_MS, gold: MAX_GOLD, day: 7 })
    save.bin = []
    save.players = []
    save.plots = {}
    expect(fromSave(save)).not.toBeNull()
  })

  it('G-AC-51 rejects non-objects, null, arrays and bad versions without throwing', () => {
    for (const value of [undefined, null, 0, 1, 'save', true, [], [sampleSave()], () => 1]) {
      expect(fromSave(value)).toBeNull()
    }
    expectRejected((s) => (s.version = 0))
    expectRejected((s) => (s.version = SAVE_VERSION + 1))
    expectRejected((s) => (s.version = String(SAVE_VERSION)))
    expectRejected((s) => (s.version = 1.5))
    expect(fromSave(Object.create({ version: 1 }) as unknown)).toBeNull()
  })

  it('G-AC-51 rejects each missing field', () => {
    for (const key of SAVE_KEYS) expectRejected((s) => delete s[key])
  })

  it('G-AC-51 rejects wrong-typed and out-of-range top-level fields and floats', () => {
    const bad: [string, unknown][] = [
      ['seed', -1],
      ['seed', 2 ** 32],
      ['seed', '1'],
      ['seed', 1.5],
      ['rng', -1],
      ['rng', 2 ** 32],
      ['rng', null],
      ['time', -10],
      ['time', 15],
      ['time', 10.5],
      ['time', 2 ** 60],
      ['clockMs', MS_PER_DAY],
      ['clockMs', -10],
      ['clockMs', 5],
      ['clockMs', '0'],
      ['year', 0],
      ['year', 1.5],
      ['season', 'monsoon'],
      ['season', 0],
      ['day', 0],
      ['day', 8],
      ['day', 2.5],
      ['gold', -1],
      ['gold', MAX_GOLD + 1],
      ['gold', 10.5],
      ['gold', Number.NaN],
      ['plots', []],
      ['plots', null],
      ['bin', {}],
      ['players', {}],
    ]
    for (const [key, value] of bad) expectRejected((s) => (s[key] = value))
  })

  it('G-AC-51 rejects bad plot keys: a path tile, "007", non-canonical and outside the map', () => {
    const plot = { watered: false, crop: null }
    expectRejected((s) => (plots(s)[indexOf(PATH)] = plot))
    expectRejected((s) => (plots(s)['007'] = plot))
    expectRejected((s) => (plots(s)['0' + indexOf(SOIL_A)] = plot))
    expectRejected((s) => (plots(s)['-1'] = plot))
    expectRejected((s) => (plots(s)['99999'] = plot))
    expectRejected((s) => (plots(s)['405.0'] = plot))
    expectRejected((s) => (plots(s)['0'] = plot))
  })

  it('G-AC-51 rejects bad plot values, crop days above growth and a live out-of-season crop', () => {
    const key = indexOf(SOIL_B)
    expectRejected((s) => (plots(s)[key] = { watered: 'no', crop: null }))
    expectRejected((s) => (plots(s)[key] = { crop: null }))
    expectRejected((s) => (plots(s)[key] = { watered: false }))
    expectRejected((s) => (plots(s)[key] = null))
    expectRejected((s) => (plots(s)[key] = { watered: false, crop: { kind: 'sunpod', days: 5, withered: false } }))
    expectRejected((s) => (plots(s)[key] = { watered: false, crop: { kind: 'sunpod', days: -1, withered: false } }))
    expectRejected((s) => (plots(s)[key] = { watered: false, crop: { kind: 'sunpod', days: 1.5, withered: false } }))
    expectRejected((s) => (plots(s)[key] = { watered: false, crop: { kind: 'potato', days: 1, withered: false } }))
    expectRejected((s) => (plots(s)[key] = { watered: false, crop: { kind: 'sunpod', days: 1, withered: 0 } }))
    expectRejected((s) => (plots(s)[key] = { watered: false, crop: { kind: 'flarecurl', days: 1, withered: false } }))
    // The same crop withered is fine (sampleState has one).
    const save = sampleSave()
    plots(save)[key] = { watered: false, crop: { kind: 'flarecurl', days: 1, withered: true } }
    expect(fromSave(save)).not.toBeNull()
  })

  it('G-AC-51 rejects bad bin entries: non-produce, count 0, duplicates, floats', () => {
    expectRejected((s) => (s.bin = [{ item: 'dewbulbSeed', count: 1 }]))
    expectRejected((s) => (s.bin = [{ item: 'hoe', count: 1 }]))
    expectRejected((s) => (s.bin = [{ item: 'dewbulb', count: 0 }]))
    expectRejected((s) => (s.bin = [{ item: 'dewbulb', count: 1.5 }]))
    expectRejected((s) => (s.bin = [{ item: 'dewbulb', count: 1 }, { item: 'dewbulb', count: 2 }]))
    expectRejected((s) => (s.bin = [null]))
  })

  it('G-AC-51 rejects bad player records: 23 slots, count 100, hoe count 2, unknown item, duplicate ids', () => {
    expectRejected((s) => (players(s)[0]!.inventory = starterSlots().slice(0, 23)))
    expectRejected((s) => (players(s)[0]!.inventory = slotsWith({ 3: { item: 'dewbulb', count: 100 } })))
    expectRejected((s) => (players(s)[0]!.inventory = slotsWith({ 0: { item: 'hoe', count: 2 } })))
    expectRejected((s) => {
      const inv = starterSlots() as unknown[]
      inv[4] = { item: 'diamond', count: 1 }
      players(s)[0]!.inventory = inv
    })
    expectRejected((s) => players(s).push({ ...players(s)[0]! }))
    expectRejected((s) => players(s).push(null as unknown as Record<string, unknown>))
  })

  it('G-AC-51 isPlayerRecord accepts a valid record and rejects every out-of-range field', () => {
    expect(isPlayerRecord(sampleRecord())).toBe(true)
    expect(isPlayerRecord({ ...sampleRecord(), extra: true })).toBe(true)
    expect(isPlayerRecord({ ...sampleRecord(), id: 'x'.repeat(32), name: 'y'.repeat(16) })).toBe(true)
    const bad: [string, unknown][] = [
      ['id', ''],
      ['id', 'x'.repeat(33)],
      ['id', 7],
      ['name', ''],
      ['name', 'y'.repeat(17)],
      ['name', null],
      ['inventory', starterSlots().slice(0, 23)],
      ['inventory', [...starterSlots(), null]],
      ['inventory', 'slots'],
      ['inventory', slotsWith({ 5: { item: 'dewbulb', count: 0 } })],
      ['inventory', slotsWith({ 5: { item: 'dewbulb', count: 100 } })],
      ['inventory', slotsWith({ 5: { item: 'dewbulb', count: 1.5 } })],
      ['inventory', slotsWith({ 1: { item: 'wateringCan', count: 2 } })],
      ['selectedSlot', -1],
      ['selectedSlot', 8],
      ['selectedSlot', 0.5],
      ['energy', -1],
      ['energy', 241],
      ['energy', 50.5],
    ]
    for (const [key, value] of bad) expect(isPlayerRecord({ ...sampleRecord(), [key]: value })).toBe(false)
    for (const key of RECORD_KEYS) {
      const record = sampleRecord()
      delete record[key]
      expect(isPlayerRecord(record)).toBe(false)
    }
    const sparse = starterSlots() as unknown[]
    delete sparse[10]
    expect(isPlayerRecord({ ...sampleRecord(), inventory: sparse })).toBe(false)
    const undefinedSlot = starterSlots() as unknown[]
    undefinedSlot[10] = undefined
    expect(isPlayerRecord({ ...sampleRecord(), inventory: undefinedSlot })).toBe(false)
    for (const value of [null, undefined, 1, 'p1', [], [sampleRecord()]]) expect(isPlayerRecord(value)).toBe(false)
    const hostile = new Proxy(sampleRecord(), {
      get() {
        throw new Error('boom')
      },
    })
    expect(() => isPlayerRecord(hostile)).not.toThrow()
    expect(isPlayerRecord(hostile)).toBe(false)
  })

  it('G-AC-50 a rejoin restores each loaded record (records are valid join records)', () => {
    const loaded = fromSave(toSave(sampleState()))
    for (const record of Object.values(loaded?.absent ?? {})) expect(isPlayerRecord(record)).toBe(true)
    expect(loaded && playerRecord(loaded, 'zed')?.energy).toBe(40)
  })

  it('validateSave ignores version and returns a fresh state', () => {
    const save = sampleSave()
    save.version = 99
    const loaded = validateSave(save)
    expect(loaded?.gold).toBe(321)
    expect(validateSave({})).toBeNull()
    expect(validateSave(null as unknown as Record<string, unknown>)).toBeNull()
  })
})

describe('migration (rule 17.4)', () => {
  /** These tests bring their own table, so the fields are current and only the version is old. */
  const v1Save = (): Record<string, unknown> => ({ ...sampleSave(), version: 1 })

  it('G-AC-52 SAVE_MIGRATIONS.length == SAVE_VERSION - 1', () => {
    expect(SAVE_MIGRATIONS.length).toBe(SAVE_VERSION - 1)
  })

  /** Version 1 -> 2 renames gold to coins; 2 -> 3 renames it back. Each step bumps the version and logs itself. */
  function testTable(log: number[]): SaveMigration[] {
    return [
      (save) => {
        log.push(1)
        const { gold, ...rest } = save
        return { ...rest, coins: gold, version: 2 }
      },
      (save) => {
        log.push(2)
        const { coins, ...rest } = save
        return { ...rest, gold: coins, version: 3 }
      },
    ]
  }

  it('G-AC-52 a version-1 save is migrated step by step in order', () => {
    const log: number[] = []
    const save = v1Save()
    const before = JSON.parse(JSON.stringify(save)) as unknown
    const loaded = fromSaveWith(save, testTable(log))
    expect(log).toEqual([1, 2])
    expect(loaded?.gold).toBe(321)
    expect(save).toEqual(before)
  })

  it('G-AC-52 a version-2 save runs only the second step; a current save runs none', () => {
    const log: number[] = []
    const v2 = v1Save()
    v2.coins = v2.gold
    delete v2.gold
    v2.version = 2
    expect(fromSaveWith(v2, testTable(log))?.gold).toBe(321)
    expect(log).toEqual([2])
    const v3 = { ...v1Save(), version: 3 }
    expect(fromSaveWith(v3, testTable(log))?.gold).toBe(321)
    expect(log).toEqual([2])
  })

  it('G-AC-52 a step that edits its input in place does not mutate the caller value', () => {
    const save = v1Save()
    const before = JSON.parse(JSON.stringify(save)) as unknown
    const inPlace: SaveMigration = (s) => {
      s.version = 2
      players(s).length = 0
      return s
    }
    expect(fromSaveWith(save, [inPlace])?.absent).toEqual({})
    expect(save).toEqual(before)
  })

  it('G-AC-52 a throwing migration gives null; so do a wrong final version, a newer save and a non-object result', () => {
    const throwing: SaveMigration = () => {
      throw new Error('bad migration')
    }
    expect(() => fromSaveWith(v1Save(), [throwing])).not.toThrow()
    expect(fromSaveWith(v1Save(), [throwing])).toBeNull()
    expect(fromSaveWith(v1Save(), [(s) => s])).toBeNull()
    expect(fromSaveWith({ ...v1Save(), version: 3 }, [(s) => ({ ...s, version: 2 })])).toBeNull()
    expect(fromSaveWith(v1Save(), [() => null as unknown as Record<string, unknown>])).toBeNull()
    expect(fromSaveWith(v1Save(), [])).not.toBeNull()
  })

  it('G-AC-52 a migrated save is still fully validated', () => {
    const breaking: SaveMigration = (s) => ({ ...s, version: 2, gold: -5 })
    expect(fromSaveWith(v1Save(), [breaking])).toBeNull()
  })
})

describe('version 2 fields (almanac.md rule 10)', () => {
  const CHANNEL_SOIL = 10 * MAP_W + 7
  const CHANNEL_PATH = PATH.y * MAP_W + PATH.x

  /** A farm that uses every new field. */
  function almanacState(): FarmState {
    const state = sampleState()
    Object.assign(state, {
      day: 14,
      clockMs: 16 * 60000 - TICK_MS,
      settings: {
        dayMinutes: 16,
        seasonDays: 14,
        weather: 'gentle',
        orders: 'hard',
        energy: 200,
        recap: 'off',
        moveSpeed: 'fast',
        rarity: 'lucky',
        overgrowth: 'wild',
      },
      upgrades: { hoe: 1, wateringCan: 2, basket: 3, sluice: 1, tanglehook: 2, rubblemaul: 3, energy: 2, withyRod: 3 },
      channels: [CHANNEL_SOIL, CHANNEL_PATH],
      ribbons: { spring: 1, summer: 0, autumn: 9999, winter: 2 },
      packDraws: 41,
      packBought: true,
    })
    state.orders = { size: 3, progress: boardOf(state.seed, state.year, state.season, 3, state.settings).map((o) => o.amount), animals: 0, extras: { catch: false, make: false } }
    setCrop(state, SOIL_B.x, SOIL_B.y, { kind: 'sunpod', days: 4, rarity: 'mythic' })
    state.bin = [
      { item: 'sunpod', count: 3 },
      { item: 'sunpod', count: 1, rarity: 'rare' },
    ]
    addPlayer(state, 'amy', {
      energy: 200,
      inventory: slotsWith({ 0: { item: 'channel', count: 99 }, 1: { item: 'gildplum', count: 2, rarity: 'epic' } }),
      today: { earned: 12 },
      thisSeason: { earned: 999999999, harvested: 3 },
    })
    return state
  }

  function almanacSave(): Record<string, unknown> {
    return JSON.parse(JSON.stringify(toSave(almanacState()))) as Record<string, unknown>
  }

  function rejects(edit: (save: Record<string, unknown>) => void): void {
    const save = almanacSave()
    edit(save)
    expect(fromSave(save)).toBeNull()
  }

  const V1 = {
    version: 1,
    seed: 77,
    time: 487330,
    clockMs: 7330,
    year: 1,
    season: 'spring',
    day: 2,
    gold: 151,
    rng: 5,
    plots: { '244': { watered: false, crop: { kind: 'dewbulb', days: 3, withered: false } } },
    bin: [{ item: 'dewbulb', count: 4 }],
    players: [{ id: 'ana', name: 'Ana', inventory: slotsWith({ 2: { item: 'dewbulb', count: 7 } }), selectedSlot: 1, energy: 50 }],
  }

  it('AL-AC-18, AL-AC-43 a version 1 save gets the new-farm values and keeps the rest, all common', () => {
    const before = JSON.stringify(V1)
    const state = fromSave(V1)
    if (state === null) throw new Error('the version 1 save was refused')
    const { settings, upgrades, channels, orders, ribbons, packDraws, packBought } = createFarm(77)
    const fresh = { settings, upgrades, channels, orders, ribbons, packDraws, packBought }
    expect(toSave(state)).toEqual({
      ...V1,
      ...fresh,
      version: SAVE_VERSION,
      ...emptyLedger(),
      plots: { [String(tileIndex(4, 6))]: V1.plots['244'] },
      objects: {},
      chests: {},
      clearHome: true,
      pens: {},
      trees: {},
      decor: {},
      machines: {},
      mostPlayers: 1,
      players: V1.players.map((p) => ({ ...p, today: zeroTally(), thisSeason: zeroTally(), casts: 0, thisYear: zeroTally(), coat: 'own' })),
    })
    expect(JSON.stringify(state.plots) + JSON.stringify(state.bin) + JSON.stringify(state.absent)).not.toContain('rarity')
    expect(JSON.stringify(V1)).toBe(before)
  })

  it('AL-AC-18 broken version 1 player lists are refused, not thrown', () => {
    for (const list of [undefined, null, {}, 'ana', [null], ['ana'], [7]]) expect(fromSave({ ...V1, players: list })).toBeNull()
  })

  it('AL-AC-18 a round trip is equal, rarities and tallies included', () => {
    const save = almanacSave()
    const loaded = fromSave(save)
    if (loaded === null) throw new Error('the save was refused')
    expect(toSave(loaded)).toEqual(save)
  })

  it('the save shares nothing with the state', () => {
    const state = almanacState()
    const before = JSON.stringify(state)
    const save = toSave(state)
    save.settings.energy = 100
    save.upgrades.hoe = 3
    save.channels.push(1)
    save.orders.progress[0] = 0
    save.ribbons.spring = 7
    for (const p of save.players) p.today.earned = 1
    expect(JSON.stringify(state)).toBe(before)
  })

  it('AL-AC-18 every invalid new field gives null', () => {
    const oneUpgrade = (hoe: unknown) => ({ hoe, wateringCan: 1, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 })
    const oneRibbon = (spring: unknown) => ({ spring, summer: 0, autumn: 0, winter: 0 })
    const bad: Record<string, unknown[]> = {
      settings: [null, [], {}, { ...DEFAULT_SETTINGS, energy: 120 }, { ...DEFAULT_SETTINGS, weather: undefined }],
      upgrades: [null, [1, 1, 1, 1], { hoe: 1, wateringCan: 1, basket: 1 }, ...[0, 4, 1.5, '1'].map(oneUpgrade)],
      ribbons: [null, {}, ...[-1, 10000, 0.5, '0'].map(oneRibbon)],
      packDraws: [-1, 1000000000, 0.5, '0', null],
      packBought: [0, 1, 'true', null],
      channels: [
        null,
        {},
        [CHANNEL_PATH, CHANNEL_SOIL],
        [CHANNEL_SOIL, CHANNEL_SOIL],
        [-1],
        [CHANNEL_SOIL + 0.5],
        [String(CHANNEL_SOIL)],
        [MAP_W * MAP_H],
        [0], // a tree
        [5 * MAP_W + 4], // a spawn tile
        [4 * MAP_W + 16], // the quest board
        [Number(indexOf(SOIL_A))], // a plot
      ],
    }
    for (const [key, values] of Object.entries(bad)) for (const value of values) rejects((s) => (s[key] = value))
  })

  it('AL-AC-18 orders: size 1..4, five entries, each an integer from 0', () => {
    const full = almanacState().orders.progress
    for (const size of [0, 5, 1.5, '3', null]) rejects((s) => (s.orders = { size, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } }))
    for (const progress of [null, {}, [0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, '0'], [0, 0, 0.5, 0, 0], [-1, 0, 0, 0, 0]]) {
      rejects((s) => (s.orders = { size: 3, progress, animals: 0, extras: { catch: false, make: false } }))
    }
    rejects((s) => (s.orders = { size: 3, progress: [...full.slice(0, 4), MAX_TALLY + 1], animals: 0, extras: { catch: false, make: false } }))
  })

  it('LG-AC-23 order progress above its amount is cut to it on load, and stays done without paying again', () => {
    const load = (progress: number[], size = 3) => {
      const state = fromSave({ ...almanacSave(), orders: { size, progress, animals: 0, extras: { catch: false, make: false } } })
      if (state === null) throw new Error('the save was refused')
      return state
    }
    const full = almanacState().orders.progress
    const below = full.map((n) => n - 1)
    expect(load(full).orders.progress).toEqual(full)
    expect(load(below).orders.progress).toEqual(below)
    full.forEach((_, i) => {
      const at = (extra: number) => below.map((n, j) => (i === j ? n + 1 + extra : n))
      expect(load(at(1)).orders.progress).toEqual(at(0))
    })

    // The board of a smaller farm has lower amounts, as after a balance change.
    const cut = load(full, 1)
    expect(cut.orders.progress).toEqual(boardOf(cut.seed, cut.year, cut.season, 1, cut.settings).map((o) => o.amount))
    const saved = toSave(cut)
    expect(toSave(fromSave(saved) as FarmState)).toEqual(saved)
    const events: GameEvent[] = []
    countHarvest(cut, 1, events)
    countBigDay(cut, MAX_TALLY, cut.time, events)
    expect(events).toEqual([])
    expect(toSave(cut)).toEqual(saved)

    const off = fromSave({ ...sampleSave(), settings: { ...DEFAULT_SETTINGS, orders: 'off' }, orders: { size: 1, progress: [0, 0, 0, 1, 0], animals: 0, extras: { catch: false, make: false } } })
    expect(off?.orders.progress).toEqual([0, 0, 0, 0, 0])
  })

  it('AL-AC-18 rarity: only listed ones above common, only on produce and ripe crops; bin unique by item and rarity', () => {
    const slot = (stack: unknown) => (s: Record<string, unknown>) => ((players(s)[0]!.inventory as unknown[])[5] = stack)
    const crop = (days: number, withered: boolean, rarity: unknown) => (s: Record<string, unknown>) =>
      (plots(s)[indexOf(SOIL_B)] = { watered: false, crop: { kind: 'sunpod', days, withered, rarity } })
    for (const rarity of ['common', 'shiny', 1, null, '']) {
      rejects(slot({ item: 'dewbulb', count: 1, rarity }))
      rejects((s) => (s.bin = [{ item: 'dewbulb', count: 1, rarity }]))
      rejects(crop(4, false, rarity))
    }
    for (const item of ['dewbulbSeed', 'hoe', 'channel']) rejects(slot({ item, count: 1, rarity: 'rare' }))
    rejects(crop(3, false, 'rare'))
    rejects(crop(4, true, 'rare'))
    rejects((s) => (s.bin = [{ item: 'dewbulb', count: 1, rarity: 'rare' }, { item: 'dewbulb', count: 2, rarity: 'rare' }]))
  })

  it('AL-AC-18 tallies: six integers 0..MAX_TALLY in both', () => {
    for (const key of ['today', 'thisSeason']) {
      for (const value of [undefined, null, [], {}, ...[-1, 1000000000, 0.5, '1'].map((earned) => ({ ...zeroTally(), earned }))]) {
        rejects((s) => (players(s)[0]![key] = value))
      }
    }
  })

  it("AL-AC-32, AL-AC-35 day, clockMs and energy are checked against the farm's own settings", () => {
    rejects((s) => (s.day = 15))
    rejects((s) => (s.clockMs = 16 * 60000))
    rejects((s) => (players(s)[0]!.energy = 241))
    expectRejected((s) => (players(s)[0]!.energy = 150))
    expectRejected((s) => Object.assign(s, { settings: { ...DEFAULT_SETTINGS, dayMinutes: 6 }, clockMs: 6 * 60000 }))
  })
})
