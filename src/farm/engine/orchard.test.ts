// Orchard trees: stock.md rule 6, SK-AC-15, 16, 24 and the tree parts of 4, 5 and 14. Everything runs through the engine's own entry points.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as constants from './constants.ts'
import { DEFAULT_SETTINGS, MAX_STACK, MAX_TREES, RARITIES, RARITY_YIELD, SEASONS, TICK_MS, TREES } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { hashState } from './hash.ts'
import { applyTime } from './intents.ts'
import { tileIndex } from './map.ts'
import { countCollected } from './orders.ts'
import type * as orders from './orders.ts'
import { rollRarity } from './rarity.ts'
import { replay } from './replay.ts'
import { addPlayer, cloneState, eventsOfType, fillInventory, joinIntent, makeState, setCrop, setPlot, slotsWith } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { FarmState, HarvestIntent, Intent, ItemStack, OrchardTree, TreeId, UseItemIntent } from './types.ts'

const on = vi.hoisted(() => ({ orchard: true, overgrowth: false }))
vi.mock('./constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  get ORCHARD_ON() {
    return on.orchard
  },
  get OVERGROWTH_ON() {
    return on.overgrowth
  },
}))
vi.mock('./orders.ts', async (original) => {
  const real = await original<typeof orders>()
  return { ...real, countCollected: vi.fn(real.countCollected) }
})
afterEach(() => {
  on.orchard = true
  on.overgrowth = false
  vi.mocked(countCollected).mockClear()
})

const TREE_IDS = Object.keys(TREES) as TreeId[]
/** Home soil in reach of spawn 0, so p1 reaches it every morning. */
const TX = 4
const TY = 6
const TILE = tileIndex(TX, TY)
const KEY = String(TILE)
const use: UseItemIntent = { type: 'useItem', t: 0, playerId: 'p1', tx: TX, ty: TY }
const pick: HarvestIntent = { type: 'harvest', t: 0, playerId: 'p1', tx: TX, ty: TY }

/** p1 at spawn 0 with `held` in hand, and `tree` on (TX, TY) if given. */
function orchard(tree: OrchardTree | null, held: ItemStack = { item: 'hoe', count: 1 }, options: StateOptions = {}) {
  const state = makeState(options)
  const player = addPlayer(state, 'p1', { inventory: slotsWith({ 0: held }) })
  if (tree !== null) state.trees[KEY] = { ...tree }
  return { state, player }
}

/** Runs one intent now, for one tick. */
function act(state: FarmState, intent: Intent) {
  return advance(state, [{ ...intent, t: state.time }], state.time + TICK_MS)
}

function nights(state: FarmState, count: number): void {
  for (let i = 0; i < count; i++) endDay(state, false, [])
}

