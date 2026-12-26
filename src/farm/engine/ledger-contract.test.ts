// The Ledger contract: every switch is on, what the engine does with them all off, and the shared wiring. The main session owns this file.
// It must stay green when the lanes fill in their modules, so it asks the stubs only for answers that never change.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isProduceId } from './common.ts'
import * as constants from './constants.ts'
import { advance, createFarm } from './farm.ts'
import { canonicalJson, fnv1a } from './hash.ts'
import { isIntent } from './intents.ts'
import { logItems, logRarities } from './log.ts'
import { rarityAt } from './rarity.ts'
import { fromSave, isPlayerRecord, playerRecord, toSave } from './save.ts'
import { skillLevel } from './skills.ts'
import { sealTallies } from './tallies.ts'
import { addAbsent, addPlayer, eventsOfType, eventTypes, joinIntent, makeState, slotsWith, SWITCHES_OFF } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, ItemId, SkillLine, WorldSettings } from './types.ts'

const FULL = { field: 4500, stock: 4500, water: 4500, workshop: 4500 }
const NEW_FARM = { skills: { field: 0, stock: 0, water: 0, workshop: 0 }, log: [], goals: { size: 1, progress: [0, 0, 0, 0, 0] }, stamps: 0, house: 'plain' }
const paint: Intent = { type: 'paintHouse', t: 0, playerId: 'p1', colour: 'meadow' }
const wear: Intent = { type: 'wearCoat', t: 0, playerId: 'p1', colour: 'rust' }

/** A farm on winter's last night with p1 in bed, p2 away and something in the bin. */
function lastNight(): FarmState {
  const state = makeState({ season: 'winter', day: 7 })
  addPlayer(state, 'p1', { asleep: true, today: { tilled: 1 }, thisYear: { tilled: 9 } })
  addAbsent(state, 'p2', { thisYear: { ...state.players.p1!.thisYear, tilled: 4 } })
  state.bin = [{ item: 'dewbulb', count: 2, rarity: 'rare' }, { item: 'sunpod', count: 3 }]
  state.goals = { size: 2, progress: [1, 2, 3, 4, 5] }
  return state
}

const BEDTIME = 10_000
/** The first free slot of a new bag, without and with the two clearing tools. */
const PRODUCE_SLOTS = [3, 5]
const OLD_SWITCHES = Object.fromEntries(
  (['OVERGROWTH_ON', 'CLEARING_TOOLS_ON', 'WILD_SEEDS_ON', 'STORAGE_ON', 'PENS_ON', 'ORCHARD_ON', 'COMPOST_ON', 'DECOR_ON', 'STOCK_ORDERS_ON', 'FISHING_ON', 'MACHINES_ON', 'PANTRY_ORDERS_ON'] as const).map((key) => [key, true]),
)

/** Two players over a whole year and one night more: they farm on the first days, ship and deliver on day 4, which ends by force, then sleep. */
function yearLog(): { log: Intent[]; until: number } {
  const log: Intent[] = []
  let start = 0
  const add = (dt: number, playerId: string, intent: object) => log.push({ t: start + dt, playerId, ...intent } as Intent)
  const use = (dt: number, item: number) => {
    for (const [id, tx] of [['ana', 4], ['bo', 6]] as const) {
      add(dt, id, { type: 'selectSlot', slot: item })
      add(dt, id, { type: 'useItem', tx, ty: 6 })
    }
  }
  const walk = (dt: number, id: string, dx: number, dy: number) => add(dt, id, { type: 'move', dx, dy, run: false })
  add(0, 'ana', { type: 'join', name: 'Ana', record: null })
  add(0, 'bo', { type: 'join', name: 'Bo', record: null })
  for (let day = 0; day < 29; day++) {
    if (day === 0 || day === 4) [0, 2].forEach((slot, i) => use(10 + 20 * i, slot))
    if (day < 8 && day !== 3) use(100, 1)
    if (day === 3 || day === 7) {
      add(110, 'ana', { type: 'harvest', tx: 4, ty: 6 })
      add(110, 'bo', { type: 'harvest', tx: 6, ty: 6 })
    }
    if (day === 3) {
      walk(120, 'bo', 0, 1)
      walk(130, 'bo', 0, 0)
      for (const dt of [600, 610]) walk(dt, 'ana', 1, 0) // to (21,5), below the bin
      walk(4800, 'ana', 0, 0)
      for (const slot of PRODUCE_SLOTS) add(5200, 'ana', { type: 'ship', slot, count: 1 })
      for (const dt of [5300, 5310]) walk(dt, 'bo', 1, 0) // to (15,6), then up below the board
      walk(7500, 'bo', 0, -1)
      walk(7800, 'bo', 0, 0)
      for (const order of [0, 1, 2]) for (const slot of PRODUCE_SLOTS) add(8300, 'bo', { type: 'deliver', order, slot, count: 1 })
      start += constants.MS_PER_DAY
    } else {
      for (const id of ['ana', 'bo']) add(BEDTIME, id, { type: 'sleep' })
      start += BEDTIME + constants.TICK_MS
    }
  }
  return { log, until: start }
}

