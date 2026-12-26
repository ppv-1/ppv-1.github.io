// Machines: pantry.md rules 5 and 6, PP-AC-11, 12, 14 to 17 and the limit part of 35. Everything runs through the engine's own entry points.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { farmMinute } from './clock.ts'
import { isStockItemId, MACHINE_IDS, productOf } from './common.ts'
import type * as constants from './constants.ts'
import { DEFAULT_SETTINGS, ITEM_NAMES, MACHINES, MAP_H, MAP_W, MAX_STACK, MAX_YEAR, PRODUCTS, RARITIES, RARITY_PRICE_PERCENT, TICK_MS } from './constants.ts'
import { sellPrice } from './crops.ts'
import { endDay } from './day-end.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { hashState } from './hash.ts'
import { applyTime } from './intents.ts'
import { starterRecord } from './inventory.ts'
import { checkPlaceMachine, machineState } from './machines.ts'
import { tileAt, tileIndex, tileOfIndex } from './map.ts'
import { objectAt, regrowWeeds } from './objects.ts'
import { countMade } from './orders.ts'
import type * as orders from './orders.ts'
import { replay } from './replay.ts'
import { addPlayer, clockMsAt, cloneState, eventsOfType, fillInventory, joinIntent, makeState, setCrop, setPlot, slotsWith } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { FarmState, GameEvent, HarvestIntent, Intent, ItemId, ItemStack, Machine, MachineId, ProductId, RawId, UseItemIntent, WorldSettings } from './types.ts'

const on = vi.hoisted(() => ({ machines: true, overgrowth: false }))
vi.mock('./constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  get MACHINES_ON() {
    return on.machines
  },
  get OVERGROWTH_ON() {
    return on.overgrowth
  },
}))
vi.mock('./orders.ts', async (original) => {
  const real = await original<typeof orders>()
  return { ...real, countMade: vi.fn(real.countMade) }
})
afterEach(() => {
  on.machines = true
  on.overgrowth = false
  vi.mocked(countMade).mockClear()
})

const ALL_PRODUCTS = Object.entries(PRODUCTS) as [ProductId, { machine: MachineId; raw: RawId }][]
const ALL_ITEMS = Object.keys(ITEM_NAMES) as ItemId[]
/** Home soil in reach of the first two spawns, so p1 and p2 reach it every morning. */
const TX = 5
const TY = 6
const KEY = String(tileIndex(TX, TY))
const use: UseItemIntent = { type: 'useItem', t: 0, playerId: 'p1', tx: TX, ty: TY }
const take: HarvestIntent = { type: 'harvest', t: 0, playerId: 'p1', tx: TX, ty: TY }
const HOE: ItemStack = { item: 'hoe', count: 1 }
const FULL: ItemStack = { item: 'wood', count: MAX_STACK }

/** p1 at spawn 0 with `held` in hand, and `machine` on (TX, TY) if given. */
function farm(machine: Machine | null, held: ItemStack = HOE, options: StateOptions = {}) {
  const state = makeState(options)
  const player = addPlayer(state, 'p1', { inventory: slotsWith({ 0: held }) })
  if (machine !== null) state.machines[KEY] = structuredClone(machine)
  return { state, player }
}

/** Runs intents now, for one tick. */
function act(state: FarmState, ...intents: Intent[]): GameEvent[] {
  return advance(state, intents.map((intent) => ({ ...intent, t: state.time })), state.time + TICK_MS)
}

/** The refusal of an intent, which must leave the state as it was. */
function refusal(state: FarmState, intent: Intent) {
  const before = hashState(state)
  const reason = validateIntent(state, intent)
  expect(hashState(state)).toBe(before)
  return reason
}

const reasons = (events: GameEvent[]) => eventsOfType(events, 'rejected').map((e) => e.reason)

/** `n` empty machines of a kind on new land, out of everybody's way. */
function placeRow(state: FarmState, kind: MachineId, n: number): void {
  for (let i = 0; i < n; i++) state.machines[String(tileIndex(50 + 2 * i, 48))] = { kind, load: null }
}

