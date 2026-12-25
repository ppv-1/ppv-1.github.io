// The Pond and pantry contract: every switch is on, what the engine does with them all off, and the shared wiring. The main session owns this file.
// It must stay green when the lanes fill in their modules, so it asks the stubs only for answers that never change.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { farmMinute } from './clock.ts'
import { FISH_IDS, isFishId, isItemId, isMachineId, isProduceId, isProductId, isRawId, isShopItemId, isToolId, MACHINE_IDS, productOf } from './common.ts'
import * as constants from './constants.ts'
import { sellPrice } from './crops.ts'
import { advance, createFarm } from './farm.ts'
import { machineLimit } from './fixtures.ts'
import { canonicalJson, fnv1a } from './hash.ts'
import { isIntent } from './intents.ts'
import { machineState } from './machines.ts'
import { tileIndex } from './map.ts'
import { rarityAt } from './rarity.ts'
import { fromSave, toSave } from './save.ts'
import { addAbsent, addPlayer, eventsOfType, joinIntent, makeState, slotsWith, SWITCHES_OFF } from './test-helpers.ts'
import type { FarmState, Intent, ItemId, MachineId } from './types.ts'

const at = (x: number, y: number): string => String(tileIndex(x, y))
const cast: Intent = { type: 'cast', t: 0, playerId: 'p1', tx: 11, ty: 10 }
const reel: Intent = { type: 'reel', t: 0, playerId: 'p1', hits: 3 }
const use: Intent = { type: 'useItem', t: 0, playerId: 'p1', tx: 11, ty: 10 }
const step: Intent = { type: 'move', t: 0, playerId: 'p1', dx: 1, dy: 0, run: false }
const NEW_ITEMS = Object.keys(constants.ITEM_NAMES).slice(60) as ItemId[]
const NO_EXTRAS = { catch: false, make: false }

/** p1 at (10,10), facing right, with one item in hand. */
function farm(item: ItemId = 'hoe') {
  const state = makeState()
  const player = addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'right', inventory: slotsWith({ 0: { item, count: 1 } }) })
  return { state, player }
}

/** `n` empty machines of a kind in a row of new land, out of everybody's way. */
function placeRow(state: FarmState, kind: MachineId, n: number): void {
  for (let i = 0; i < n; i++) state.machines[at(50 + 2 * i, 48)] = { kind, load: null }
}

describe('pantry switches (pantry.md, task breakdown)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  async function engineOff() {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, ...SWITCHES_OFF }))
    return { ...(await import('./farm.ts')), ...(await import('./economy.ts')), ...(await import('./fixtures.ts')) }
  }

  it('are all on', () => {
    const { FISHING_ON, MACHINES_ON, PANTRY_ORDERS_ON } = constants
    expect([FISHING_ON, MACHINES_ON, PANTRY_ORDERS_ON]).toEqual([true, true, true])
  })

  it('off: nothing new is sold, used or cast, and no machine is seen', async () => {
    const { advance, fixtureAt, shopStock, validateIntent } = await engineOff()
    expect(shopStock(makeState()).map((o) => o.item)).toEqual(['dewbulbSeed', 'sunpodSeed', 'channel'])
    for (const item of NEW_ITEMS) expect(validateIntent(farm(item).state, use)).toBe('notUsable')
    const { state, player } = farm()
    state.machines[at(11, 10)] = { kind: 'pulpPress', load: { item: 'dewbulb', readyAt: 0 } }
    expect([cast, reel].map((intent) => validateIntent(state, intent))).toEqual(['notUsable', 'notUsable'])
    expect(validateIntent(state, { ...cast, type: 'harvest' })).toBe('nothingToHarvest')
    expect(validateIntent(state, use)).toBeNull() // the hoe tills there
    expect(fixtureAt(state, tileIndex(11, 10))).toBeNull()
    advance(state, [step], 240)
    expect(player.x).toBe(11500)
  })

  it('off: a night leaves machines alone, and a new season has five orders, whatever was caught or placed', async () => {
    const { advance } = await engineOff()
    const state = makeState({ day: 7 })
    placeRow(state, 'pulpPress', 4)
    state.machines[at(50, 48)] = { kind: 'pulpPress', load: { item: 'dewbulb', readyAt: 7 } }
    const before = structuredClone(state.machines)
    addPlayer(state, 'p1', { asleep: true, thisSeason: { fished: 5 } })
    advance(state, [], 10)
    expect(state.machines).toEqual(before)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 0, extras: NO_EXTRAS })
  })
})