/** The hash without what this update adds, so it can be compared with the engine as it was before. */
function oldHash(state: FarmState, events: GameEvent[]): string {
  const copy = JSON.parse(JSON.stringify({ state, events })) as { state: Record<string, unknown>; events: Record<string, unknown>[] }
  const drop = (from: Record<string, unknown>, keys: string[]) => keys.forEach((key) => delete from[key])
  drop(copy.state, ['skills', 'log', 'goals', 'stamps', 'house'])
  for (const records of [copy.state.players, copy.state.absent]) for (const r of Object.values(records as Record<string, Record<string, unknown>>)) drop(r, ['thisYear', 'coat'])
  for (const event of copy.events) drop(event, ['skillUps', 'yearEnd'])
  return fnv1a(canonicalJson(copy))
}

describe('ledger switches (ledger.md, pull requests)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  async function engineOff() {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, ...SWITCHES_OFF }))
    return { ...(await import('./farm.ts')), ...(await import('./skills.ts')), ...(await import('./settings.ts')) }
  }

  it('are all on', () => {
    const { SKILLS_ON, LOG_ON, YEAR_GOALS_ON } = constants
    expect([SKILLS_ON, LOG_ON, YEAR_GOALS_ON]).toEqual([true, true, true])
  })

  it('off: colours are refused, whatever the stamps', async () => {
    const { validateIntent } = await engineOff()
    const state = Object.assign(makeState(), { stamps: 20 })
    addPlayer(state, 'p1')
    expect([paint, wear].map((intent) => validateIntent(state, intent))).toEqual(['notUsable', 'notUsable'])
  })

  it('off: full skills change no energy, speed, rarity or machine time', async () => {
    const { machineMinutes, maxEnergy, moveSpeedUnits, rareExtra } = await engineOff()
    const state = Object.assign(makeState(), { skills: { ...FULL } })
    expect([maxEnergy(state), rareExtra(state, 'field'), machineMinutes(state, 'pulpPress')]).toEqual([100, 0, 360])
    expect([moveSpeedUnits(state.settings, false, state.skills), moveSpeedUnits(state.settings, true, state.skills)]).toEqual([40, 72])
  })

  it("off: a year's end books nothing and reports nothing, but the year's tallies start again", async () => {
    const { advance } = await engineOff()
    const state = lastNight()
    const [ended] = eventsOfType(advance(state, [], 10), 'dayEnded')
    expect(ended).toMatchObject({ earnings: 240, skillUps: [], yearEnd: null })
    expect(state).toMatchObject({ ...NEW_FARM, goals: { size: 2, progress: [1, 2, 3, 4, 5] } })
    expect([state.players.p1?.thisYear.tilled, state.absent.p2?.thisYear.tilled]).toEqual([0, 0])
  })
})

describe('with the switches off the game is as before', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  // The farm has the 100 energy that was the default then. The second hash moved once since, with the patches of clearing.md rule 3.4: only the weeds that came back differ.
  it.each([['every older feature off too', {}, '94679ce1'], ['every older feature on', OLD_SWITCHES, '5c50e40c']])('a replay over a year gives the hash of the engine before this update, %s', async (_, older, hash) => {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, ...SWITCHES_OFF, ...older, DEFAULT_SETTINGS: { ...constants.DEFAULT_SETTINGS, energy: 100 } }))
    const { replay } = await import('./replay.ts')
    const { log, until } = yearLog()
    const { state, events } = replay(3, log, until)
    const seen = new Set(events.map((e) => e.type))
    for (const type of ['harvested', 'shipped', 'delivered', 'seasonChanged']) expect(seen).toContain(type)
    expect([state.year, state.season, state.day]).toEqual([2, 'spring', 2])
    expect(oldHash(state, events)).toBe(hash)
  })
})

