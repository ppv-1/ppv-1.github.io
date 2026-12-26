// The version 3 to 4 migration and the checks of fixtures, compost, products and the sixth order (specs/farm/stock.md rules 11.3 and 11.4),
// with every Clearing and Stock switch on, and the size of the biggest farm of all updates. Whole old saves are in save-compat.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { boardOf, progressLength } from './board.ts'
import { farmMinute } from './clock.ts'
import { CROP_IDS, DECOR_IDS, FISH_IDS, isProduceId, MACHINE_IDS, SPECIES_IDS, STOCK_PRODUCT_IDS, TREE_IDS } from './common.ts'
import {
  CHEST_SLOTS,
  CROPS,
  ITEM_NAMES,
  MACHINES,
  MAP_H,
  MAP_W,
  MAX_BIN_COUNT,
  MAX_CASTS,
  MAX_CHESTS,
  MAX_GOLD,
  MAX_LOG_COUNT,
  MAX_PENS,
  MAX_PLAYERS,
  MAX_STACK,
  MAX_STAMPS,
  MAX_TALLY,
  MAX_TIME,
  MAX_TREES,
  MAX_YEAR,
  PRODUCTS,
  RARITIES,
  SKILL_LEVELS,
  TICK_MS,
} from './constants.ts'
import { advance, createFarm } from './farm.ts'
import { machineLimit, penCover } from './fixtures.ts'
import { tileAt, tileIndex } from './map.ts'
import { withRarity } from './rarity.ts'
import { addStockFields } from './save-stock.ts'
import { fromSave, toSave } from './save.ts'
import { addAbsent, joinIntent, makeState, playerOf, setCrop, setPlot, setSlot, slotsWith } from './test-helpers.ts'
import type { FarmState, Intent, ItemId } from './types.ts'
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
  PANTRY_ORDERS_ON: true,
}))

/** `MAX_SAVE_CHARS` of the protocol (clearing.md rule 11.5), which the engine may not import. */
const SAVE_LIMIT = 917504

type Json = Record<string, Record<string, unknown>>
const at = (x: number, y: number): string => String(tileIndex(x, y))
const copy = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json
const PEN = at(5, 10)
const EMPTY_PEN = at(10, 10)
const RIPE_TREE = at(5, 15)

/** Something in every new field: a full pen, an emptied one with feed left, trees at each end, all decor, both composts, products everywhere. */
function stockState(): FarmState {
  const state = makeState({ settings: { orders: 'normal' } })
  state.pens = {
    [PEN]: {
      species: 'lumbrel',
      trough: 15,
      animals: [
        { happiness: 100, tended: true, product: 'mythic' },
        { happiness: 0, tended: false, product: null },
        { happiness: 30, tended: false, product: 'common' },
      ],
    },
    [EMPTY_PEN]: { species: null, trough: 3, animals: [] },
  }
  state.trees = {
    [RIPE_TREE]: { kind: 'veilpear', days: 7, rarity: 'legendary' },
    [at(6, 15)]: { kind: 'rustquince', days: 7 },
    [at(7, 15)]: { kind: 'frostmedlar', days: 0 },
  }
  state.decor = { [at(8, 15)]: 'railFence', [at(9, 15)]: 'fieldGate', [at(10, 15)]: 'paver' }
  setPlot(state, 5, 17, { watered: true, crop: null, compost: 'rich' })
  setPlot(state, 6, 17, { watered: false, crop: { kind: 'sunpod', days: 4, withered: false, rarity: 'rare' }, compost: 'quick' })
  setCrop(state, 7, 17, { kind: 'dewbulb', days: 1 })
  state.channels = [tileIndex(8, 17)]
  state.chests = { [at(9, 17)]: slotsWith({ 0: { item: 'quibbinEgg', count: 3, rarity: 'epic' }, 1: { item: 'pen', count: 2 } }) }
  state.objects = { [PEN]: null, [at(50, 11)]: { kind: 'log', hp: 2 } }
  state.bin = [
    { item: 'fennockFloss', count: 2 },
    { item: 'fennockFloss', count: 1, rarity: 'rare' },
    { item: 'veilpear', count: 9, rarity: 'mythic' },
  ]
  const amounts = boardOf(state.seed, state.year, state.season, 1, state.settings, 3).map((o) => o.amount)
  state.orders = { size: 1, progress: amounts, animals: 3, extras: { catch: false, make: false } }
  const bag = slotsWith({ 0: { item: 'frostmedlar', count: 9, rarity: 'legendary' }, 1: { item: 'lumbrelCrate', count: 99 }, 2: { item: 'richCompost', count: 1 }, 3: { item: 'lumbrelCream', count: 1 } })
  const player = addAbsent(state, 'p1', { inventory: bag })
  Object.assign(player.today, { tended: 2, collected: 5 })
  return state
}