describe('placing (rules 6.3 and 6.4, PP-AC-14)', () => {
  it.each(MACHINE_IDS)('%s: an empty machine, one item and 1 energy less, the empty plot gone, one `placed`', (kind) => {
    const { state, player } = farm(null, { item: kind, count: 2 })
    setPlot(state, TX, TY)
    const { energy } = player
    expect(act(state, use)).toEqual([{ type: 'placed', t: 0, playerId: 'p1', tx: TX, ty: TY, item: kind }])
    expect([state.machines, state.plots]).toEqual([{ [KEY]: { kind, load: null } }, {}])
    expect([player.inventory[0], player.energy]).toEqual([{ item: kind, count: 1 }, energy - 1])
  })

  it('gives its reasons in order, and a refusal changes nothing', () => {
    on.overgrowth = true
    const { state, player } = farm(null, { item: 'sunRack', count: 1 })
    state.clearHome = true
    const [x, y] = [1, 2] // a machine here parts (1,1) from the farm
    const key = String(tileIndex(x, y))
    const sleeper = addPlayer(state, 'p2', { tile: { x, y }, asleep: true })
    Object.assign(player, { x: 2500, y: 2500, energy: 0, asleep: true })
    state.objects[key] = { kind: 'weed', hp: 1 }
    placeRow(state, 'sunRack', 4)
    const place = { ...use, tx: x, ty: y }
    const fixes: [string, () => void][] = [
      ['asleep', () => (player.asleep = false)],
      [
        'overgrown',
        () => {
          delete state.objects[key]
          setCrop(state, x, y, { kind: 'dewbulb', withered: true }) // an object never shows on a plot
        },
      ],
      ['cannotPlace', () => (sleeper.y += 5000)],
      ['occupied', () => delete state.plots[key]],
      ['limitReached', () => (state.machines = {})],
    ]
    for (const [reason, fix] of fixes) {
      expect(refusal(state, place)).toBe(reason)
      fix()
    }
    expect(refusal(state, place)).toBe('cutsOff')
    expect(refusal(state, { ...place, ty: 1 })).toBe('noEnergy')
    expect(refusal(state, { ...place, playerId: 'nobody' })).toBe('unknownPlayer')
    expect(refusal(state, { ...place, tx: 9 })).toBe('outOfReach')
    player.inventory[0] = null
    expect(refusal(state, place)).toBe('noItem')
  })

  it('on the whole map only soil takes one, so path and with it the ring lanes stay open', () => {
    const { state, player } = farm(null)
    for (let tile = 0; tile < MAP_W * MAP_H; tile++) {
      const { x, y } = tileOfIndex(tile)
      const reason = checkPlaceMachine(state, player, 'pulpPress', x, y)
      if (tileAt(x, y) === 'soil') expect([null, 'cutsOff']).toContain(reason)
      else expect(reason).toBe('cannotPlace')
    }
  })

  it('another machine and a channel take the tile', () => {
    const { state } = farm({ kind: 'pulpPress', load: null }, { item: 'pulpPress', count: 1 })
    expect(refusal(state, use)).toBe('cannotPlace')
    state.machines = {}
    state.channels = [tileIndex(TX, TY)]
    expect(refusal(state, use)).toBe('cannotPlace')
    state.channels = []
    expect(refusal(state, use)).toBeNull()
  })

  it.each([1, 2, 3, 4])('PP-AC-35: with mostPlayers %i the farm takes 3 more than that of each kind, bags not counted', (mostPlayers) => {
    const limit = mostPlayers + 3
    const { state, player } = farm(null, { item: 'emberBox', count: 9 })
    state.mostPlayers = mostPlayers
    placeRow(state, 'emberBox', limit - 1)
    act(state, use)
    expect(Object.keys(state.machines)).toHaveLength(limit)
    const next = { ...use, tx: 3 }
    expect(refusal(state, next)).toBe('limitReached')
    endDay(state, false, []) // one player alone, a night later: nothing shrank and nothing grew
    expect([Object.keys(state.machines).length, refusal(state, next)]).toEqual([limit, 'limitReached'])
    player.inventory[0] = { item: 'sunRack', count: 1 }
    expect(refusal(state, next)).toBeNull()
    player.inventory[0] = { ...HOE }
    act(state, use)
    player.inventory[0] = { item: 'emberBox', count: 1 }
    expect(refusal(state, next)).toBeNull()
  })

  it('PP-AC-35: a second player who joins and leaves raises the limit for good', () => {
    const state = createFarm(1)
    const record = { ...starterRecord('p1', 'p1', 100), inventory: slotsWith({ 0: { item: 'emberBox', count: 2 } }) }
    act(state, joinIntent(0, 'p1', 'p1', record))
    placeRow(state, 'emberBox', 4)
    expect(refusal(state, use)).toBe('limitReached')
    act(state, joinIntent(0, 'p2'))
    act(state, { type: 'leave', t: 0, playerId: 'p2' })
    expect(reasons(act(state, use))).toEqual([])
    expect(refusal(state, { ...use, tx: 3 })).toBe('limitReached')
  })

  it('blocks a step, and nothing is generated or grows back there', () => {
    on.overgrowth = true
    const { state, player } = farm(null)
    const overgrown = Array.from({ length: MAP_W * MAP_H }, (_, tile) => tile).find((tile) => objectAt(state, tile) !== null) ?? -1
    expect(overgrown).toBeGreaterThan(0)
    state.machines = { [String(overgrown)]: { kind: 'sunRack', load: null }, [String(tileIndex(4, 6))]: { kind: 'sunRack', load: null } }
    expect(objectAt(state, overgrown)).toBeNull()
    for (state.day = 1; state.day <= 300; state.day++) regrowWeeds(state)
    expect(Object.keys(state.objects).length).toBeGreaterThan(0)
    for (const tile of Object.keys(state.machines)) expect(state.objects).not.toHaveProperty(tile)
    state.day = 1
    advance(state, [{ type: 'move', t: 0, playerId: 'p1', dx: 0, dy: 1, run: false }], 500)
    expect(player.y).toBe(5500)
  })
})

