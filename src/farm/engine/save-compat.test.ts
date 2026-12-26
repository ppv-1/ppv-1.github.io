// Worlds saved by older versions must open with everything they had (specs/farm/game.md rule 17, clearing.md rule 11.3).
// SAVED is the exact output of `toSave` in the version that was live on 2026-12-19: two players early on day 2.
import { describe, expect, it, vi } from 'vitest'
import { SAVE_VERSION } from './constants.ts'
import { advance } from './farm.ts'
import { emptyLedger } from './ledger.ts'
import { fromSave, toSave } from './save.ts'
import { tileIndex } from './map.ts'
import { joinIntent, playerOf } from './test-helpers.ts'
import type { FarmState } from './types.ts'

// Without its order the progress of SAVED_V4's sixth would be cut to 0.
vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), STOCK_ORDERS_ON: true }))

const SAVED =
  '{"version":1,"seed":77,"time":487330,"clockMs":7330,"year":1,"season":"spring","day":2,"gold":150,"rng":77,"plots":{"244":{"watered":false,"crop":{"kind":"dewbulb","days":1,"withered":false}},"245":{"watered":false,"crop":{"kind":"dewbulb","days":0,"withered":false}},"247":{"watered":false,"crop":null}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":7},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":1,"energy":50},{"id":"bo","name":"Bo","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":9},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":0,"energy":50}]}'

/** The exact output of `toSave` in the last version before the 96 wide map (commit c26b46c), played there: day 4, three ripe crops, three channels. */
const SAVED_V2 =
  '{"version":2,"seed":4242,"time":73400,"clockMs":73160,"year":1,"season":"spring","day":4,"gold":60,"rng":4242,"plots":{"243":{"watered":true,"crop":{"kind":"dewbulb","days":3,"withered":false,"rarity":"rare"}},"244":{"watered":true,"crop":{"kind":"dewbulb","days":3,"withered":false}},"245":{"watered":true,"crop":{"kind":"dewbulb","days":3,"withered":false,"rarity":"rare"}}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":6},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":3,"energy":94,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0},"thisSeason":{"earned":0,"tilled":3,"planted":3,"watered":3,"harvested":0}}],"settings":{"dayMinutes":8,"seasonDays":7,"weather":"full","orders":"normal","energy":100,"recap":"full","moveSpeed":"normal","rarity":"normal"},"upgrades":{"hoe":1,"wateringCan":1,"basket":1,"sluice":1},"channels":[214,253,254],"orders":{"size":1,"progress":[0,0,0,0,0]},"ribbons":{"spring":0,"summer":0,"autumn":0,"winter":0},"packDraws":0,"packBought":false}'

/** The exact output of `toSave` in the last version before the Stock update (commit 1ab27ba, its switches on), played there: a crop, a cleared weed, a log hit once, a chest. */
const SAVED_V3 =
  '{"version":3,"seed":4242,"time":150,"clockMs":10,"year":1,"season":"spring","day":2,"gold":150,"rng":4242,"plots":{"580":{"watered":true,"crop":{"kind":"dewbulb","days":1,"withered":false}}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":8},{"item":"tanglehook","count":1},{"item":"rubblemaul","count":1},null,{"item":"wood","count":2},{"item":"fibre","count":1},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":5,"energy":100,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0},"thisSeason":{"earned":0,"tilled":1,"planted":1,"watered":1,"harvested":0,"cleared":1}}],"settings":{"dayMinutes":8,"seasonDays":7,"weather":"full","orders":"normal","energy":100,"recap":"full","moveSpeed":"normal","rarity":"normal","overgrowth":"light"},"upgrades":{"hoe":1,"wateringCan":1,"basket":1,"sluice":1,"tanglehook":1,"rubblemaul":1},"channels":[],"orders":{"size":1,"progress":[0,0,0,0,0]},"ribbons":{"spring":0,"summer":0,"autumn":0,"winter":0},"packDraws":0,"packBought":false,"objects":{"579":{"kind":"log","hp":2},"581":null,"3375":{"kind":"weed","hp":1},"5546":{"kind":"weed","hp":1}},"chests":{"581":[{"item":"wood","count":5},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]},"clearHome":false}'