describe('the shape of the new intents, tables and state', () => {
  it('isIntent takes the listed colours only', () => {
    expect(constants.HOUSE_COLOURS.every((colour) => isIntent({ ...paint, colour }))).toBe(true)
    expect(constants.COAT_COLOURS.every((colour) => isIntent({ ...wear, colour }))).toBe(true)
    for (const colour of ['rust', 'red', '', 0, null, undefined, 'toString']) expect(isIntent({ ...paint, colour })).toBe(false)
    for (const colour of ['meadow', 'red', 1, undefined]) expect(isIntent({ ...wear, colour })).toBe(false)
  })

  it('the tables name each colour, line and level once, and no two rewards open at the same count (LG-AC-3, LG-AC-37)', () => {
    const { HOUSE_COLOURS, HOUSE_STAMPS, COAT_COLOURS, COAT_STAMPS, SKILL_LINES, SKILL_PERKS, SKILL_LEVELS, WORK } = constants
    expect([Object.keys(HOUSE_STAMPS), Object.keys(COAT_STAMPS), Object.keys(SKILL_PERKS)]).toEqual([HOUSE_COLOURS, COAT_COLOURS, SKILL_LINES])
    const counts = [...Object.values(HOUSE_STAMPS), ...Object.values(COAT_STAMPS)].filter((n) => n > 0)
    expect(counts.sort((a, b) => a - b)).toEqual([2, 3, 5, 7, 9, 11, 14, 16, 18, 20])
    for (const line of SKILL_LINES) {
      expect(SKILL_PERKS[line]).toHaveLength(SKILL_LEVELS.length)
      expect(Object.values(WORK).some((work) => work.line === line)).toBe(true)
    }
    // Rule 4.10: the fields that goal 3 draws from, in this order.
    expect(Object.entries(WORK).filter(([, work]) => work.repeats).map(([field]) => field)).toEqual(['planted', 'watered', 'harvested', 'tended', 'collected', 'fished', 'made'])
  })

  it('YEAR_SALT is no other stream', () => {
    const salts = Object.entries(constants).filter(([name]) => name.endsWith('_SALT')).map(([, value]) => value)
    expect(new Set(salts).size).toBe(salts.length)
  })

  it('LG-AC-11 every product is in exactly one category, and nothing else is in any', () => {
    const all = constants.LOG_CATEGORIES.map(({ id }) => logItems(id))
    expect(all.map((items) => items.length)).toEqual([16, 3, 3, 10, 51])
    expect(all.flat().sort()).toEqual((Object.keys(constants.ITEM_NAMES) as ItemId[]).filter(isProduceId).sort())
    expect([logRarities(makeState()).length, logRarities(makeState({ settings: { rarity: 'off' } }))]).toEqual([5, ['common']])
  })

  it('a new farm round-trips, and a version 5 save gains the new fields and keeps the rest (rule 9.2)', () => {
    const state = createFarm(7)
    advance(state, [joinIntent(0, 'p1'), joinIntent(0, 'p2')], 10)
    const save = toSave(state)
    expect(save).toMatchObject({ version: constants.SAVE_VERSION, ...NEW_FARM })
    expect(toSave(fromSave(save) as FarmState)).toEqual(save)

    const v5 = JSON.parse(JSON.stringify({ ...save, version: 5 })) as Record<string, unknown> & typeof save
    for (const key of Object.keys(NEW_FARM)) delete v5[key]
    for (const p of v5.players as Partial<(typeof v5.players)[0]>[]) {
      delete p.thisYear
      delete p.coat
    }
    v5.players[0]!.thisSeason.tilled = 6
    const before = JSON.stringify(v5)
    const loaded = toSave(fromSave(v5) as FarmState)
    expect(loaded.players.map((p) => [p.thisYear.tilled, p.thisSeason.tilled, p.coat])).toEqual([[6, 6, 'own'], [0, 0, 'own']])
    loaded.players[0]!.thisYear.tilled = 0
    loaded.players[0]!.thisSeason.tilled = 0
    expect(loaded).toEqual(save)
    expect(JSON.stringify(v5)).toBe(before)
    expect(fromSave({ ...v5, players: null })).toBeNull()
  })

  it('a record needs its year and a listed coat, and keeps both through leaving and coming back', () => {
    const state = makeState()
    Object.assign(addPlayer(state, 'p1', { thisYear: { made: 3 } }), { coat: 'dusk' })
    const record = playerRecord(state, 'p1')
    expect([isPlayerRecord(record), isPlayerRecord({ ...record, coat: 'red' }), isPlayerRecord({ ...record, thisYear: {} })]).toEqual([true, false, false])
    advance(state, [{ type: 'leave', t: 0, playerId: 'p1' }, joinIntent(0, 'p1')], 10)
    expect(state.players.p1).toMatchObject({ coat: 'dusk', thisYear: { made: 3 } })
  })

  it('toSave copies the new fields and shares nothing', () => {
    const state = Object.assign(makeState(), { skills: { ...FULL }, log: [{ item: 'dewbulb', count: 3, rarity: 'rare' }], goals: { size: 2, progress: [1, 2, 3, 4, 5] }, stamps: 4, house: 'meadow' })
    const save = toSave(state)
    const { skills, log, goals, stamps, house } = save
    expect({ ...state, skills, log, goals, stamps, house }).toEqual(state)
    const before = JSON.stringify(state)
    save.skills.field = 0
    save.log[0]!.count = 9
    save.goals.progress[0] = 9
    expect(JSON.stringify(state)).toBe(before)
  })

  it("sealTallies takes today's work out of the year too (almanac.md rule 6.4)", () => {
    const state = makeState()
    addPlayer(state, 'p1', { today: { tilled: 2 }, thisSeason: { tilled: 5 }, thisYear: { tilled: 7 } })
    expect(sealTallies(toSave(state)).players[0]).toMatchObject({ today: { tilled: 0 }, thisSeason: { tilled: 3 }, thisYear: { tilled: 5 } })
  })
})