describe('loading (rule 6.5, PP-AC-11)', () => {
  it.each(MACHINE_IDS)('%s takes its own group and refuses everything else', (kind) => {
    for (const item of ALL_ITEMS) {
      const { state, player } = farm({ kind, load: null }, { item, count: 1 })
      player.energy = 0 // costs none
      const { minutes } = MACHINES[kind]
      const events = act(state, use)
      if (productOf(kind, item) !== null) {
        expect(events).toEqual([{ type: 'machineLoaded', t: 0, playerId: 'p1', tx: TX, ty: TY, kind, item }])
        expect([state.machines[KEY], player.inventory[0], player.energy]).toEqual([{ kind, load: { item, readyAt: minutes } }, null, 0])
      } else if (item === 'hoe') {
        expect(reasons(events)).toEqual(['noEnergy'])
      } else {
        // The rows of other tools and of things that are placed are not the machine's (stock.md rules 11.1 and 11.2); feed and compost have none here.
        const own = /^(wateringCan|tanglehook|rubblemaul|withyRod)$/.test(item) ? 'notUsable' : item === 'channel' || item === 'chest' || item in MACHINES || (isStockItemId(item) && !/feedMix|Compost$/.test(item)) ? 'cannotPlace' : 'wrongItem'
        expect([item, ...reasons(events)]).toEqual([item, own])
      }
    }
  })

  it.each(RARITIES)('one %s item of the stack goes in and keeps its rarity, done after the minutes of the kind', (rarity) => {
    const mark = rarity === 'common' ? {} : { rarity }
    const { state, player } = farm({ kind: 'sunRack', load: null }, { item: 'gildplum', count: 3, ...mark }, { day: 4, clockMs: clockMsAt(20, 0) })
    expect(act(state, use)).toEqual([{ type: 'machineLoaded', t: 0, playerId: 'p1', tx: TX, ty: TY, kind: 'sunRack', item: 'gildplum', ...mark }])
    expect(player.inventory[0]).toEqual({ item: 'gildplum', count: 2, ...mark })
    expect(state.machines[KEY]).toEqual({ kind: 'sunRack', load: { item: 'gildplum', readyAt: 5880, ...mark } }) // rule 5.6
  })

  it('wrongItem comes before machineBusy; a done load is busy too', () => {
    for (const readyAt of [0, 999]) {
      const { state, player } = farm({ kind: 'emberBox', load: { item: 'siltwink', readyAt } }, { item: 'dewbulbCordial', count: 1 })
      expect(refusal(state, use)).toBe('wrongItem')
      player.inventory[0] = { item: 'siltwink', count: 1 }
      expect(refusal(state, use)).toBe('machineBusy')
    }
  })
})