/**
 * The exact output of `toSave` in the last version before the Pond and pantry update (commit 78d0e05, its switches on), played there by two players into
 * the first summer: a pen with two animals, a young tree, a fence and a gate, a chest, compost, products in the bag and the bin, a started sixth order.
 */
const SAVED_V4 =
  '{"version":4,"seed":4242,"time":400,"clockMs":40,"year":1,"season":"summer","day":1,"gold":150,"rng":1831570055,"plots":{"1159":{"watered":false,"compost":"rich","crop":null},"1255":{"watered":false,"crop":null}},"bin":[{"item":"quibbinEgg","count":1,"rarity":"rare"}],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":8},{"item":"feedMix","count":25},{"item":"railFence","count":2},{"item":"wood","count":2},{"item":"richCompost","count":1},{"item":"tanglehook","count":1},{"item":"rubblemaul","count":1},{"item":"quibbinEgg","count":2,"rarity":"rare"},{"item":"quibbinEgg","count":9},{"item":"dewbulb","count":1},null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":6,"energy":94,"today":{"earned":30,"tilled":1,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":0,"collected":1},"thisSeason":{"earned":30,"tilled":1,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":0,"collected":1}},{"id":"bo","name":"Bo","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":9},{"item":"tanglehook","count":1},{"item":"rubblemaul","count":1},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":0,"energy":100,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":0,"collected":0},"thisSeason":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":0,"collected":0}}],"settings":{"dayMinutes":8,"seasonDays":7,"weather":"full","orders":"normal","energy":100,"recap":"full","moveSpeed":"normal","rarity":"normal","overgrowth":"light"},"upgrades":{"hoe":1,"wateringCan":1,"basket":1,"sluice":1,"tanglehook":1,"rubblemaul":1},"channels":[],"orders":{"size":2,"progress":[0,0,0,0,0,1],"animals":2},"ribbons":{"spring":0,"summer":0,"autumn":0,"winter":0},"packDraws":0,"packBought":false,"objects":{"343":{"kind":"weed","hp":1},"740":{"kind":"weed","hp":1},"743":{"kind":"weed","hp":1},"873":null,"874":null,"875":null,"969":null,"970":null,"971":null,"1065":null,"1066":null,"1067":null,"1081":{"kind":"weed","hp":1},"1083":{"kind":"weed","hp":1},"1159":null,"1255":null,"1257":null,"1296":{"kind":"weed","hp":1},"1351":null,"1352":null,"1353":null,"1512":{"kind":"weed","hp":1},"1983":{"kind":"weed","hp":1},"2716":{"kind":"weed","hp":1},"2757":{"kind":"weed","hp":1},"2758":{"kind":"weed","hp":1},"3238":{"kind":"weed","hp":1},"3357":{"kind":"weed","hp":1},"3375":{"kind":"weed","hp":1},"3428":{"kind":"weed","hp":1},"3565":{"kind":"weed","hp":1},"3967":{"kind":"weed","hp":1},"4372":{"kind":"weed","hp":1},"4421":{"kind":"weed","hp":1},"4736":{"kind":"weed","hp":1},"4978":{"kind":"weed","hp":1},"5240":{"kind":"weed","hp":1},"5481":{"kind":"weed","hp":1},"5546":{"kind":"weed","hp":1},"5553":{"kind":"weed","hp":1},"5751":{"kind":"weed","hp":1},"5755":{"kind":"weed","hp":1},"5785":{"kind":"weed","hp":1}},"chests":{"1351":[{"item":"wood","count":5},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]},"clearHome":false,"pens":{"873":{"species":"quibbin","trough":1,"animals":[{"happiness":34,"tended":false,"product":null},{"happiness":22,"tended":false,"product":null}]}},"trees":{"1352":{"kind":"veilpear","days":7}},"decor":{"1257":"railFence","1353":"fieldGate"}}'

