// Worlds saved by older versions must open with everything they had (specs/farm/game.md rule 17, clearing.md rule 11.3).
// SAVED is the exact output of `toSave` in the version that was live on 2026-12-19: two players early on day 2.
import { describe, expect, it } from 'vitest'
import { advance } from './farm.ts'
import { fromSave, toSave } from './save.ts'
import { tileIndex } from './map.ts'
import { joinIntent, playerOf } from './test-helpers.ts'

const SAVED =
  '{"version":1,"seed":77,"time":487330,"clockMs":7330,"year":1,"season":"spring","day":2,"gold":150,"rng":77,"plots":{"244":{"watered":false,"crop":{"kind":"dewbulb","days":1,"withered":false}},"245":{"watered":false,"crop":{"kind":"dewbulb","days":0,"withered":false}},"247":{"watered":false,"crop":null}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":7},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":1,"energy":50},{"id":"bo","name":"Bo","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":9},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":0,"energy":50}]}'

/** The exact output of `toSave` in the last version before the 96 wide map (commit c26b46c), played there: day 4, three ripe crops, three channels. */
const SAVED_V2 =
  '{"version":2,"seed":4242,"time":73400,"clockMs":73160,"year":1,"season":"spring","day":4,"gold":60,"rng":4242,"plots":{"243":{"watered":true,"crop":{"kind":"dewbulb","days":3,"withered":false,"rarity":"rare"}},"244":{"watered":true,"crop":{"kind":"dewbulb","days":3,"withered":false}},"245":{"watered":true,"crop":{"kind":"dewbulb","days":3,"withered":false,"rarity":"rare"}}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":6},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":3,"energy":94,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0},"thisSeason":{"earned":0,"tilled":3,"planted":3,"watered":3,"harvested":0}}],"settings":{"dayMinutes":8,"seasonDays":7,"weather":"full","orders":"normal","energy":100,"recap":"full","moveSpeed":"normal","rarity":"normal"},"upgrades":{"hoe":1,"wateringCan":1,"basket":1,"sluice":1},"channels":[214,253,254],"orders":{"size":1,"progress":[0,0,0,0,0]},"ribbons":{"spring":0,"summer":0,"autumn":0,"winter":0},"packDraws":0,"packBought":false}'

/** The exact output of `toSave` in the last version before the Stock update (commit 1ab27ba, its switches on), played there: a crop, a cleared weed, a log hit once, a chest. */
const SAVED_V3 =
  '{"version":3,"seed":4242,"time":150,"clockMs":10,"year":1,"season":"spring","day":2,"gold":150,"rng":4242,"plots":{"580":{"watered":true,"crop":{"kind":"dewbulb","days":1,"withered":false}}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":8},{"item":"tanglehook","count":1},{"item":"rubblemaul","count":1},null,{"item":"wood","count":2},{"item":"fibre","count":1},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":5,"energy":100,"today":{"earned":0,"tilled":0,"planted":0,"watered":0,"harvested":0,"cleared":0},"thisSeason":{"earned":0,"tilled":1,"planted":1,"watered":1,"harvested":0,"cleared":1}}],"settings":{"dayMinutes":8,"seasonDays":7,"weather":"full","orders":"normal","energy":100,"recap":"full","moveSpeed":"normal","rarity":"normal","overgrowth":"light"},"upgrades":{"hoe":1,"wateringCan":1,"basket":1,"sluice":1,"tanglehook":1,"rubblemaul":1},"channels":[],"orders":{"size":1,"progress":[0,0,0,0,0]},"ribbons":{"spring":0,"summer":0,"autumn":0,"winter":0},"packDraws":0,"packBought":false,"objects":{"579":{"kind":"log","hp":2},"581":null,"3375":{"kind":"weed","hp":1},"5546":{"kind":"weed","hp":1}},"chests":{"581":[{"item":"wood","count":5},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]},"clearHome":false}'

/** The plots of the old save by x and y; its map was 40 wide. */
function onNewMap(plots: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(plots).map(([key, plot]) => [String(tileIndex(Number(key) % 40, Math.floor(Number(key) / 40))), plot]))
}

describe('a save from before grid movement', () => {
  it('loads and saves back with all its data, plus the fields of versions 2 to 4', () => {
    const state = fromSave(JSON.parse(SAVED))
    if (state === null) throw new Error('the old save was refused')
    const old = JSON.parse(SAVED) as { plots: Record<string, unknown> }
    const save = toSave(state)
    expect(save).toMatchObject({ ...old, version: 4, plots: onNewMap(old.plots), clearHome: true })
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
    const zeros = { cleared: 0, tended: 0, collected: 0 }
    expect(toSave(state)).toEqual({
      ...old,
      version: 4,
      plots: onNewMap(old.plots),
      channels: [tileIndex(14, 5), tileIndex(13, 6), tileIndex(14, 6)],
      players: old.players.map((p) => ({ ...p, today: { ...p.today, ...zeros }, thisSeason: { ...p.thisSeason, ...zeros } })),
      settings: { ...old.settings, overgrowth: 'light' },
      upgrades: { ...old.upgrades, tanglehook: 1, rubblemaul: 1 },
      objects: {},
      chests: {},
      clearHome: true,
      orders: { ...old.orders, animals: 0 },
      pens: {},
      trees: {},
      decor: {},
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
    const old = JSON.parse(SAVED_V3) as { players: { today: object; thisSeason: object }[]; orders: object }
    const state = fromSave(old)
    if (state === null) throw new Error('the version 3 save was refused')
    const zeros = { tended: 0, collected: 0 }
    expect(toSave(state)).toEqual({
      ...old,
      version: 4,
      players: old.players.map((p) => ({ ...p, today: { ...p.today, ...zeros }, thisSeason: { ...p.thisSeason, ...zeros } })),
      orders: { ...old.orders, animals: 0 },
      pens: {},
      trees: {},
      decor: {},
    })
    expect(JSON.stringify(old)).toBe(SAVED_V3)
  })
})
