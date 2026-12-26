// The version 5 to 6 migration and the checks and cuts of the Ledger fields (specs/farm/ledger.md rules 9.2 to 9.6), with every switch on. Whole old
// saves are in save-compat.test.ts, the biggest farm in save-stock.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { isProduceId } from './common.ts'
import { COAT_COLOURS, ENERGY_SLACK, GOALS_PER_YEAR, HOUSE_COLOURS, ITEM_NAMES, MAX_LOG_COUNT, MAX_STAMPS, MAX_TALLY, RARITIES, SKILL_LINES, SKILL_PERKS } from './constants.ts'
import { bookItem } from './ledger.ts'
import { withRarity } from './rarity.ts'
import { addLedgerFields } from './save-ledger.ts'
import { fromSave, isPlayerRecord, toSave } from './save.ts'
import { addAbsent, makeState } from './test-helpers.ts'
import type { FarmState, GameEvent, ItemId, WorldSettings } from './types.ts'
import { currentGoals } from './year-goals.ts'

vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
  STORAGE_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
  STOCK_ORDERS_ON: true,
  FISHING_ON: true,
  MACHINES_ON: true,
  PANTRY_ORDERS_ON: true,
  SKILLS_ON: true,
  LOG_ON: true,
  YEAR_GOALS_ON: true,
}))

type Json = Record<string, Record<string, unknown>>
const copy = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json
const PRODUCE = (Object.keys(ITEM_NAMES) as ItemId[]).filter(isProduceId)
const NOT_COUNTS = [undefined, null, -1, 0.5, '1', NaN]
const OVER = Array.from({ length: GOALS_PER_YEAR }, () => MAX_TALLY)
const amountsOf = (state: FarmState): number[] => currentGoals(state).map((goal) => goal.amount)

/** Something in every Ledger field: each line at another level, one goal done and four short, a painted house, two coats. */
function ledgerState(settings: Partial<WorldSettings> = {}): FarmState {
  const state = makeState({ year: 2, season: 'autumn', settings })
  state.skills = { field: 4500, stock: 0, water: 349, workshop: 2200 }
  state.log = [
    { item: 'dewbulb', count: 96 },
    { item: 'quibbinEgg', count: MAX_LOG_COUNT, rarity: 'mythic' },
    { item: 'dewbulb', count: 1, rarity: 'rare' },
  ]
  state.goals.size = 3
  state.goals.progress = Array.from({ length: GOALS_PER_YEAR }, (_, i) => Math.max(0, (amountsOf(state)[i] ?? 0) - i))
  state.stamps = 7
  state.house = 'pond'
  // field and workshop give two energy perks each, water one: 5 * 4.
  addAbsent(state, 'p1', { energy: state.settings.energy + 20, coat: 'spruce', thisYear: { ...makeTally(), made: MAX_TALLY } })
  addAbsent(state, 'p2')
  return state
}

function makeTally() {
  return { earned: 1, tilled: 2, planted: 3, watered: 4, harvested: 5, cleared: 6, tended: 7, collected: 8, fished: 9, made: 10 }
}

function load(edit: (save: Json) => void = () => undefined): FarmState | null {
  const save = copy(toSave(ledgerState()))
  edit(save)
  return fromSave(save)
}
const loadWith = (fields: object) => load((s) => Object.assign(s, fields))
const loadPlayer = (fields: object) => load((s) => Object.assign((s.players as unknown as Json[])[0]!, fields))