/**
 * A version 5 farm, as before the Ledger update. No commit holds a version 5 engine that is whole, so the version 6 engine played it on 2026-12-25 with
 * every Clearing, Stock and Pantry switch on and every Ledger switch off, and the version 6 fields were then taken out. Two players, one night: a crop,
 * a pen, a tree, a busy machine and its first product, a fish, a sale.
 */
const SAVED_V5 =
  '{"version":5,"seed":4242,"time":193790,"clockMs":3000,"year":1,"season":"spring","day":2,"gold":350,"rng":4242,"plots":{"581":{"watered":true,"crop":{"kind":"dewbulb","days":1,"withered":false}}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":8},{"item":"tanglehook","count":1},{"item":"rubblemaul","count":1},{"item":"veilpearCordial","count":1,"rarity":"rare"},{"item":"veilpear","count":1,"rarity":"rare"},null,null,{"item":"dewbulb","count":2},null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":1,"energy":100,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":0,"collected":0,"fished":0,"made":1},"thisSeason":{"earned":200,"tilled":1,"planted":1,"watered":1,"harvested":0,"cleared":0,"tended":0,"collected":0,"fished":0,"made":1},"casts":0},{"id":"bo","name":"Bo","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":9},{"item":"tanglehook","count":1},{"item":"rubblemaul","count":1},{"item":"withyRod","count":1},{"item":"feedMix","count":5},{"item":"chest","count":1},{"item":"siltwink","count":1},{"item":"quibbinCrate","count":1},null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":5,"energy":100,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":0,"collected":0,"fished":0,"made":0},"thisSeason":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0,"tended":1,"collected":0,"fished":1,"made":0},"casts":0}],"settings":{"dayMinutes":8,"seasonDays":7,"weather":"full","orders":"normal","energy":100,"recap":"full","moveSpeed":"normal","rarity":"normal","overgrowth":"light"},"upgrades":{"hoe":1,"wateringCan":1,"basket":1,"sluice":1,"tanglehook":1,"rubblemaul":1},"channels":[],"orders":{"size":1,"progress":[0,0,0,0,200],"animals":0,"extras":{"catch":false,"make":false}},"ribbons":{"spring":0,"summer":0,"autumn":0,"winter":0},"packDraws":0,"packBought":false,"objects":{"3375":{"kind":"weed","hp":1},"5546":{"kind":"weed","hp":1}},"chests":{},"clearHome":false,"pens":{"582":{"species":"quibbin","trough":14,"animals":[{"happiness":58,"tended":false,"product":"rare"}]}},"trees":{"579":{"kind":"veilpear","days":1}},"decor":{},"machines":{"580":{"kind":"pulpPress","load":{"item":"veilpear","readyAt":1800,"rarity":"rare"}}},"mostPlayers":2}'

/** The plots of the old save by x and y; its map was 40 wide. */
function onNewMap(plots: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(plots).map(([key, plot]) => [String(tileIndex(Number(key) % 40, Math.floor(Number(key) / 40))), plot]))
}