describe('taking out (rule 6.6, PP-AC-12)', () => {
  it.each(ALL_PRODUCTS)('%s is made of its raw item, at its price at every rarity', (product, { machine: kind, raw }) => {
    for (const rarity of RARITIES) {
      const mark = rarity === 'common' ? {} : { rarity }
      const { state, player } = farm({ kind, load: null }, { item: raw, count: 1, ...mark })
      act(state, use)
      const due = MACHINES[kind].minutes * 400
      advance(state, [], due - TICK_MS)
      expect(refusal(state, take)).toBe('notReady')
      act(state)
      const { rng } = state
      player.energy = 0
      const counted: string[][] = []
      vi.mocked(countMade).mockImplementationOnce((_state, _player, events) => void counted.push(events.map((e) => e.type)))
      const events = act(state, take)
      expect(events).toEqual([{ type: 'collected', t: due, playerId: 'p1', tx: TX, ty: TY, item: product, count: 1, ...mark }])
      expect(counted).toEqual([['collected']]) // called once, after the event
      expect(player.inventory[0]).toEqual({ item: product, count: 1, ...mark })
      expect([state.machines[KEY], state.rng, player.energy]).toEqual([{ kind, load: null }, rng, 0])
      const common = Math.floor(((sellPrice(raw) ?? 0) * MACHINES[kind].percent) / 100)
      expect(sellPrice(product, rarity)).toBe(Math.floor((common * RARITY_PRICE_PERCENT[rarity]) / 100))
    }
  })

  it('covers all 51 products', () => {
    expect(ALL_PRODUCTS).toHaveLength(51)
  })

  it('counts one `made`, and neither `collected` nor `harvested`', () => {
    const { state, player } = farm({ kind: 'pulpPress', load: { item: 'dewbulb', readyAt: 0 } })
    act(state, take)
    expect(countMade).toHaveBeenCalledTimes(1)
    for (const tally of [player.today, player.thisSeason]) expect(tally).toMatchObject({ made: 1, collected: 0, harvested: 0 })
  })

  it('nothingToHarvest, notReady, then inventoryFull; the product waits three days and a season change', () => {
    const { state, player } = farm({ kind: 'pulpPress', load: null }, HOE, { day: 6 })
    fillInventory(state, 'p1', FULL)
    player.inventory[1] = { item: 'dewbulbCordial', count: MAX_STACK - 1 } // another rarity is no room
    expect(refusal(state, take)).toBe('nothingToHarvest')
    const load = { item: 'dewbulb' as const, rarity: 'epic' as const, readyAt: farmMinute(state) + 1 }
    state.machines[KEY] = { kind: 'pulpPress', load: { ...load } }
    expect(refusal(state, take)).toBe('notReady')
    advance(state, [], 400)
    expect(reasons(act(state, take))).toEqual(['inventoryFull'])
    for (let night = 0; night < 3; night++) endDay(state, false, [])
    expect([state.season, refusal(state, take)]).toEqual(['summer', 'inventoryFull'])
    expect([state.machines[KEY], state.bin]).toEqual([{ kind: 'pulpPress', load }, []])
    expect(countMade).not.toHaveBeenCalled()
    player.inventory[1] = { item: 'dewbulbCordial', count: MAX_STACK - 1, rarity: 'epic' }
    act(state, take)
    expect(player.inventory[1]).toEqual({ item: 'dewbulbCordial', count: MAX_STACK, rarity: 'epic' })
  })

  it("the basket's swath skips machines", () => {
    const { state, player } = farm({ kind: 'pulpPress', load: { item: 'dewbulb', readyAt: 0 } })
    state.upgrades.basket = 3
    setCrop(state, 4, 6, { kind: 'dewbulb', days: 99 })
    player.facing = 'down'
    act(state, { ...take, tx: 4 })
    expect(state.machines[KEY]?.load).not.toBeNull()
  })
})