describe('the version 5 to 6 migration (rule 9.2)', () => {
  it('changes nothing but the new fields, and does not edit its input', () => {
    const v5 = { version: 5, gold: 7, orders: { size: 3 }, players: [{ id: 'a', today: { made: 1 }, thisSeason: { made: 4 } }] }
    const before = JSON.stringify(v5)
    const v6 = addLedgerFields(v5) as typeof v5 & { players: { thisYear: object }[] }
    expect(v6).toEqual({
      ...v5,
      version: 6,
      players: [{ ...v5.players[0], thisYear: { made: 4 }, coat: 'own' }],
      skills: { field: 0, stock: 0, water: 0, workshop: 0 },
      log: [],
      goals: { size: 1, progress: [0, 0, 0, 0, 0] },
      stamps: 0,
      house: 'plain',
    })
    expect(v6.players[0]!.thisYear).not.toBe(v6.players[0]!.thisSeason)
    expect(JSON.stringify(v5)).toBe(before)
  })

  it('a wrong shape refuses the save', () => {
    const v5 = { ...toSave(ledgerState()), version: 5 }
    expect(fromSave(v5)).not.toBeNull()
    for (const players of [undefined, null, {}, 'x', [null], [{}], [{ ...v5.players[0], thisSeason: undefined }]]) expect(fromSave({ ...v5, players })).toBeNull()
  })
})

describe('Ledger fields in a save (rule 9.3)', () => {
  it.each([{}, { rarity: 'off' }, { orders: 'off' }, { orders: 'hard', seasonDays: 14, energy: 200 }] as const)('LG-AC-20 a round trip is equal and shares nothing, with settings %j', (settings) => {
    const save = toSave(ledgerState(settings))
    const loaded = fromSave(save) as FarmState
    save.skills.field = 1
    save.log[0]!.count = 1
    save.goals.progress[4] = 1
    save.players[0]!.thisYear.made = 1
    expect(loaded).toEqual(ledgerState(settings))
  })

  it('LG-AC-20 every product at every rarity, every level, stamp count, house and coat round-trips', () => {
    const log = PRODUCE.flatMap((item) => RARITIES.map((rarity) => withRarity({ item, count: MAX_LOG_COUNT }, rarity)))
    expect(loadWith({ log })?.log).toEqual(log)
    for (const line of SKILL_LINES) for (const xp of [0, 1, 99, 100, 4499, 4500]) expect(load((s) => (s.skills![line] = xp))?.skills[line]).toBe(xp)
    for (const stamps of [0, 1, 20, MAX_STAMPS]) expect(loadWith({ stamps })?.stamps).toBe(stamps)
    for (const size of [1, 2, 3, 4]) expect(loadWith({ goals: { size, progress: [0, 0, 0, 0, 0] } })?.goals.size).toBe(size)
  })

  it('rule 9.3d a colour or coat is kept, also when its stamps are missing', () => {
    for (const house of HOUSE_COLOURS) expect(loadWith({ house, stamps: 0 })?.house).toBe(house)
    for (const coat of COAT_COLOURS) expect(load((s) => Object.assign((Object.assign(s, { stamps: 0 }).players as unknown as Json[])[0]!, { coat }))?.absent.p1?.coat).toBe(coat)
  })

  it('LG-AC-21 every invalid field gives null', () => {
    for (const key of ['skills', 'log', 'goals', 'stamps', 'house']) for (const value of [undefined, null, 'x', {}, true]) expect(loadWith({ [key]: value })).toBeNull()
    for (const line of SKILL_LINES) for (const xp of [...NOT_COUNTS, 65536]) expect(load((s) => (s.skills![line] = xp))).toBeNull()
    const entry = { item: 'dewbulb', count: 1 }
    const entries: unknown[] = [null, [], 'dewbulb', { count: 1 }, { item: 'dewbulb' }]
    for (const count of [...NOT_COUNTS, 0, MAX_LOG_COUNT + 1]) entries.push({ ...entry, count })
    for (const item of ['hoe', 'dewbulbSeed', 'wood', 'chest', 'pulpPress', 'constructor', 3]) entries.push({ ...entry, item })
    for (const rarity of ['common', 'shiny', null, 1]) entries.push({ ...entry, rarity })
    for (const bad of entries) expect(loadWith({ log: [bad] })).toBeNull()
    for (const rarity of [undefined, 'rare']) expect(loadWith({ log: [{ ...entry, rarity }, { item: 'gildplum', count: 1 }, { ...entry, rarity, count: 2 }] })).toBeNull()
    expect(loadWith({ log: [entry, { ...entry, rarity: 'rare' }] })).not.toBeNull()
    const none = [0, 0, 0, 0, 0]
    for (const size of [...NOT_COUNTS, 0, 5]) expect(loadWith({ goals: { size, progress: none } })).toBeNull()
    for (const progress of [undefined, null, {}, [], [0, 0, 0, 0], [...none, 0]]) expect(loadWith({ goals: { size: 1, progress } })).toBeNull()
    for (const value of [...NOT_COUNTS, MAX_TALLY + 1]) for (const i of none.keys()) expect(loadWith({ goals: { size: 1, progress: none.map((zero, j) => (j === i ? value : zero)) } })).toBeNull()
    for (const stamps of [...NOT_COUNTS, MAX_STAMPS + 1]) expect(loadWith({ stamps })).toBeNull()
    for (const house of ['red', 'own', 'constructor', 0]) expect(loadWith({ house })).toBeNull()
    for (const coat of [undefined, null, 'red', 'plain', 'constructor', 0]) expect(loadPlayer({ coat })).toBeNull()
    for (const thisYear of [undefined, null, [], {}]) expect(loadPlayer({ thisYear })).toBeNull()
    for (const key of Object.keys(makeTally())) for (const value of [...NOT_COUNTS, MAX_TALLY + 1]) expect(loadPlayer({ thisYear: { ...makeTally(), [key]: value } })).toBeNull()
  })
})