function load(edit: (save: Json) => void = () => undefined): FarmState | null {
  const save = copy(toSave(stockState()))
  edit(save)
  return fromSave(save)
}

/** What a version 3 engine would have written for this farm. */
function asV3(state: FarmState): Json {
  const save = copy(toSave(state))
  for (const key of ['pens', 'trees', 'decor']) delete save[key]
  delete save.orders!.animals
  for (const p of save.players as unknown as Record<'today' | 'thisSeason', Record<string, unknown>>[])
    for (const tally of [p.today, p.thisSeason]) for (const key of ['tended', 'collected']) delete tally[key]
  return Object.assign(save, { version: 3 })
}

describe('the version 3 to 4 migration (rule 11.3)', () => {
  /** Two days with the Clearing features: a crop, a cleared weed, a log hit once, a chest with wood. */
  function playedFarm(): FarmState {
    const state = createFarm(4242)
    advance(state, [joinIntent(0, 'ana')], TICK_MS)
    setSlot(state, 'ana', 5, { item: 'chest', count: 1 })
    setSlot(state, 'ana', 6, { item: 'wood', count: 7 })
    state.objects = { [at(3, 6)]: { kind: 'log', hp: 3 }, [at(5, 6)]: { kind: 'weed', hp: 1 } }
    const hook = playerOf(state, 'ana').inventory.findIndex((slot) => slot?.item === 'tanglehook')
    const base = { t: state.time, playerId: 'ana' }
    const use = (slot: number, tx: number): Intent[] => [
      { ...base, type: 'selectSlot', slot },
      { ...base, type: 'useItem', tx, ty: 6 },
    ]
    const store: Intent = { ...base, type: 'store', to: 'chest', tx: 5, ty: 6, slot: 6, item: 'wood', count: 5 }
    const events = advance(state, [...use(0, 4), ...use(2, 4), ...use(1, 4), ...use(hook, 3), ...use(hook, 5), ...use(5, 5), store, { ...base, type: 'sleep' }], state.time + TICK_MS)
    expect(events.map((e) => e.type)).toEqual(['tilled', 'planted', 'watered', 'objectHit', 'objectHit', 'chestPlaced', 'stored', 'slept', 'dayEnded'])
    return state
  }

  it('SK-AC-1 a played version 3 farm loads with everything it had and empty Stock fields, and plays on', () => {
    const state = playedFarm()
    const v3 = asV3(state)
    const before = JSON.stringify(v3)
    const loaded = fromSave(v3) as FarmState
    // The XP of that night is no part of a version 3 save: skills start at 0 (ledger.md rule 9.2).
    expect(toSave(state).skills).toEqual({ field: 3, stock: 0, water: 1, workshop: 2 })
    expect(toSave(loaded)).toEqual({ ...toSave(state), skills: { field: 0, stock: 0, water: 0, workshop: 0 } })
    expect(loaded).toMatchObject({ pens: {}, trees: {}, decor: {}, orders: { animals: 0 }, day: 2 })
    expect(loaded.absent.ana?.thisSeason).toMatchObject({ cleared: 1, tended: 0, collected: 0 })
    expect(JSON.stringify(v3)).toBe(before)
    advance(loaded, [joinIntent(loaded.time, 'ana')], loaded.time + 1000)
    expect(toSave(fromSave(toSave(loaded)) as FarmState)).toEqual(toSave(loaded))
  })

  it('SK-AC-1 changes nothing but the new fields, and does not edit its input', () => {
    const v3 = asV3(playedFarm())
    const before = copy(v3)
    const next = addStockFields(v3)
    expect(v3).toEqual(before)
    for (const key of Object.keys(before).filter((k) => !['version', 'players', 'orders'].includes(k))) expect(next[key]).toEqual(before[key])
  })

  it('a wrong shape refuses the save', () => {
    const v3 = asV3(playedFarm())
    expect(fromSave(v3)).not.toBeNull()
    for (const players of [undefined, null, {}, 'x', [null], [{}]]) expect(fromSave({ ...v3, players })).toBeNull()
    for (const orders of [undefined, null, [], 'x', 7]) expect(fromSave({ ...v3, orders })).toBeNull()
  })
})