describe('the shape of the new intents, items and state', () => {
  it('isIntent takes cast and reel at their limits only (rules 2.1 and 9.1)', () => {
    expect([cast, { ...cast, tx: 95, ty: 63 }, reel, { ...reel, hits: 0 }].map(isIntent)).toEqual([true, true, true, true])
    for (const edit of [{ tx: 96 }, { ty: 64 }, { tx: -1 }, { ty: 0.5 }]) expect(isIntent({ ...cast, ...edit })).toBe(false)
    for (const hits of [4, -1, 1.5, '1', undefined]) expect(isIntent({ ...reel, hits })).toBe(false)
  })

  it('the 66 new items stand last in ITEM_NAMES, in the order of the codes 61 to 126 (rule 10.2)', () => {
    expect(NEW_ITEMS).toHaveLength(66)
    expect(NEW_ITEMS.every(isItemId)).toBe(true)
    expect(NEW_ITEMS.slice(0, 15)).toEqual(['withyRod', ...FISH_IDS, ...MACHINE_IDS])
    const code = (n: number) => NEW_ITEMS[n - 61]
    expect([76, 91, 92, 94, 95, 113, 114, 116, 117, 126].map(code)).toEqual([
      'dewbulbCordial',
      'hushcapCordial',
      'veilpearCordial',
      'frostmedlarCordial',
      'dewbulbDried',
      'frostmedlarDried',
      'quibbinEggChurned',
      'lumbrelCreamChurned',
      'siltwinkSmoked',
      'moonladleSmoked',
    ])
    expect(NEW_ITEMS.filter(isToolId)).toEqual(['withyRod'])
    expect(NEW_ITEMS.filter(isShopItemId)).toEqual(['withyRod', ...MACHINE_IDS])
    expect(NEW_ITEMS.filter(isFishId)).toEqual(FISH_IDS)
    expect(NEW_ITEMS.filter(isMachineId)).toEqual(MACHINE_IDS)
    expect(NEW_ITEMS.filter(isProduceId)).toEqual([...FISH_IDS, ...NEW_ITEMS.slice(15)])
    expect(NEW_ITEMS.filter(isProductId)).toEqual(Object.keys(constants.PRODUCTS))
    for (const item of ['toString', '__proto__', 'Cordial', 'siltwinkCordial']) expect(isItemId(item)).toBe(false)
  })

  it('names follow rule 6.1', () => {
    const names = (['withyRod', 'emberBox', 'dewbulbCordial', 'dewbulbDried', 'quibbinEggChurned', 'fennockFlossChurned', 'lumbrelCreamChurned', 'siltwinkSmoked'] as const).map((id) => constants.ITEM_NAMES[id])
    expect(names).toEqual(['Withy rod', 'Ember box', 'Dewbulb cordial', 'Dried Dewbulb', 'Quibbin custard', 'Fennock felt', 'Lumbrel butter', 'Smoked Siltwink'])
  })

  it('PP-AC-13 prices follow rule 6.9, and every product sells for more than its raw item at every rarity', () => {
    expect([sellPrice('dewbulbCordial'), sellPrice('dewbulbDried'), sellPrice('dewbulbCordial', 'epic'), sellPrice('dewbulbDried', 'epic')]).toEqual([70, 85, 140, 170])
    expect([sellPrice('gildplumCordial', 'mythic'), sellPrice('gildplumDried', 'mythic')]).toEqual([5880, 7140])
    expect([sellPrice('siltwink', 'rare'), sellPrice('siltwinkSmoked', 'rare'), sellPrice('lumbrelCreamChurned')]).toEqual([18, 36, 112])
    for (const [id, { raw }] of Object.entries(constants.PRODUCTS)) {
      for (const rarity of constants.RARITIES) expect(sellPrice(id as ItemId, rarity)).toBeGreaterThan(sellPrice(raw, rarity) ?? Infinity)
    }
    expect((['withyRod', ...MACHINE_IDS] as const).every((item) => sellPrice(item) === null)).toBe(true)
  })

  it('productOf: each machine takes its own group only', () => {
    const taken = MACHINE_IDS.map((kind) => (Object.keys(constants.ITEM_NAMES) as ItemId[]).filter((item) => productOf(kind, item) !== null))
    expect(taken.map((items) => items.length)).toEqual([19, 19, 3, 10])
    expect(taken.flat().every(isRawId)).toBe(true)
    expect([productOf('emberBox', 'siltwink'), productOf('emberBox', 'dewbulb'), productOf('sunRack', 'dewbulbCordial')]).toEqual(['siltwinkSmoked', null, null])
  })

  it('a new farm round-trips, and a version 4 save gains the new fields and keeps the rest (rule 9.2)', () => {
    const state = createFarm(7)
    advance(state, [joinIntent(0, 'p1'), joinIntent(0, 'p2')], 10)
    state.orders.size = 2
    const save = toSave(state)
    expect(save).toMatchObject({ version: constants.SAVE_VERSION, machines: {}, mostPlayers: 2, orders: { extras: NO_EXTRAS } })
    expect(save.players[0]).not.toHaveProperty('line')
    expect(toSave(fromSave(save) as FarmState)).toEqual(save)

    const v4 = JSON.parse(JSON.stringify({ ...save, version: 4 })) as Record<string, unknown> & typeof save
    for (const key of ['machines', 'mostPlayers']) delete v4[key]
    delete (v4.orders as Partial<typeof v4.orders>).extras
    for (const p of v4.players as (Partial<(typeof v4.players)[0]> & Pick<(typeof v4.players)[0], 'today' | 'thisSeason'>)[]) {
      delete p.casts
      for (const tally of [p.today, p.thisSeason] as Partial<typeof p.today>[]) for (const key of ['fished', 'made'] as const) delete tally[key]
    }
    expect(toSave(fromSave(v4) as FarmState)).toEqual(save)
    expect(fromSave({ ...v4, orders: { ...v4.orders, size: 3 } })?.mostPlayers).toBe(3)
    expect([fromSave({ ...v4, players: null }), fromSave({ ...v4, orders: null })]).toEqual([null, null])
  })

  it('toSave copies machines, and shares nothing', () => {
    const state = makeState()
    state.machines = {
      [at(11, 10)]: { kind: 'pulpPress', load: { item: 'dewbulb', rarity: 'rare', readyAt: 360 } },
      [at(12, 10)]: { kind: 'emberBox', load: null },
    }
    const save = toSave(state)
    expect(save.machines).toEqual(state.machines)
    const load = save.machines[at(11, 10)]?.load
    if (load) load.readyAt = 0
    expect(state.machines[at(11, 10)]?.load?.readyAt).toBe(360)
  })
})