describe('planting a sapling (rules 1.2, 1.3, 6.2)', () => {
  it.each(TREE_IDS)('%s: a tree at day 0, one sapling and 1 energy less, bare tilled soil gone, one `placed`', (kind) => {
    const { state, player } = orchard(null, { item: `${kind}Sapling`, count: 2 })
    setPlot(state, TX, TY)
    const energy = player.energy
    const events = act(state, use)
    expect(state.trees).toEqual({ [KEY]: { kind, days: 0 } })
    expect(state.plots).toEqual({})
    expect(player.inventory[0]).toEqual({ item: `${kind}Sapling`, count: 1 })
    expect(player.energy).toBe(energy - 1)
    expect(events).toEqual([{ type: 'placed', t: 0, playerId: 'p1', tx: TX, ty: TY, item: `${kind}Sapling` }])
  })

  it('gives the reasons of rule 11.1 in order, and a refusal changes nothing', () => {
    on.overgrowth = true
    const { state, player } = orchard(null, { item: 'veilpearSapling', count: 1 })
    state.clearHome = true
    const [x, y] = [1, 2] // a tree here parts (1,1) from the farm
    const sleeper = addPlayer(state, 'p2', { tile: { x, y }, asleep: true })
    const key = String(tileIndex(x, y))
    player.x = 2500
    player.y = 2500
    player.energy = 0
    player.asleep = true
    state.objects[key] = { kind: 'weed', hp: 1 }
    for (let i = 0; i < MAX_TREES; i++) state.trees[String(tileIndex(50 + i, 52))] = { kind: 'veilpear', days: 0 }

    const plant = { ...use, tx: x, ty: y }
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
      ['limitReached', () => (state.trees = {})],
    ]
    for (const [reason, fix] of fixes) {
      const before = hashState(state)
      expect(validateIntent(state, plant)).toBe(reason)
      expect(hashState(state)).toBe(before)
      fix()
    }
    expect(validateIntent(state, plant)).toBe('cutsOff')
    expect(validateIntent(state, { ...plant, tx: 1, ty: 1 })).toBe('noEnergy')
    expect(validateIntent(state, { ...plant, playerId: 'nobody' })).toBe('unknownPlayer')
    expect(validateIntent(state, { ...plant, tx: 9 })).toBe('outOfReach')
    player.energy = 1
    state.channels = [tileIndex(1, 1)]
    expect(validateIntent(state, { ...plant, tx: 1, ty: 1 })).toBe('cannotPlace')
    player.inventory[0] = null
    expect(validateIntent(state, plant)).toBe('noItem')
  })

  it('refuses path and another tree with cannotPlace', () => {
    const { state } = orchard({ kind: 'veilpear', days: 3 }, { item: 'rustquinceSapling', count: 1 })
    expect(validateIntent(state, use)).toBe('cannotPlace')
    expect(validateIntent(state, { ...use, tx: 5, ty: 5 })).toBe('cannotPlace')
  })

  it('SK-AC-4: the 25th tree gives limitReached; after lifting one the next is accepted', () => {
    const { state, player } = orchard({ kind: 'veilpear', days: 2 }, { item: 'frostmedlarSapling', count: 1 })
    for (let i = 1; i < MAX_TREES; i++) state.trees[String(tileIndex(50 + i, 52))] = { kind: 'veilpear', days: 0 }
    const next = { ...use, tx: 3 }
    expect(validateIntent(state, next)).toBe('limitReached')
    player.inventory[1] = { item: 'hoe', count: 1 }
    player.selectedSlot = 1
    act(state, use)
    player.selectedSlot = 0
    expect(validateIntent(state, next)).toBeNull()
  })
})

describe('lifting (rules 1.6, 6.7, SK-AC-5)', () => {
  it.each([0, 3, 4, 6])('at day %i the sapling comes back, for 1 energy, and no plot is left', (days) => {
    const { state, player } = orchard({ kind: 'rustquince', days })
    const energy = player.energy
    const events = act(state, use)
    expect([state.trees, state.plots]).toEqual([{}, {}])
    expect(player.inventory[1]).toEqual({ item: 'rustquinceSapling', count: 1 })
    expect(player.energy).toBe(energy - 1)
    expect(events).toEqual([{ type: 'lifted', t: 0, playerId: 'p1', tx: TX, ty: TY, item: 'rustquinceSapling' }])
  })

  it('occupied (ripe), then noEnergy, then inventoryFull; a refusal changes nothing', () => {
    const { state, player } = orchard({ kind: 'rustquince', days: 7 })
    fillInventory(state, 'p1', { item: 'wood', count: MAX_STACK })
    player.energy = 0
    const before = hashState(state)
    expect(validateIntent(state, use)).toBe('occupied')
    expect(hashState(state)).toBe(before)
    state.trees[KEY] = { kind: 'rustquince', days: 6 }
    expect(validateIntent(state, use)).toBe('noEnergy')
    player.energy = 1
    expect(validateIntent(state, use)).toBe('inventoryFull')
    player.inventory[5] = null
    expect(validateIntent(state, use)).toBeNull()
  })
})