describe('what is real already', () => {
  it('LG-AC-1 skillLevel', () => {
    expect([0, 99, 100, 349, 350, 4500, 65535].map(skillLevel)).toEqual([0, 0, 1, 1, 2, 5, 5])
  })

  it('LG-AC-6 `extra` lifts only `rare`, never past full luck, and does nothing at luck 0 (rule 2.3)', () => {
    const at = (r: number, luck = 1) => [0, 10, 20].map((extra) => rarityAt(r, luck, extra))
    expect(at(59)).toEqual(['epic', 'epic', 'epic'])
    expect(at(220)).toEqual(['common', 'rare', 'rare'])
    expect(at(230)).toEqual(['common', 'common', 'rare'])
    expect(at(0, 0)).toEqual(['common', 'common', 'common'])
    for (let r = 0; r < 1000; r++) expect(rarityAt(r, constants.MAX_LUCK, 20)).toBe(rarityAt(r, constants.MAX_LUCK))
  })
})

describe('the wiring with the switches on', () => {
  const MODULES = ['./constants.ts', './log.ts', './skills.ts', './year-goals.ts']
  afterEach(() => {
    for (const module of MODULES) vi.doUnmock(module)
    vi.resetModules()
  })

  async function engineOn(edit: Partial<typeof constants> = {}) {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, SKILLS_ON: true, LOG_ON: true, YEAR_GOALS_ON: true, ...edit }))
    return { ...(await import('./farm.ts')), ...(await import('./skills.ts')), ...(await import('./settings.ts')) }
  }

  it('LG-AC-5, 8, 10 the perks reach energy, speed, rarity and machines inside their caps', async () => {
    const { maxEnergy, moveSpeedUnits, rareExtra, machineMinutes } = await engineOn()
    const withXp = (skills: Partial<Record<SkillLine, number>>, settings?: Partial<WorldSettings>) => Object.assign(makeState({ settings }), { skills: { ...NEW_FARM.skills, ...skills } })
    expect([maxEnergy(withXp({ field: 100 })), maxEnergy(withXp(FULL)), maxEnergy(withXp(FULL, { energy: 200 }))]).toEqual([104, 132, 232])
    expect([rareExtra(withXp({ stock: 4500 }), 'field'), rareExtra(withXp({ field: 350 }), 'field'), rareExtra(withXp(FULL), 'water')]).toEqual([0, 10, 20])
    expect([0, 350, 1000, 4500].map((workshop) => machineMinutes(withXp({ workshop }), 'pulpPress'))).toEqual([360, 342, 324, 306])

    const speedPerks = [{}, { field: 1000 }, { field: 1000, stock: 1000 }, FULL]
    const ticks = (moveSpeed: WorldSettings['moveSpeed'], run: boolean) =>
      speedPerks.map((xp) => Math.ceil(constants.UNITS_PER_TILE / moveSpeedUnits({ ...constants.DEFAULT_SETTINGS, moveSpeed }, run, withXp(xp).skills)))
    expect((['slow', 'normal', 'brisk', 'fast'] as const).map((speed) => [ticks(speed, false), ticks(speed, true)])).toEqual([
      [[40, 36, 33, 30], [23, 21, 20, 19]],
      [[25, 24, 22, 21], [14, 14, 13, 13]],
      [[20, 19, 18, 17], [13, 13, 13, 13]],
      [[13, 13, 13, 13], [13, 13, 13, 13]],
    ])
  })

  it('a join, a night, a zestroot and a step use the farm-wide perks', async () => {
    const { advance } = await engineOn()
    const farm = () => Object.assign(makeState({ settings: { weather: 'off' } }), { skills: { ...FULL } })
    const joined = farm()
    advance(joined, [joinIntent(0, 'p1'), { type: 'move', t: 0, playerId: 'p1', dx: 0, dy: 1, run: false }], 10)
    expect(joined.players.p1).toMatchObject({ energy: 132, y: 5500 + 2 * 49 }) // the intent and the tick each move it

    const night = farm()
    night.clockMs = constants.MS_PER_DAY - constants.TICK_MS
    addPlayer(night, 'p1', { asleep: true })
    addPlayer(night, 'p2')
    addAbsent(night, 'p3')
    advance(night, [], 10)
    expect([night.players.p1?.energy, night.players.p2?.energy, night.absent.p3?.energy]).toEqual([132, 66, 132])

    const picked = farm()
    addPlayer(picked, 'p1', { tile: { x: 10, y: 10 }, energy: 125 })
    picked.plots[String(10 * constants.MAP_W + 11)] = { watered: false, crop: { kind: 'zestroot', days: 3, withered: false } }
    advance(picked, [{ type: 'harvest', t: 0, playerId: 'p1', tx: 11, ty: 10 }], 10)
    expect(picked.players.p1?.energy).toBe(132)
  })

  it('each roll asks its own line: crops field, trees and pens stock, fish water (rule 2.1)', async () => {
    await engineOn()
    const { growTiles } = await import('./crop-effects.ts')
    const { growTrees } = await import('./orchard.ts')
    const { endPensDay } = await import('./stock.ts')
    const { catchOf } = await import('./fishing.ts')
    const tile = 10 * constants.MAP_W + 11
    const rolls: Record<string, [SkillLine, (state: FarmState) => string]> = {
      crop: ['field', (state) => {
        state.plots[tile] = { watered: true, crop: { kind: 'dewbulb', days: 2, withered: false } }
        growTiles(state, [tile], 1)
        return state.plots[tile]?.crop?.rarity ?? 'common'
      }],
      tree: ['stock', (state) => {
        state.trees[tile] = { kind: 'veilpear', days: 6 }
        growTrees(state)
        return state.trees[tile]?.rarity ?? 'common'
      }],
      pen: ['stock', (state) => {
        state.pens[tile] = { species: 'quibbin', trough: 1, animals: [{ happiness: 40, tended: true, product: null }] }
        endPensDay(state)
        return state.pens[tile]?.animals[0]?.product ?? 'none'
      }],
      fish: ['water', (state) => catchOf(state, addPlayer(state, 'p1'), { tx: 33, ty: 2, biteAt: 0 }, 2).rarity],
    }
    for (const [name, [own, roll]] of Object.entries(rolls)) {
      const seeds = Array.from({ length: 300 }, (_, seed) => seed)
      const rare = (skills: Partial<Record<SkillLine, number>>) => seeds.filter((seed) => roll(Object.assign(makeState({ seed }), { skills: { ...NEW_FARM.skills, ...skills } })) === 'rare').length
      expect(rare({ [own]: 4500 }), name).toBeGreaterThan(rare({}))
      expect(rare({ ...FULL, [own]: 0 }), name).toBe(rare({}))
    }
  })

  it('a machine keeps the time of its loading (LG-AC-10)', async () => {
    const { advance } = await engineOn({ MACHINES_ON: true })
    const state = Object.assign(makeState(), { skills: { ...FULL } })
    addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, inventory: slotsWith({ 0: { item: 'dewbulb', count: 1 } }) })
    const tile = String(10 * constants.MAP_W + 11)
    state.machines[tile] = { kind: 'pulpPress', load: null }
    advance(state, [{ type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 }], 10)
    expect(state.machines[tile]?.load?.readyAt).toBe(306)
  })

  it("winter's last night gives the old year in `yearEnd`, then goals and tallies start again; another season's end gives null (LG-AC-17)", async () => {
    const { advance } = await engineOn()
    const state = Object.assign(lastNight(), { bin: [] })
    addPlayer(state, 'p0', { asleep: true })
    const events = advance(state, [], 10)
    expect(eventTypes(events)).toEqual(['dayEnded', 'seasonChanged'])
    const yearEnd = eventsOfType(events, 'dayEnded')[0]?.yearEnd
    expect(yearEnd).toMatchObject({ year: 1, size: 2 })
    expect(yearEnd?.tallies.map((row) => [row.playerId, row.tilled])).toEqual([['p0', 0], ['p1', 9], ['p2', 4]])
    expect(state.goals).toEqual({ size: 2, progress: [0, 0, 0, 0, 0] })
    expect([state.players.p1?.thisYear.tilled, state.absent.p2?.thisYear.tilled]).toEqual([0, 0])

    const autumn = Object.assign(lastNight(), { season: 'autumn', bin: [] })
    expect(eventsOfType(advance(autumn, [], 10), 'dayEnded')[0]?.yearEnd).toBeNull()
    expect(autumn.goals.size).toBe(2)
    expect(autumn.players.p1?.thisYear.tilled).toBe(9)
  })

  it('the night runs in the order of rule 5: each bin line to the log and the goals, the work, the XP, then energy', async () => {
    const calls: unknown[] = []
    vi.doMock('./log.ts', async (original) => ({ ...(await original<object>()), writeLog: (_: FarmState, ...args: unknown[]) => calls.push(['log', ...args]) }))
    vi.doMock('./year-goals.ts', async (original) => ({
      ...(await original<object>()),
      countBooked: (_: FarmState, item: unknown, rarity: unknown, count: unknown, t: unknown) => calls.push(['goals', item, rarity, count, t]),
      countWork: ({ players, year }: FarmState, t: unknown) => calls.push(['work', players.p1?.today.tilled, year, t]),
    }))
    vi.doMock('./skills.ts', async (original) => ({
      ...(await original<object>()),
      addDayXp: (state: FarmState) => {
        calls.push(['xp', state.players.p1?.today.tilled])
        state.skills.field = 100
        return [{ line: 'field', level: 1 }]
      },
    }))
    const { advance } = await engineOn()
    const state = lastNight()
    const [ended] = eventsOfType(advance(state, [], 10), 'dayEnded')
    expect(calls).toEqual([
      ['log', 'dewbulb', 'rare', 2],
      ['goals', 'dewbulb', 'rare', 2, 10],
      ['log', 'sunpod', 'common', 3],
      ['goals', 'sunpod', 'common', 3, 10],
      ['work', 1, 1, 10],
      ['xp', 1],
    ])
    expect(ended?.skillUps).toEqual([{ line: 'field', level: 1 }])
    expect(state.players.p1?.energy).toBe(104)
  })

  it('a delivery books what the order took, after its own events (rule 5)', async () => {
    const calls: unknown[] = []
    vi.doMock('./log.ts', async (original) => ({ ...(await original<object>()), writeLog: (_: FarmState, ...args: unknown[]) => calls.push(args) }))
    vi.doMock('./year-goals.ts', async (original) => ({
      ...(await original<object>()),
      countBooked: (_: FarmState, item: string, rarity: string, count: number, t: number, events: GameEvent[]) => calls.push([item, rarity, count, t, eventTypes(events)]),
    }))
    const { advance } = await engineOn()
    const { currentBoard } = await import('./orders.ts')
    const state = makeState()
    const order = currentBoard(state)[0]
    if (order?.kind !== 'deliver') throw new Error('order 0 is a delivery')
    addPlayer(state, 'p1', { tile: { x: 16, y: 5 }, inventory: slotsWith({ 0: { item: order.crop, count: 99, rarity: 'epic' } }) })
    advance(state, [{ type: 'deliver', t: 0, playerId: 'p1', order: 0, slot: 0, count: 99 }], 10)
    expect(calls).toEqual([
      [order.crop, 'epic', order.amount],
      [order.crop, 'epic', order.amount, 0, ['delivered', 'orderDone']],
    ])
  })
})