describe('what is real already', () => {
  it('farmMinute counts nights, and a load is done at its readyAt (rules 5.1, 5.2 and 5.6)', () => {
    expect(farmMinute(makeState())).toBe(0)
    const evening = makeState({ day: 4, clockMs: 14 * 60 * constants.MS_PER_GAME_MINUTE })
    expect(farmMinute(evening)).toBe(5160)
    expect(farmMinute(makeState({ day: 5 }))).toBe(5760)
    expect(farmMinute(makeState({ day: 5, clockMs: 60 * 300, settings: { dayMinutes: 6 } }))).toBe(5820)
    const press = { kind: 'pulpPress' as const, load: { item: 'dewbulb' as const, readyAt: 5160 } }
    expect([machineState(evening, press), machineState(makeState({ day: 4 }), press), machineState(evening, { ...press, load: null })]).toEqual(['done', 'busy', 'empty'])
  })

  it('PP-AC-35 mostPlayers rises with joins and never falls; the limit follows it (rule 6.4)', () => {
    const state = createFarm(1)
    expect([state.mostPlayers, machineLimit(state)]).toEqual([1, 4])
    const seen: number[] = []
    const run = (intent: Intent): void => {
      advance(state, [intent], state.time + 10)
      seen.push(state.mostPlayers)
    }
    run(joinIntent(0, 'a'))
    run(joinIntent(10, 'b'))
    run({ type: 'leave', t: 20, playerId: 'b' })
    run(joinIntent(30, 'b'))
    run(joinIntent(40, 'c'))
    run(joinIntent(50, 'd'))
    run({ type: 'leave', t: 60, playerId: 'a' })
    expect(seen).toEqual([1, 2, 2, 2, 3, 4, 4])
    expect(machineLimit(state)).toBe(7)
  })

  it('rarityAt gives the vectors of rule 4.8 and never beats MAX_LUCK', () => {
    const rolls = [326, 592, 80].map((r) => [1, 1, 2].map((luck, i) => rarityAt(r, i === 0 ? 0 : luck)))
    expect(rolls).toEqual([['common', 'common', 'rare'], ['common', 'common', 'common'], ['common', 'rare', 'epic']])
    expect(rarityAt(0, 0)).toBe('common')
    for (let r = 0; r < 1000; r++) expect(rarityAt(r, 9)).toBe(rarityAt(r, constants.MAX_LUCK))
  })

  it('a line comes in on a turn, a step, selectSlot, moveItem, sleep and a day end, not on a stop; casts go back to 0 (rules 1.5 and 9.4)', () => {
    const after = (intent: Intent | null) => {
      const { state, player } = farm()
      if (intent?.type === 'sleep') Object.assign(player, { x: 5500, y: 5500 })
      if (intent === null) player.asleep = true
      addPlayer(state, 'p2', { asleep: intent === null })
      const away = addAbsent(state, 'p3', { casts: 9 })
      player.line = { tx: 11, ty: 10, biteAt: 5000 }
      player.casts = 4
      const events = advance(state, intent === null ? [] : [intent], 10)
      expect(eventsOfType(events, 'rejected')).toEqual([])
      return [player.line === null, player.casts, away.casts]
    }
    const base = { t: 0, playerId: 'p1' }
    const ends: Intent[] = [step, { ...step, dx: 0, dy: 1 }, { ...base, type: 'selectSlot', slot: 0 }, { ...base, type: 'moveItem', from: 0, to: 3 }, { ...base, type: 'sleep' }]
    for (const intent of ends) expect(after(intent)).toEqual([true, 4, 9])
    expect(after({ ...step, dx: 0 })).toEqual([false, 4, 9])
    expect(after(null)).toEqual([true, 0, 0])
  })
})