describe('picking (rule 6.5)', () => {
  it.each(RARITIES)('%s fruit: its yield in one stack, 1 energy, back to day 4, one event, no draw', (rarity) => {
    const mark = rarity === 'common' ? {} : { rarity }
    const { state, player } = orchard({ kind: 'veilpear', days: 7, ...mark })
    const { energy, today } = player
    const rng = state.rng
    const harvested = today.harvested
    const fruit = { item: 'veilpear', count: RARITY_YIELD[rarity], ...mark }
    const counted: string[][] = []
    vi.mocked(countCollected).mockImplementationOnce((_s, _p, _c, _f, events) => void counted.push(events.map((e) => e.type)))
    const events = act(state, pick)
    expect(player.inventory[1]).toEqual(fruit)
    expect(state.trees[KEY]).toEqual({ kind: 'veilpear', days: 4 })
    expect([player.energy, state.rng, today.harvested]).toEqual([energy - 1, rng, harvested])
    expect(eventsOfType(events, 'collected')).toEqual([{ type: 'collected', t: 0, playerId: 'p1', tx: TX, ty: TY, ...fruit }])
    expect(vi.mocked(countCollected).mock.calls.map((call) => call.slice(1, 4))).toEqual([[player, RARITY_YIELD[rarity], 'tree']])
    expect(counted).toEqual([['collected']]) // called after the pick's own event
  })

  it('nothingToHarvest, then noEnergy, then inventoryFull, all or nothing', () => {
    const { state, player } = orchard({ kind: 'veilpear', days: 6 })
    fillInventory(state, 'p1', { item: 'wood', count: MAX_STACK })
    player.inventory[1] = { item: 'veilpear', count: MAX_STACK - 1, rarity: 'epic' }
    player.inventory[2] = { item: 'veilpear', count: 1 } // another rarity is no room
    player.energy = 0
    expect(validateIntent(state, pick)).toBe('nothingToHarvest')
    state.trees[KEY] = { kind: 'veilpear', days: 7, rarity: 'epic' }
    expect(validateIntent(state, pick)).toBe('noEnergy')
    player.energy = 1
    const bag = structuredClone(player.inventory)
    const events = act(state, pick)
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['inventoryFull'])
    expect([player.inventory, state.trees[KEY], player.energy]).toEqual([bag, { kind: 'veilpear', days: 7, rarity: 'epic' }, 1])
    expect(countCollected).not.toHaveBeenCalled()
    player.inventory[1] = { item: 'veilpear', count: MAX_STACK - 2, rarity: 'epic' }
    expect(validateIntent(state, pick)).toBeNull()
  })
})