describe('Stock fields in a save (rule 11.4)', () => {
  const animal = { happiness: 50, tended: false, product: null }
  const pen = (edit: object) => ({ species: 'quibbin', trough: 0, animals: [animal], ...edit })
  /** The tiles that are not free in `stockState`: path, map tree, water, odd keys, off the map, and one of every thing that stands there. */
  const TAKEN = [at(20, 10), '0', at(31, 1), '007', '-1', '1.5', 'x', String(MAP_W * MAP_H), at(5, 17), at(8, 17), at(9, 17)]

  it('SK-AC-1 a version 4 round trip with every fixture is equal, and shares nothing', () => {
    expect(load()).toEqual(stockState())
    const save = toSave(stockState())
    const loaded = fromSave(save) as FarmState
    save.pens[PEN]!.animals[0]!.happiness = 1
    save.trees[RIPE_TREE]!.days = 1
    expect(loaded).toEqual(stockState())
  })

  it('every species, tree, decor and product is legal, with every rarity where it may have one', () => {
    const legal = (edit: (state: FarmState) => void): void => {
      const state = stockState()
      edit(state)
      expect(fromSave(copy(toSave(state)))).toEqual(state)
    }
    for (const species of SPECIES_IDS) for (const product of [null, ...RARITIES]) legal((s) => (s.pens[PEN] = { species, trough: 0, animals: [{ ...animal, product }] }))
    for (const kind of TREE_IDS) for (const rarity of RARITIES) legal((s) => (s.trees[RIPE_TREE] = withRarity({ kind, days: 7 }, rarity)))
    for (let days = 0; days <= 7; days++) legal((s) => (s.trees[RIPE_TREE] = { kind: 'veilpear', days }))
    for (const decor of DECOR_IDS) legal((s) => (s.decor[at(8, 15)] = decor))
    for (const item of [...STOCK_PRODUCT_IDS, ...TREE_IDS]) {
      legal((s) => (s.bin = RARITIES.map((rarity) => withRarity({ item, count: MAX_BIN_COUNT }, rarity))))
      for (const rarity of RARITIES) legal((s) => (s.absent.p1!.inventory[9] = withRarity({ item, count: MAX_STACK }, rarity)))
    }
  })

  it('SK-AC-1 every invalid pen gives null', () => {
    const bad: unknown[] = [undefined, null, [], 'pen', {}, pen({ species: null }), pen({ animals: [] }), pen({ animals: [animal, animal, animal, animal] })]
    for (const species of [undefined, 'cow', 'constructor', 0]) bad.push(pen({ species }))
    for (const trough of [undefined, null, -1, 16, 0.5, '1']) bad.push(pen({ trough }))
    for (const animals of [undefined, null, {}, [null], [animal, undefined]]) bad.push(pen({ animals }))
    for (const happiness of [undefined, null, -1, 101, 0.5, '50']) bad.push(pen({ animals: [{ ...animal, happiness }] }))
    for (const tended of [undefined, null, 0, 'false']) bad.push(pen({ animals: [{ ...animal, tended }] }))
    for (const product of [undefined, 'shiny', 'quibbinEgg', 0, false]) bad.push(pen({ animals: [{ ...animal, product }] }))
    for (const value of bad) expect(load((s) => (s.pens![PEN] = value))).toBeNull()
    expect(load((s) => (s.pens![PEN] = pen({})))).not.toBeNull()
  })

  it('SK-AC-1 every invalid tree, decor and compost gives null', () => {
    const trees: unknown[] = [undefined, null, [], 'veilpear', {}, { days: 1 }, { kind: 'veilpear' }, { kind: 'oak', days: 1 }, { kind: 'dewbulb', days: 1 }, { kind: 'constructor', days: 1 }]
    for (const days of [-1, 8, 0.5, '1', null]) trees.push({ kind: 'veilpear', days })
    for (const rarity of ['common', 'shiny', 1, null]) trees.push({ kind: 'veilpear', days: 7, rarity })
    trees.push({ kind: 'veilpear', days: 6, rarity: 'rare' })
    for (const tree of trees) expect(load((s) => (s.trees![RIPE_TREE] = tree))).toBeNull()
    for (const decor of [undefined, null, 0, 'pen', 'chest', 'constructor', {}]) expect(load((s) => (s.decor![at(8, 15)] = decor))).toBeNull()
    for (const compost of [null, false, '', 'common', 'richCompost', 1]) {
      expect(load((s) => (s.plots![at(5, 17)] = { watered: true, crop: null, compost }))).toBeNull()
      expect(load((s) => (s.plots![at(6, 17)] = { watered: true, crop: { kind: 'sunpod', days: 1, withered: false }, compost }))).toBeNull()
    }
    for (const key of ['pens', 'trees', 'decor']) for (const value of [undefined, null, [], 'x', 0]) expect(load((s) => Object.assign(s, { [key]: value }))).toBeNull()
  })

  it('SK-AC-1 a fixture on a tile that is not free soil gives null', () => {
    const others = { trees: { kind: 'veilpear', days: 1 }, decor: 'paver' }
    for (const key of [...TAKEN, at(6, 11)]) {
      expect(load((s) => (s.trees![key] = others.trees))).toBeNull()
      expect(load((s) => (s.decor![key] = others.decor))).toBeNull()
      expect(load((s) => (s.pens![key] = pen({})))).toBeNull()
    }
    expect(load((s) => (s.decor![RIPE_TREE] = 'paver'))).toBeNull()
    expect(load((s) => (s.trees![at(8, 15)] = others.trees))).toBeNull()
    // Each of the nine tiles counts: a pen that only overlaps, one that reaches over the edge of the map, and one that fits.
    for (const key of [at(7, 12), at(3, 8), at(3, 15), at(18, 10), at(93, 40), at(94, 40), at(60, 61), at(60, 62)]) expect(load((s) => (s.pens![key] = pen({})))).toBeNull()
    for (const key of [at(8, 11), at(92, 40), at(60, 60)]) expect(load((s) => Object.assign(s, { pens: { [key]: pen({}) }, objects: {} }))).not.toBeNull()
  })

  it('SK-AC-1 four pens and 24 trees load, one more does not; decor has no limit', () => {
    const row = (n: number, step: number, value: unknown) => Object.fromEntries(Array.from({ length: n }, (_, i) => [at(23 + i * step, 46), value]))
    for (const [key, most, step, value] of [['pens', MAX_PENS, 3, pen({})], ['trees', MAX_TREES, 1, { kind: 'veilpear', days: 1 }]] as const) {
      expect(load((s) => Object.assign(s, { [key]: row(most, step, value) }))).not.toBeNull()
      expect(load((s) => Object.assign(s, { [key]: row(most + 1, step, value) }))).toBeNull()
    }
    expect(load((s) => (s.decor = row(60, 1, 'railFence')))).not.toBeNull()
  })

  it('rule 11.4: a farm that is cut in two still loads', () => {
    const ring = Object.fromEntries([at(25, 19), at(24, 20), at(26, 20), at(25, 21)].map((key) => [key, 'railFence']))
    expect(load((s) => (s.decor = ring))?.decor).toEqual(ring)
  })

  it('rule 11.4 a valid mark under any tile of a fixture is dropped, an invalid one refuses the save', () => {
    const covered = [...penCover(Number(PEN)).map(String), RIPE_TREE, at(8, 15), at(9, 15), at(10, 15)]
    const want = stockState()
    delete want.objects[PEN]
    expect(load((s) => covered.forEach((key) => (s.objects![key] = { kind: 'rock', hp: 2 })))).toEqual(want)
    for (const key of covered) expect(load((s) => (s.objects![key] = { kind: 'rock', hp: 9 }))).toBeNull()
  })

  it('SK-AC-1 the sixth order: animals 0..12, one entry more only with animals and orders, cut to its amount', () => {
    const orders = (edit: object) => load((s) => Object.assign(s.orders!, edit))
    const six = [0, 0, 0, 0, 0, 0]
    for (const animals of [undefined, null, -1, 13, 0.5, '3']) expect(orders({ animals, progress: six })).toBeNull()
    for (const animals of [1, 12]) expect(orders({ animals, progress: six })?.orders).toEqual({ size: 1, animals, extras: { catch: false, make: false }, progress: six })
    expect(orders({ animals: 1, progress: six.slice(1) })).toBeNull()
    expect(orders({ animals: 0, progress: six })).toBeNull()
    expect(orders({ animals: 0, progress: six.slice(1) })).not.toBeNull()
    expect(orders({ progress: [0, 0, 0, 0, 0, MAX_TALLY] })?.orders.progress[5]).toBe(stockState().orders.progress[5])
    const off = (progress: number[]) => load((s) => Object.assign(s, { settings: { ...s.settings, orders: 'off' }, orders: { size: 1, progress, animals: 3, extras: { catch: false, make: false } } }))
    expect(off(six)).toBeNull()
    expect(off(six.slice(1))?.orders.animals).toBe(3)
  })

  it('rule 5.2: what is no produce has no rarity and does not go in the bin', () => {
    for (const item of ['pen', 'quibbinCrate', 'veilpearSapling', 'feedMix', 'richCompost', 'railFence']) {
      const inBag = (stack: object) => load((s) => ((s.players as unknown as { inventory: unknown[] }[])[0]!.inventory[9] = stack))
      expect(inBag({ item, count: 99 })).not.toBeNull()
      expect(inBag({ item, count: 1, rarity: 'rare' })).toBeNull()
      expect(load((s) => Object.assign(s, { bin: [{ item, count: 1 }] }))).toBeNull()
    }
  })

  it('SK-AC-1 both new tallies are checked', () => {
    for (const key of ['tended', 'collected']) {
      for (const value of [undefined, null, -1, 0.5, MAX_TALLY + 1]) expect(load((s) => ((s.players as unknown as Json[])[0]!.today![key] = value))).toBeNull()
    }
  })
})