describe('the wiring with the switches on', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  async function engineOn(edit: Partial<typeof constants> = {}) {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, OVERGROWTH_ON: true, FISHING_ON: true, MACHINES_ON: true, ...edit }))
    return {
      ...(await import('./farm.ts')),
      ...(await import('./place-fixture.ts')),
      ...(await import('./chest.ts')),
      ...(await import('./economy.ts')),
      ...(await import('./materials.ts')),
      ...(await import('./objects.ts')),
      ...(await import('./fixtures.ts')),
      ...(await import('./board.ts')),
      ...(await import('./orders.ts')),
    }
  }

  it('PP-AC-18 the orders of before stay the same on 1,000 seeds, with and without animals, whatever is on', async () => {
    const boards = async (switches: Partial<typeof constants>, extras?: FarmState['orders']['extras']) => {
      const { boardOf } = await engineOn(switches)
      const out: unknown[] = []
      for (let seed = 0; seed < 1000; seed++) {
        for (const season of constants.SEASONS) {
          for (const animals of [0, 3]) out.push(boardOf(seed, 1 + (seed % 7), season, 1 + (seed % 4), constants.DEFAULT_SETTINGS, animals, extras).filter(({ kind }) => kind !== 'catch' && kind !== 'make'))
        }
      }
      return fnv1a(canonicalJson(out))
    }
    // Worked out with the engine as it was before this update, STOCK_ORDERS_ON.
    expect(await boards({ STOCK_ORDERS_ON: true })).toBe('d8008a67')
    expect(await boards({ STOCK_ORDERS_ON: true, PANTRY_ORDERS_ON: true }, { catch: true, make: true })).toBe('d8008a67')
  }, 60_000)

  it('progress has one entry per order (rule 8.3)', async () => {
    const { progressLength } = await engineOn()
    const length = (animals: number, make: boolean, orders: 'normal' | 'off' = 'normal') => progressLength({ animals, extras: { catch: true, make } }, { orders })
    expect([length(0, false), length(2, false), length(2, true), length(2, true, 'off')]).toEqual([6, 7, 8, 5])
  })

  it('countFished and countMade raise their tally only (rule 8.7)', async () => {
    const { countFished, countMade } = await engineOn()
    const { state, player } = farm()
    countFished(state, player, [])
    countMade(state, player, [])
    countMade(state, player, [])
    expect(player.today).toMatchObject({ fished: 1, made: 2, collected: 0, harvested: 0 })
    expect(state.orders.progress).toEqual([0, 0, 0, 0, 0])
  })

  it('a machine stops a step, takes its tile for a channel and a chest, holds no object, and is no use to a tool but the hoe', async () => {
    const { advance, canUseItem, checkPlaceChest, objectAt, fixtureTiles } = await engineOn()
    const { state, player } = farm('channel')
    state.machines[at(11, 10)] = { kind: 'sunRack', load: null }
    state.objects[at(11, 10)] = { kind: 'rock', hp: 2 }
    expect(fixtureTiles(state)).toEqual([tileIndex(11, 10)])
    expect(objectAt(state, tileIndex(11, 10))).toBeNull()
    expect([canUseItem(state, 'p1', 11, 10), checkPlaceChest(state, player, 11, 10)]).toEqual(['cannotPlace', 'cannotPlace'])
    for (const item of ['wateringCan', 'tanglehook', 'rubblemaul', 'withyRod'] as const) {
      player.inventory[0] = { item, count: 1 }
      expect(canUseItem(state, 'p1', 11, 10)).toBe('notUsable')
    }
    advance(state, [step], 240)
    expect(player.x).toBe(10500)
  })

  it('checkPlace gives the reasons of rule 6.3; the limit is of each kind', async () => {
    const { checkPlace } = await engineOn()
    const { state, player } = farm()
    state.clearHome = true
    const cover = (kind: MachineId, x: number, y: number) => checkPlace(state, player, kind, [{ x, y }])
    expect([cover('pulpPress', 11, 10), cover('pulpPress', 10, 10), cover('pulpPress', 20, 10)]).toEqual([null, 'cannotPlace', 'cannotPlace']) // p1, path
    expect([cover('pulpPress', 1, 1), cover('pulpPress', 1, 2)]).toEqual([null, 'cutsOff'])
    placeRow(state, 'pulpPress', 4)
    expect([cover('pulpPress', 11, 10), cover('sunRack', 11, 10)]).toEqual(['limitReached', null])
    state.mostPlayers = 2
    expect(cover('pulpPress', 11, 10)).toBeNull()
    player.energy = 0
    expect(cover('pulpPress', 11, 10)).toBe('noEnergy')
  })

  it('the counter sells the rod once and the machines, at the prices and materials of rules 1.1 and 6.1', async () => {
    const { checkBuy, shopStock, shopMaterials } = await engineOn()
    expect(shopStock(makeState()).slice(-5)).toEqual([
      { item: 'withyRod', price: 400 },
      { item: 'pulpPress', price: 1200 },
      { item: 'sunRack', price: 1500 },
      { item: 'paddleChurn', price: 1000 },
      { item: 'emberBox', price: 800 },
    ])
    const materials = (overgrowth: 'light' | 'off') => MACHINE_IDS.map((kind) => shopMaterials(makeState({ settings: { overgrowth } }), kind, 2))
    expect(materials('light')).toEqual([{ wood: 60, stone: 20 }, { wood: 80 }, { wood: 60, stone: 10 }, { wood: 20, stone: 80 }])
    expect(materials('off')).toEqual([{}, {}, {}, {}])

    const state = makeState({ clockMs: 72000, gold: 400 })
    const player = addPlayer(state, 'p1', { tile: { x: 14, y: 4 } })
    const rod = (count: number) => checkBuy(state, { type: 'buy', t: 0, playerId: 'p1', item: 'withyRod', count })
    expect([rod(1), rod(2)]).toEqual([null, 'alreadyOwned'])
    player.inventory[9] = { item: 'withyRod', count: 1 }
    state.gold = 0
    expect(rod(1)).toBe('alreadyOwned')
  })

  it('PP-AC-17 after the last winter of MAX_YEAR every load is done, and on no other morning', async () => {
    const { advance } = await engineOn()
    const morning = (year: number) => {
      const state = makeState({ year, season: 'winter', day: 7 })
      addPlayer(state, 'p1', { asleep: true })
      const load = { item: 'dewbulb' as const, readyAt: farmMinute(state) + 99_999 }
      state.machines[at(50, 48)] = { kind: 'sunRack', load }
      advance(state, [], 10)
      return load.readyAt - farmMinute(state)
    }
    expect(morning(constants.MAX_YEAR)).toBe(0)
    expect(morning(constants.MAX_YEAR - 1)).toBe(99_999 - 1440)
  })
})