describe('the night (rules 6.3, 6.4, 6.6)', () => {
  it('SK-AC-15: set on spring 1, grown after 4 nights, and a rustquince waits for summer and is ripe after 10', () => {
    for (const kind of TREE_IDS) {
      const { state } = orchard({ kind, days: 0 })
      const days = Array.from({ length: 10 }, () => {
        nights(state, 1)
        return state.trees[KEY]?.days
      })
      expect(days).toEqual([1, 2, 3, 4, ...{ veilpear: [5, 6, 7, 7, 7, 7], rustquince: [4, 4, 4, 5, 6, 7], frostmedlar: [4, 4, 4, 4, 4, 4] }[kind]])
    }
  })

  it('SK-AC-15: a veilpear set on summer 5 gains no fruit day in autumn or winter, and goes on in spring', () => {
    const { state } = orchard({ kind: 'veilpear', days: 0 }, undefined, { season: 'summer', day: 5 })
    const seen = (count: number) => {
      nights(state, count)
      return [state.season, state.day, state.trees[KEY]?.days]
    }
    expect([seen(3), seen(4), seen(3), seen(7), seen(1), seen(2)]).toEqual([
      ['autumn', 1, 3],
      ['autumn', 5, 4],
      ['winter', 1, 4],
      ['spring', 1, 4],
      ['spring', 2, 5],
      ['spring', 4, 7],
    ])
    state.season = 'winter'
    state.trees[KEY] = { kind: 'veilpear', days: 6 }
    nights(state, 1)
    expect(state.trees[KEY]).toEqual({ kind: 'veilpear', days: 6 })
  })

  // Night n is the night that ends day index n; 7-day seasons, so spring is 0 to 6 and 28 to 34.
  it.each([
    ['veilpear', [6, 9, 12, 29, 32, 35, 38, 41]],
    ['rustquince', [9, 12, 15, 18, 35, 38, 41, 44, 47]],
    ['frostmedlar', [16, 19, 22, 25, 42, 45, 48, 51, 54]],
  ] as const)('%s, set on spring 1 and picked each morning, is ripe after exactly these nights of two years', (kind, expected) => {
    const { state } = orchard({ kind, days: 0 })
    const ripe: number[] = []
    for (let night = 0; night < 2 * SEASONS.length * DEFAULT_SETTINGS.seasonDays; night++) {
      nights(state, 1)
      if (validateIntent(state, pick) !== null) continue
      ripe.push(night)
      act(state, pick)
    }
    expect(ripe).toEqual(expected)
  })

  it('SK-AC-16: ripe fruit keeps its rarity through a whole year; picked, it is ripe again after 3 nights in season', () => {
    const { state } = orchard({ kind: 'rustquince', days: 7, rarity: 'rare' }, undefined, { season: 'summer' })
    setCrop(state, 3, 6, { kind: 'dewbulb' })
    const rng = state.rng
    for (let night = 0; night < SEASONS.length * DEFAULT_SETTINGS.seasonDays; night++) {
      nights(state, 1)
      expect(state.trees[KEY]).toEqual({ kind: 'rustquince', days: 7, rarity: 'rare' })
    }
    expect(state.rng).toBe(rng)
    act(state, pick)
    nights(state, 2)
    expect(state.trees[KEY]?.days).toBe(6)
    nights(state, 1)
    expect(state.trees[KEY]?.days).toBe(7)
  })

  it('SK-AC-24: fruit that ripens on the last night of a season rolls with that night, its tile and the luck of the settings', () => {
    const [LAST, NEXT] = [13, 14] // day indices of summer 7 and autumn 1
    const seen = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      for (const [rarity, luck] of [['off', 0], ['normal', 1], ['lucky', 2]] as const) {
        const { state } = orchard({ kind: 'veilpear', days: 6 }, undefined, { seed, season: 'summer', day: 7, settings: { rarity } })
        nights(state, 1)
        const roll = rollRarity(seed, LAST, TILE, luck)
        expect(state.trees[KEY]).toEqual({ kind: 'veilpear', days: 7, ...(roll === 'common' ? {} : { rarity: roll }) })
        if (roll !== rollRarity(seed, NEXT, TILE, luck)) seen.add(rarity)
      }
    }
    expect([...seen].sort()).toEqual(['lucky', 'normal']) // the day index mattered
  })

  it('rule 6.8: a storm night is one day for a tree', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { state } = orchard({ kind: 'veilpear', days: 0 }, undefined, { seed, day: 4 })
      nights(state, 4)
      expect(state.trees[KEY]?.days).toBe(4)
    }
  })
})