describe('machine time (rules 5.2 to 5.5)', () => {
  /** A sun rack loaded at 20:00 on this date, then one night. */
  function overnight(options: StateOptions, end: 'sleep' | 'forced') {
    const { state } = farm({ kind: 'sunRack', load: null }, { item: 'dewbulb', count: 1 }, { clockMs: clockMsAt(20, 0), ...options })
    act(state, use)
    const day = state.day
    if (end === 'sleep') act(state, { type: 'sleep', t: 0, playerId: 'p1' })
    while (state.day === day) advance(state, [], state.time + TICK_MS)
    return state
  }

  it.each(['sleep', 'forced'] as const)('a load at 20:00 is done at 08:00 after a %s day end, across a season and a year end too', (end) => {
    for (const date of [{ day: 4 }, { day: 7 }, { season: 'winter', day: 7 }] as const) {
      const state = overnight(date, end)
      expect(state.clockMs).toBe(0)
      advance(state, [], state.time + 2 * 60 * 400 - TICK_MS)
      expect(refusal(state, take)).toBe('notReady')
      act(state)
      expect(refusal(state, take)).toBeNull()
    }
  })

  it('PP-AC-17: after the last winter of MAX_YEAR every load is done that morning', () => {
    const state = overnight({ year: MAX_YEAR, season: 'winter', day: 7 }, 'sleep')
    expect([state.year, state.season, refusal(state, take)]).toEqual([MAX_YEAR, 'spring', null])
  })

  it('a tick and a night write nothing into a machine', () => {
    const load = { item: 'dewbulb' as const, readyAt: 100 }
    const { state } = farm({ kind: 'pulpPress', load })
    const live = state.machines[KEY]
    Object.freeze(live)
    Object.freeze(live?.load)
    advance(state, [], 100 * 400)
    endDay(state, false, [])
    expect(state.machines[KEY]).toEqual({ kind: 'pulpPress', load })
  })
})

describe('lifting (rule 6.7, PP-AC-15)', () => {
  const busy: Machine = { kind: 'paddleChurn', load: { item: 'lumbrelCream', rarity: 'rare', readyAt: 1 } }

  it('an empty one gives the item, for 1 energy, and leaves bare untilled soil', () => {
    const { state, player } = farm({ kind: 'paddleChurn', load: null })
    const { energy } = player
    expect(act(state, use)).toEqual([{ type: 'lifted', t: 0, playerId: 'p1', tx: TX, ty: TY, item: 'paddleChurn' }])
    expect([state.machines, state.plots, player.energy]).toEqual([{}, {}, energy - 1])
    expect(player.inventory.slice(1, 3)).toEqual([{ item: 'paddleChurn', count: 1 }, null])
  })

  it('a busy one gives the raw item back too, with its rarity', () => {
    const { state, player } = farm(busy)
    expect(act(state, use)).toEqual([{ type: 'lifted', t: 0, playerId: 'p1', tx: TX, ty: TY, item: 'paddleChurn' }])
    expect([state.machines, state.plots]).toEqual([{}, {}])
    expect(player.inventory.slice(1, 3)).toEqual([{ item: 'paddleChurn', count: 1 }, { item: 'lumbrelCream', count: 1, rarity: 'rare' }])
    expect(countMade).not.toHaveBeenCalled()
  })

  it('occupied (done), noEnergy, then inventoryFull, all or nothing', () => {
    const { state, player } = farm({ ...busy, load: { item: 'lumbrelCream', readyAt: 0 } })
    fillInventory(state, 'p1', FULL)
    player.energy = 0
    expect(refusal(state, use)).toBe('occupied')
    state.machines[KEY] = structuredClone(busy)
    expect(refusal(state, use)).toBe('noEnergy')
    player.energy = 1
    expect(refusal(state, use)).toBe('inventoryFull')
    player.inventory[5] = null // one free slot, two items
    const bag = structuredClone(player.inventory)
    expect(reasons(act(state, use))).toEqual(['inventoryFull'])
    expect([state.machines[KEY], player.inventory, player.energy]).toEqual([busy, bag, 1])
    player.inventory[6] = { item: 'lumbrelCream', count: 1, rarity: 'rare' }
    expect(refusal(state, use)).toBeNull()
    player.inventory[6] = { ...FULL }
    player.inventory[5] = { item: 'paddleChurn', count: 1 } // room for the machine only
    expect(refusal(state, use)).toBe('inventoryFull')
  })
})