describe('the biggest legal farm (LG-AC-24, and the engine part of SK-AC-29 and PP-AC-24)', () => {
  /** Longest text everywhere: 8 full chests, a crop with compost on the rest of the soil, 16 records as a saved world holds. `fixtures` puts 4 pens and 24 trees first, `machines` 28 busy ones. */
  function biggest(fixtures: boolean, machines: boolean): FarmState {
    const state = makeState({ year: MAX_YEAR, season: 'autumn', gold: MAX_GOLD, time: MAX_TIME, settings: { dayMinutes: 16, seasonDays: 14, weather: 'gentle', energy: 200, recap: 'topOnly', overgrowth: 'light' } })
    const longest = Array.from({ length: CHEST_SLOTS }, () => ({ item: 'lumbrelCreamChurned', count: MAX_STACK, rarity: 'legendary' }) as const)
    const covered = new Set<string>()
    if (fixtures) {
      for (const x of [23, 26, 29, 32].slice(0, MAX_PENS)) {
        state.pens[at(x, 46)] = { species: 'quibbin', trough: 15, animals: Array.from({ length: 3 }, () => ({ happiness: 100, tended: false, product: 'legendary' as const })) }
        for (const tile of penCover(tileIndex(x, 46))) covered.add(String(tile))
      }
      for (let i = 0; i < MAX_TREES; i++) state.trees[at(40 + i, 46)] = { kind: 'frostmedlar', days: 7, rarity: 'legendary' }
    }
    if (machines) {
      state.mostPlayers = MAX_PLAYERS
      for (const [row, kind] of MACHINE_IDS.entries()) {
        const item = (Object.values(PRODUCTS).filter(({ machine }) => machine === kind).map(({ raw }) => raw)).reduce((a, b) => (b.length > a.length ? b : a))
        for (let i = 0; i < machineLimit(state); i++) state.machines[at(40 + i, 48 + row)] = { kind, load: { item, rarity: 'legendary', readyAt: farmMinute(state) + MACHINES[kind].minutes } }
      }
    }
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const key = at(x, y)
        if (tileAt(x, y) === 'path' && !(y === 5 && [3, 4, 6, 7].includes(x))) state.channels.push(Number(key))
        if (tileAt(x, y) !== 'soil') continue
        state.objects[key] = null
        if (y === MAP_H - 2 && x > MAP_W - 2 - MAX_CHESTS) state.chests[key] = [...longest]
        else if (!covered.has(key) && !Object.hasOwn(state.trees, key) && !Object.hasOwn(state.machines, key)) {
          state.plots[key] = { watered: false, compost: 'quick', crop: { kind: 'brindlehusk', days: CROPS.brindlehusk.growthDays, withered: false, rarity: 'legendary' } }
        }
      }
    }
    state.bin = (Object.keys(ITEM_NAMES) as ItemId[]).filter(isProduceId).flatMap((item) => RARITIES.map((rarity) => withRarity({ item, count: MAX_BIN_COUNT }, rarity)))
    const extras = { catch: true, make: true }
    state.orders = { size: 4, extras, animals: 12, progress: Array.from({ length: progressLength({ animals: 12, extras }, state.settings) }, (_, i) => boardOf(state.seed, state.year, state.season, 4, state.settings, 12, extras)[i]?.amount ?? 0)}
    for (let i = 0; i < 16; i++) {
      const tally = { earned: MAX_TALLY, tilled: MAX_TALLY, planted: MAX_TALLY, watered: MAX_TALLY, harvested: MAX_TALLY, cleared: MAX_TALLY, tended: MAX_TALLY, collected: MAX_TALLY, fished: MAX_TALLY, made: MAX_TALLY }
      addAbsent(state, i.toString(16).repeat(32), { name: 'N'.repeat(16), inventory: [...longest], today: tally, thisSeason: { ...tally }, casts: MAX_CASTS, thisYear: { ...tally }, coat: 'spruce' })
    }
    const xp = Math.max(...SKILL_LEVELS)
    state.skills = { field: xp, stock: xp, water: xp, workshop: xp }
    state.log = state.bin.map((stack) => ({ ...stack, count: MAX_LOG_COUNT }))
    state.goals.size = MAX_PLAYERS
    state.goals.progress = currentGoals(state).map((goal) => goal.amount)
    Object.assign(state, { stamps: MAX_STAMPS, house: 'meadow' })
    return state
  }

  it('loads and is under the limit, with all pens, trees and machines and with crops in their place', () => {
    const sizes = [[true, true], [true, false], [false, true], [false, false]].map(([fixtures = false, machines = false]) => {
      const save = toSave(biggest(fixtures, machines))
      expect(save.bin).toHaveLength(RARITIES.length * (CROP_IDS.length + STOCK_PRODUCT_IDS.length + TREE_IDS.length + FISH_IDS.length + Object.keys(PRODUCTS).length))
      expect(save.log).toHaveLength(save.bin.length)
      expect(Object.keys(save.machines)).toHaveLength(machines ? 28 : 0)
      expect(Object.keys(save.plots).length).toBe(5086 - MAX_CHESTS - (fixtures ? 9 * MAX_PENS + MAX_TREES : 0) - (machines ? 28 : 0))
      expect(toSave(fromSave(save) as FarmState)).toEqual(save)
      return JSON.stringify(save).length
    })
    console.info(`LG-AC-24: ${sizes.join(', ')} characters (pens, trees and machines; without machines; machines only; crops only) of ${SAVE_LIMIT}`)
    expect(Math.max(...sizes)).toBeLessThan(SAVE_LIMIT)
  }, 60_000)
})