describe('replay and determinism', () => {
  const A = 'ana'
  const SAPLINGS = 5 // the first free slot of the starter bag, after the two clearing tools (clearing.md rule 4.2)
  const FIRST_NIGHT = 84000
  /** Start of day n >= 2: ana sleeps 1 s after each morning, and the day ends in that tick. */
  const morning = (day: number): number => FIRST_NIGHT + TICK_MS + (day - 2) * (1000 + TICK_MS)
  const UNTIL = morning(15)
  const move = (t: number, dx: -1 | 0 | 1, dy: -1 | 0 | 1): Intent => ({ type: 'move', t, playerId: A, dx, dy, run: false })
  const at = (t: number, type: 'useItem' | 'harvest', tx: number): Intent => ({ type, t, playerId: A, tx, ty: TY })
  const select = (t: number, slot: number): Intent => ({ type: 'selectSlot', t, playerId: A, slot })

  /** Ana buys two saplings, plants both, lifts one again and picks the other on days 11 and 14. */
  const LOG: Intent[] = [
    joinIntent(0, A),
    move(100, 1, 0),
    move(110, 1, 0), // (4,5) to (14,5)
    move(2500, 0, -1), // up to the counter
    move(2800, 0, 0),
    { type: 'buy', t: 80000, playerId: A, item: 'rustquinceSapling', count: 2 },
    move(80010, 0, 1),
    move(80020, 0, 1),
    move(80200, -1, 0),
    move(82600, 0, 0), // back on (4,5)
    select(83000, SAPLINGS),
    at(83010, 'useItem', TX),
    at(83020, 'useItem', TX - 1),
    select(83030, 0),
    at(83040, 'useItem', TX - 1),
    { type: 'sleep', t: FIRST_NIGHT, playerId: A },
    ...Array.from({ length: 13 }, (_, i): Intent[] => {
      const start = morning(i + 2)
      const picks = i + 2 === 11 || i + 2 === 14 ? [at(start + 10, 'harvest', TX)] : []
      return [...picks, { type: 'sleep', t: start + 1000, playerId: A }]
    }).flat(),
  ]
  const run = () => replay(1, LOG, UNTIL, DEFAULT_SETTINGS, 1500)

  it('every tree action of the log works', () => {
    const { state, events } = run()
    expect(eventsOfType(events, 'rejected')).toEqual([])
    expect(eventsOfType(events, 'placed').map((e) => e.tx)).toEqual([TX, TX - 1])
    expect(eventsOfType(events, 'lifted').map((e) => e.tx)).toEqual([TX - 1])
    expect(eventsOfType(events, 'collected').map((e) => [e.t, e.item])).toEqual([11, 14].map((day) => [morning(day) + 10, 'rustquince']))
    expect(state.trees).toEqual({ [KEY]: { kind: 'rustquince', days: 5 } })
    expect(state.gold).toBe(1500 - 2 * TREES.rustquince.saplingPrice)
  })

  it('gives equal states and events twice, and in chunks through a JSON clone', () => {
    const whole = run()
    expect(run()).toEqual(whole)
    for (const chunk of [170, 5000]) {
      let state = createFarm(1, DEFAULT_SETTINGS, 1500)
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

describe('with ORCHARD_ON off', () => {
  it('no sapling is sold or planted, a tree in the state is not seen, and a night leaves it alone', () => {
    on.orchard = false
    const { state, player } = orchard(null, { item: 'veilpearSapling', count: 1 }, { gold: 1500, clockMs: 80000 })
    expect(validateIntent(state, use)).toBe('notUsable')
    player.x = 14500
    player.y = 4500
    expect(validateIntent(state, { type: 'buy', t: 0, playerId: 'p1', item: 'veilpearSapling', count: 1 })).toBe('notInStock')

    const plain = orchard(null).state
    const { state: planted } = orchard({ kind: 'veilpear', days: 6 })
    expect(validateIntent(planted, pick)).toBe('nothingToHarvest')
    const play = (s: FarmState) => [...act(s, use), ...advance(s, [{ type: 'sleep', t: s.time, playerId: 'p1' }], s.time + 2 * TICK_MS)]
    expect(play(planted)).toEqual(play(plain)) // the hoe tills there, the day ends
    expect(planted.trees).toEqual({ [KEY]: { kind: 'veilpear', days: 6 } })
    expect({ ...planted, trees: {} }).toEqual(plain)
    expect(plain.day).toBe(2)
  })
})