describe('a save from before grid movement', () => {
  it('loads and saves back with all its data, plus the fields of the later versions', () => {
    const state = fromSave(JSON.parse(SAVED))
    if (state === null) throw new Error('the old save was refused')
    const old = JSON.parse(SAVED) as { plots: Record<string, unknown> }
    const save = toSave(state)
    expect(save).toMatchObject({ ...old, version: SAVE_VERSION, plots: onNewMap(old.plots), clearHome: true })
    expect(Object.keys(save.plots)).toEqual([tileIndex(4, 6), tileIndex(5, 6), tileIndex(7, 6)].map(String))
  })

  it('both players come back on their own tile centres with their things, and can walk', () => {
    const state = fromSave(JSON.parse(SAVED))
    if (state === null) throw new Error('the old save was refused')
    const t = state.time
    advance(state, [joinIntent(t, 'ana', 'Ana'), joinIntent(t, 'bo', 'Bo')], t + 10)
    expect([playerOf(state, 'ana').x, playerOf(state, 'bo').x]).toEqual([4500, 6500])
    expect(playerOf(state, 'ana').inventory[2]).toEqual({ item: 'dewbulbSeed', count: 7 })
    const go = { type: 'move', run: false, t: t + 10, playerId: 'ana', dx: 0 } as const
    advance(state, [{ ...go, dy: 1 }, { ...go, dy: 0 }], t + 1000)
    expect(playerOf(state, 'ana').y).toBe(6500)
  })
})

describe('CL-AC-38 a save from the 40 wide map', () => {
  it('keeps every plot and channel on its x and y, and gold, bags and rarities; the rest is as for an existing farm', () => {
    const old = JSON.parse(SAVED_V2) as { plots: Record<string, unknown>; players: { today: object; thisSeason: object }[]; settings: object; upgrades: object; orders: object }
    const state = fromSave(old)
    if (state === null) throw new Error('the version 2 save was refused')
    const zeros = { cleared: 0, tended: 0, collected: 0, fished: 0, made: 0 }
    expect(toSave(state)).toEqual({
      ...old,
      version: SAVE_VERSION,
      ...emptyLedger(),
      plots: onNewMap(old.plots),
      channels: [tileIndex(14, 5), tileIndex(13, 6), tileIndex(14, 6)],
      players: old.players.map((p) => ({ ...p, today: { ...p.today, ...zeros }, thisSeason: { ...p.thisSeason, ...zeros }, casts: 0, thisYear: { ...p.thisSeason, ...zeros }, coat: 'own' })),
      settings: { ...old.settings, overgrowth: 'light' },
      upgrades: { ...old.upgrades, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 },
      objects: {},
      chests: {},
      clearHome: true,
      orders: { ...old.orders, animals: 0, extras: { catch: false, make: false } },
      pens: {},
      trees: {},
      decor: {},
      machines: {},
      mostPlayers: 1,
    })
    expect([3, 4, 5].map((x) => state.plots[String(tileIndex(x, 6))]?.crop?.rarity)).toEqual(['rare', undefined, 'rare'])
    expect(JSON.stringify(old)).toBe(SAVED_V2)
  })

  it('the player comes back and picks the crop where it was planted', () => {
    const state = fromSave(JSON.parse(SAVED_V2))
    if (state === null) throw new Error('the version 2 save was refused')
    const t = state.time
    const events = advance(state, [joinIntent(t, 'ana', 'Ana'), { type: 'harvest', t: t + 10, playerId: 'ana', tx: 3, ty: 6 }], t + 20)
    expect(events[1]).toMatchObject({ type: 'harvested', tx: 3, ty: 6, crop: 'dewbulb', rarity: 'rare' })
  })
})

describe('SK-AC-1 a save from before the Stock update', () => {
  it('keeps everything it had; the new fields are empty', () => {
    const old = JSON.parse(SAVED_V3) as { players: { today: object; thisSeason: object }[]; orders: object; upgrades: object }
    const state = fromSave(old)
    if (state === null) throw new Error('the version 3 save was refused')
    const zeros = { tended: 0, collected: 0, fished: 0, made: 0 }
    expect(toSave(state)).toEqual({
      ...old,
      version: SAVE_VERSION,
      ...emptyLedger(),
      upgrades: { ...old.upgrades, energy: 1, withyRod: 1 },
      players: old.players.map((p) => ({ ...p, today: { ...p.today, ...zeros }, thisSeason: { ...p.thisSeason, ...zeros }, casts: 0, thisYear: { ...p.thisSeason, ...zeros }, coat: 'own' })),
      orders: { ...old.orders, animals: 0, extras: { catch: false, make: false } },
      pens: {},
      trees: {},
      decor: {},
      machines: {},
      mostPlayers: 1,
    })
    expect(JSON.stringify(old)).toBe(SAVED_V3)
  })
})