describe('two players in one tick (PP-AC-16)', () => {
  function pair(machine: Machine) {
    const { state, player } = farm(machine, { item: 'dewbulb', count: 1 })
    const other = addPlayer(state, 'p2', { inventory: slotsWith({ 0: { item: 'dewbulb', count: 1 } }) })
    return { state, player, other }
  }

  it('take out: one product, the second gets nothingToHarvest', () => {
    const { state, player, other } = pair({ kind: 'pulpPress', load: { item: 'sunpod', readyAt: 0 } })
    const events = act(state, take, { ...take, playerId: 'p2' })
    expect(events.map((e) => e.type)).toEqual(['collected', 'rejected'])
    expect(reasons(events)).toEqual(['nothingToHarvest'])
    expect([player.inventory[1], other.inventory[1]]).toEqual([{ item: 'sunpodCordial', count: 1 }, null])
    expect([player.today.made, other.today.made]).toEqual([1, 0])
  })

  it('load: one item used up, the second gets machineBusy', () => {
    const { state, player, other } = pair({ kind: 'pulpPress', load: null })
    expect(reasons(act(state, use, { ...use, playerId: 'p2' }))).toEqual(['machineBusy'])
    expect([player.inventory[0], other.inventory[0]]).toEqual([null, { item: 'dewbulb', count: 1 }])
  })

  it('one empties and the other loads: both work, and the `made` goes to the one who took it out', () => {
    const { state, player, other } = pair({ kind: 'pulpPress', load: { item: 'sunpod', readyAt: 0 } })
    expect(act(state, take, { ...use, playerId: 'p2' }).map((e) => e.type)).toEqual(['collected', 'machineLoaded'])
    expect(state.machines[KEY]?.load).toEqual({ item: 'dewbulb', readyAt: 360 })
    expect([player.today.made, other.today.made]).toEqual([1, 0])
  })
})