describe('LG-AC-23 what is above its limit is cut, not refused (rules 9.3 and 9.4)', () => {
  it('XP is cut to the last level', () => {
    expect(loadWith({ skills: { field: 4501, stock: 65535, water: 5, workshop: 4500 } })?.skills).toEqual({ field: 4500, stock: 4500, water: 5, workshop: 4500 })
  })

  it('goal progress is cut to its amount, and to 0 on a farm without goals; the stamps stay', () => {
    const goals = { size: 3, progress: OVER }
    const amounts = amountsOf(ledgerState())
    expect(amounts).toHaveLength(5)
    expect(loadWith({ goals })).toMatchObject({ goals: { size: 3, progress: amounts }, stamps: 7 })
    expect(load((s) => Object.assign(s, { goals, settings: { ...s.settings, orders: 'off' }, orders: { ...s.orders, progress: [0, 0, 0, 0, 0] } }))?.goals.progress).toEqual([0, 0, 0, 0, 0])
  })

  it('a goal that is cut stays done and gives no second stamp', () => {
    const state = loadWith({ goals: { size: 3, progress: OVER } }) as FarmState
    const before = copy(state.goals)
    const events: GameEvent[] = []
    for (const item of PRODUCE) bookItem(state, item, 'mythic', 99, 0, events)
    expect([copy(state.goals), state.stamps, events]).toEqual([before, 7, []])
  })

  it("energy may be ENERGY_SLACK above the setting and is cut to the farm's own maximum", () => {
    for (const energy of [100, 200] as const) {
      const loadEnergy = (saved: unknown, skills: object) => {
        const save = copy(toSave(ledgerState({ energy })))
        Object.assign(save, { skills })
        Object.assign((save.players as unknown as Json[])[0]!, { energy: saved })
        return fromSave(save)?.absent.p1?.energy
      }
      const none = { field: 0, stock: 0, water: 0, workshop: 0 }
      const all = { field: 4500, stock: 4500, water: 4500, workshop: 4500 }
      const most = energy + 4 * Object.values(SKILL_PERKS).flat().filter((perk) => perk === 'energy').length
      expect([0, energy, most, energy + ENERGY_SLACK, energy + ENERGY_SLACK + 1].map((e) => loadEnergy(e, all))).toEqual([0, energy, most, most, undefined])
      expect([energy, energy + 1, energy + ENERGY_SLACK].map((e) => loadEnergy(e, none))).toEqual([energy, energy, energy])
    }
  })

  it('rule 9.6 a record may have the energy of any farm', () => {
    const record = toSave(ledgerState()).players[0]
    expect([232, 240, 241].map((energy) => isPlayerRecord({ ...record, energy }))).toEqual([true, true, false])
  })
})