describe('PP-AC-21 a save from before the Pond and pantry update', () => {
  it('keeps everything it had; the new fields are empty, and the most players are those of the season', () => {
    const old = JSON.parse(SAVED_V4) as { players: { today: object; thisSeason: object }[]; orders: object; upgrades: object }
    const state = fromSave(old)
    if (state === null) throw new Error('the version 4 save was refused')
    const zeros = { fished: 0, made: 0 }
    expect(toSave(state)).toEqual({
      ...old,
      version: SAVE_VERSION,
      ...emptyLedger(),
      upgrades: { ...old.upgrades, energy: 1, withyRod: 1 },
      players: old.players.map((p) => ({ ...p, today: { ...p.today, ...zeros }, thisSeason: { ...p.thisSeason, ...zeros }, casts: 0, thisYear: { ...p.thisSeason, ...zeros }, coat: 'own' })),
      orders: { ...old.orders, extras: { catch: false, make: false } },
      machines: {},
      mostPlayers: 2,
    })
    expect(state.orders.progress).toEqual([0, 0, 0, 0, 0, 1])
    expect(JSON.stringify(old)).toBe(SAVED_V4)
  })

  it.each([[1, SAVED], [2, SAVED_V2], [3, SAVED_V3], [4, SAVED_V4]] as const)('PP-AC-35 version %i comes through the whole chain with `mostPlayers` from `orders.size`, and then round-trips', (version, text) => {
    const old = JSON.parse(text) as { version: number }
    expect(old.version).toBe(version)
    const save = toSave(fromSave(old) as FarmState)
    expect(save).toMatchObject({ version: SAVE_VERSION, machines: {}, mostPlayers: save.orders.size, orders: { extras: { catch: false, make: false } } })
    expect(save.players.map((p) => [p.casts, p.today.fished, p.thisSeason.made])).toEqual(save.players.map(() => [0, 0, 0]))
    expect(toSave(fromSave(JSON.parse(JSON.stringify(save))) as FarmState)).toEqual(save)
  })
})

describe('LG-AC-20 a save from before the Ledger update', () => {
  it('keeps everything it had; no XP, an empty log, no stamps, the plain house, own coats, and the year so far is the season', () => {
    const old = JSON.parse(SAVED_V5) as { players: { thisSeason: object }[]; upgrades: object }
    const state = fromSave(old)
    if (state === null) throw new Error('the version 5 save was refused')
    const save = toSave(state)
    expect(save).toEqual({
      ...old,
      version: SAVE_VERSION,
      upgrades: { ...old.upgrades, energy: 1, withyRod: 1 },
      players: old.players.map((p) => ({ ...p, thisYear: p.thisSeason, coat: 'own' })),
      skills: { field: 0, stock: 0, water: 0, workshop: 0 },
      log: [],
      goals: { size: 1, progress: [0, 0, 0, 0, 0] },
      stamps: 0,
      house: 'plain',
    })
    expect(toSave(fromSave(JSON.parse(JSON.stringify(save))) as FarmState)).toEqual(save)
    expect(JSON.stringify(old)).toBe(SAVED_V5)
  })

  it('both players come back with their things and their year so far', () => {
    const state = fromSave(JSON.parse(SAVED_V5))
    if (state === null) throw new Error('the version 5 save was refused')
    advance(state, [joinIntent(state.time, 'ana', 'Ana'), joinIntent(state.time, 'bo', 'Bo')], state.time + 10)
    expect(playerOf(state, 'ana')).toMatchObject({ coat: 'own', thisYear: { earned: 200, made: 1 } })
    expect(playerOf(state, 'bo').inventory[8]).toEqual({ item: 'siltwink', count: 1 })
  })
})