describe('replay and determinism', () => {
  const A = 'ana'
  const SETTINGS: WorldSettings = { ...DEFAULT_SETTINGS, overgrowth: 'off' }
  const [HOE_SLOT, CROP_SLOT, PRESS_SLOT] = [0, 1, 2]
  // Ana has both clearing tools, so joining does not put them into the slot of the press (clearing.md rule 4.3).
  const [HOOK, MAUL]: ItemStack[] = [{ item: 'tanglehook', count: 1 }, { item: 'rubblemaul', count: 1 }]
  const NIGHT = 84000
  const MORNING = NIGHT + TICK_MS
  const UNTIL = MORNING + 2000
  const move = (t: number, dx: -1 | 0 | 1, dy: -1 | 0 | 1): Intent => ({ type: 'move', t, playerId: A, dx, dy, run: false })
  const at = (t: number, type: 'useItem' | 'harvest'): Intent => ({ type, t, playerId: A, tx: TX, ty: TY })
  const select = (t: number, slot: number): Intent => ({ type: 'selectSlot', t, playerId: A, slot })
  const record = { ...starterRecord(A, A, 100), inventory: slotsWith({ [HOE_SLOT]: HOE, [CROP_SLOT]: { item: 'dewbulb', count: 2, rarity: 'rare' }, 22: HOOK, 23: MAUL }) }

  /** Ana buys a press, places and loads it, takes the cordial out in the morning, loads it again, lifts it busy and places it once more. */
  const LOG: Intent[] = [
    joinIntent(0, A, A, record),
    move(100, 1, 0),
    move(110, 1, 0), // (4,5) to (14,5)
    move(2500, 0, -1), // up to the counter
    move(2800, 0, 0),
    { type: 'buy', t: 80000, playerId: A, item: 'pulpPress', count: 1 },
    move(80010, 0, 1),
    move(80020, 0, 1),
    move(80200, -1, 0),
    move(82600, 0, 0), // back on (4,5)
    select(83000, PRESS_SLOT),
    at(83010, 'useItem'),
    select(83020, CROP_SLOT),
    at(83030, 'useItem'),
    { type: 'sleep', t: NIGHT, playerId: A },
    at(MORNING + 100, 'harvest'),
    at(MORNING + 200, 'useItem'),
    select(MORNING + 300, HOE_SLOT),
    at(MORNING + 400, 'useItem'),
    select(MORNING + 500, 2),
    at(MORNING + 600, 'harvest'), // nothing is there
  ]
  const run = () => replay(1, LOG, UNTIL, SETTINGS, 1500)

  it('every machine action of the log works', () => {
    const { state, events } = run()
    expect(eventsOfType(events, 'rejected').map((e) => [e.t, e.reason])).toEqual([[MORNING + 600, 'nothingToHarvest']])
    const seen = events.map((e) => e.type).filter((type) => ['placed', 'machineLoaded', 'collected', 'lifted'].includes(type))
    expect(seen).toEqual(['placed', 'machineLoaded', 'collected', 'machineLoaded', 'lifted'])
    expect([state.gold, state.machines]).toEqual([1500 - MACHINES.pulpPress.price, {}])
    const bag = state.players[A]?.inventory.filter((slot) => slot !== null)
    expect(bag).toHaveLength(6)
    expect(bag).toEqual(
      expect.arrayContaining([HOE, HOOK, MAUL, { item: 'pulpPress', count: 1 }, { item: 'dewbulb', count: 1, rarity: 'rare' }, { item: 'dewbulbCordial', count: 1, rarity: 'rare' }]),
    )
  })

  it('gives equal states and events twice, and in chunks through a JSON clone', () => {
    const whole = run()
    expect(run()).toEqual(whole)
    for (const chunk of [170, 5000]) {
      let state = createFarm(1, SETTINGS, 1500)
      const events = []
      while (state.time < UNTIL) {
        const [from, to] = [state.time, Math.min(state.time + chunk, UNTIL)]
        events.push(...advance(state, LOG.filter(({ t }) => applyTime(t) >= from && applyTime(t) < to), to))
        state = cloneState(state)
      }
      expect(events).toEqual(whole.events)
      expect(hashState(state)).toBe(hashState(whole.state))
    }
  })
})

describe('with MACHINES_ON off', () => {
  it('none is sold, placed, loaded or emptied, one in the state is not seen, and time and nights go on as without it', () => {
    on.machines = false
    const { state, player } = farm(null, { item: 'sunRack', count: 1 }, { gold: 1500, clockMs: 80000 })
    expect(refusal(state, use)).toBe('notUsable')
    Object.assign(player, { x: 14500, y: 4500 })
    expect(refusal(state, { type: 'buy', t: 0, playerId: 'p1', item: 'sunRack', count: 1 })).toBe('notInStock')

    const machine: Machine = { kind: 'pulpPress', load: { item: 'dewbulb', readyAt: 0 } }
    expect(refusal(farm(machine, { item: 'dewbulb', count: 1 }).state, use)).toBe('notUsable')
    const last = { year: MAX_YEAR, season: 'winter', day: 7 } as const
    const plain = farm(null, HOE, last).state
    const { state: placed } = farm(machine, HOE, last)
    expect(refusal(placed, take)).toBe('nothingToHarvest')
    const play = (s: FarmState) => [...act(s, use), ...act(s, { type: 'sleep', t: 0, playerId: 'p1' }), ...act(s)]
    expect(play(placed)).toEqual(play(plain)) // the hoe tills there, the day ends
    expect(placed.machines).toEqual({ [KEY]: machine })
    expect({ ...placed, machines: {} }).toEqual(plain)
    expect(machineState(placed, machine)).toBe('done')
  })
})
