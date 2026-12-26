// stock.md rules 2 to 4 with the pens switched on: SK-AC-2, 4 to 14, 27, the pen parts of 25 and 26.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS,
  ENERGY_HARVEST,
  ENERGY_PLACE,
  FEED_PRICE,
  HAPPY_MAX,
  HAPPY_PRODUCES,
  HAPPY_START,
  HAPPY_TENDED,
  MAP_H,
  MAP_W,
  MAX_LUCK,
  MAX_PENS,
  PEN_PRICE,
  PEN_STONE,
  PEN_WOOD,
  RARITY_YIELD,
  REGROW_GAP,
  SPECIES,
  TICK_MS,
  TROUGH_MAX,
} from './constants.ts'
import { SPECIES_IDS } from './common.ts'
import { sellPrice } from './crops.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { penAt } from './fixtures.ts'
import { hashState } from './hash.ts'
import { starterRecord } from './inventory.ts'
import { COUNTER_TILE, tileIndex } from './map.ts'
import { regrowWeeds } from './objects.ts'
import { countCollected, countTend } from './orders.ts'
import type * as Orders from './orders.ts'
import { rarityOf, rollRarity } from './rarity.ts'
import { replay } from './replay.ts'
import { endPensDay, feedCount } from './stock.ts'
import {
  addPlayer,
  clockMsAt,
  cloneState,
  emptySlots,
  eventsOfType,
  eventTypes,
  fillInventory,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setPlot,
  setSlot,
  slotsWith,
} from './test-helpers.ts'
import type { Animal, Facing, FarmState, GameEvent, Intent, ItemId, ItemStack, Pen, RejectReason, ShopItemId, SpeciesId, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), PENS_ON: true, OVERGROWTH_ON: true, STORAGE_ON: true }))
vi.mock('./orders.ts', async (original) => {
  const real = await original<typeof Orders>()
  return { ...real, countTend: vi.fn(real.countTend), countCollected: vi.fn(real.countCollected) }
})
beforeEach(() => void vi.clearAllMocks())

const NO_WILD: Partial<WorldSettings> = { overgrowth: 'off', weather: 'off' }
/** p1 stands on (10,10) and faces right, so a pen placed on the target covers (11..13, 9..11). */
const TX = 11
const TY = 10
const at = (x: number, y: number): string => String(tileIndex(x, y))
const PEN_KEY = at(11, 9)

const use = (tx = TX, ty = TY): Intent => ({ type: 'useItem', t: 0, playerId: 'p1', tx, ty })
const tend = (tx = TX, ty = TY, playerId = 'p1'): Intent => ({ type: 'tend', t: 0, playerId, tx, ty })
const harvest = (tx = TX, ty = TY): Intent => ({ type: 'harvest', t: 0, playerId: 'p1', tx, ty })
const sleep: Intent = { type: 'sleep', t: 0, playerId: 'p1' }
/** p1 goes to the door and sleeps, which ends the day. */
function endOfDay(state: FarmState): GameEvent[] {
  Object.assign(playerOf(state, 'p1'), { x: 4500, y: 5500 })
  return run(state, sleep)
}

function farm(hand: ItemStack | ItemId | null = null, settings: Partial<WorldSettings> = {}): FarmState {
  const state = makeState({ settings: { ...NO_WILD, ...settings } })
  addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'right', inventory: emptySlots() })
  hold(state, hand)
  return state
}
function hold(state: FarmState, hand: ItemStack | ItemId | null): void {
  setSlot(state, 'p1', 0, typeof hand === 'string' ? { item: hand, count: 1 } : hand)
}
/** Content by default: it makes a product on any night it eats. */
const animal = (happiness = 50, over: Partial<Animal> = {}): Animal => ({ happiness, tended: false, product: null, ...over })
/** A pen on the target. */
function putPen(state: FarmState, species: SpeciesId | null = null, trough = 0, animals: Animal[] = [], key = PEN_KEY): Pen {
  return (state.pens[key] = { species, trough, animals })
}
const run = (state: FarmState, ...intents: Intent[]): GameEvent[] =>
  advance(state, intents.map((i) => ({ ...i, t: state.time })), state.time + TICK_MS)

/** The intent is refused with this reason and nothing but the clock changes. */
function refused(state: FarmState, intent: Intent, reason: RejectReason): void {
  const before = { ...cloneState(state), time: 0, clockMs: 0 }
  expect(validateIntent(state, intent)).toBe(reason)
  expect(eventsOfType(run(state, intent), 'rejected').map((e) => e.reason)).toEqual([reason])
  expect({ ...cloneState(state), time: 0, clockMs: 0 }).toEqual(before)
}

describe('placing a pen (rules 1.2 to 1.5, 2.1, SK-AC-2)', () => {
  it.each<[Facing, number, number, number, number]>([
    ['up', 10, 9, 9, 7],
    ['down', 10, 11, 9, 11],
    ['left', 9, 10, 7, 9],
    ['right', 11, 10, 11, 9],
  ])('facing %s it covers the 9 tiles away from the player, empty, and takes the plots below', (facing, tx, ty, left, top) => {
    const state = farm({ item: 'pen', count: 2 })
    const player = playerOf(state, 'p1')
    player.facing = facing
    setPlot(state, left, top, { watered: true, crop: null, compost: 'rich' })
    setPlot(state, left + 2, top + 2)
    setPlot(state, 15, 15)
    const { energy } = player
    expect(run(state, use(tx, ty))).toEqual([{ type: 'placed', t: 0, playerId: 'p1', tx, ty, item: 'pen' }])
    expect(state.pens).toEqual({ [at(left, top)]: { species: null, trough: 0, animals: [] } })
    expect(Object.keys(state.plots)).toEqual([at(15, 15)])
    expect(player.inventory[0]).toEqual({ item: 'pen', count: 1 })
    expect(player.energy).toBe(energy - ENERGY_PLACE)
    for (let y = top - 1; y <= top + 3; y++) {
      for (let x = left - 1; x <= left + 3; x++) {
        expect(penAt(state, tileIndex(x, y)) !== null).toBe(x >= left && x < left + 3 && y >= top && y < top + 3)
      }
    }
  })

  it('is refused for each reason of rule 11.1, in order', () => {
    // p1 on (2,21) looks down at (1..3, 22..24). The pen on (4..6, 24..26) then shuts in the corner (1..3, 25..26).
    const state = farm('pen')
    const player = playerOf(state, 'p1')
    Object.assign(player, { x: 2500, y: 21500, facing: 'down', energy: 0 })
    const target = use(2, 22)
    for (const key of [at(4, 24), at(50, 48), at(54, 48), at(58, 48)]) putPen(state, null, 0, [], key)
    state.objects[at(1, 22)] = { kind: 'rock', hp: 2 }
    const p2 = addPlayer(state, 'p2', { tile: { x: 3, y: 24 }, asleep: true })
    const crop = setCrop(state, 2, 23, { kind: 'dewbulb', withered: true })
    refused(state, target, 'overgrown')
    state.objects = {}
    refused(state, target, 'cannotPlace')
    delete state.players[p2.id]
    refused(state, target, 'occupied')
    crop.crop = null
    refused(state, target, 'limitReached')
    delete state.pens[at(50, 48)]
    refused(state, target, 'cutsOff')
    delete state.pens[at(4, 24)]
    refused(state, target, 'noEnergy')
    player.energy = ENERGY_PLACE
    expect(eventTypes(run(state, target))).toEqual(['placed'])
    refused(state, use(5, 22), 'outOfReach')
    refused(state, target, 'noItem')
  })

  it.each<[string, (state: FarmState) => Intent | void]>([
    ['path', (s) => (Object.assign(playerOf(s, 'p1'), { x: 18500 }), use(19, 10))],
    ['water', (s) => (Object.assign(playerOf(s, 'p1'), { x: 26500, y: 3500 }), use(27, 3))],
    ['the edge of the map', (s) => (Object.assign(playerOf(s, 'p1'), { x: 93500, y: 30500 }), use(94, 30))],
    ['a channel', (s) => void s.channels.push(tileIndex(13, 11))],
    ['a chest', (s) => void (s.chests[at(12, 10)] = emptySlots())],
    ['another pen', (s) => void putPen(s, null, 0, [], at(13, 11))],
    ['an awake player', (s) => void addPlayer(s, 'p2', { tile: { x: 13, y: 9 } })],
  ])('cannotPlace with %s below one tile', (_, place) => {
    const state = farm('pen')
    refused(state, place(state) ?? use(), 'cannotPlace')
  })

  it('cannotPlace while a player steps onto one tile', () => {
    const state = farm('pen')
    addPlayer(state, 'p2', { tile: { x: 14, y: 9 }, facing: 'left' }).x -= 100
    expect(validateIntent(state, use())).toBe('cannotPlace')
  })

  it('a live crop gives occupied', () => {
    const state = farm('pen')
    setCrop(state, 13, 11, { kind: 'dewbulb' }, true)
    refused(state, use(), 'occupied')
  })

  it('no weed comes back within REGROW_GAP tiles of any side', () => {
    const weedNear = (penX: number, penY: number): boolean => {
      const state = makeState({ day: 2, settings: { overgrowth: 'light' } })
      for (let tile = 0; tile < MAP_W * MAP_H; tile++) state.objects[String(tile)] = null
      putPen(state, null, 0, [], at(penX, penY))
      regrowWeeds(state)
      return state.objects[at(31, 47)] !== null // a weed of the first night, clearing.md rule 3.13e
    }
    const near = [[31 + REGROW_GAP, 46], [31 - REGROW_GAP - 2, 46], [30, 47 + REGROW_GAP], [30, 47 - REGROW_GAP - 2]] as const
    expect(near.map(([x, y]) => weedNear(x, y))).toEqual([false, false, false, false])
    const far = [[32 + REGROW_GAP, 46], [31 - REGROW_GAP - 3, 46], [30, 48 + REGROW_GAP], [30, 47 - REGROW_GAP - 3]] as const
    expect(far.map(([x, y]) => weedNear(x, y))).toEqual([true, true, true, true])
  })

  it('SK-AC-4 a 5th pen gives limitReached; after a lift the next is accepted', () => {
    const state = farm('hoe')
    for (let i = 1; i < MAX_PENS; i++) putPen(state, null, 0, [], at(46 + 4 * i, 48))
    putPen(state)
    setSlot(state, 'p1', 1, { item: 'pen', count: 1 })
    playerOf(state, 'p1').selectedSlot = 1
    playerOf(state, 'p1').facing = 'left'
    refused(state, use(9, 10), 'limitReached')
    playerOf(state, 'p1').selectedSlot = 0
    run(state, use())
    playerOf(state, 'p1').selectedSlot = 1
    expect(eventTypes(run(state, use(9, 10)))).toEqual(['placed'])
    expect(Object.keys(state.pens)).toHaveLength(MAX_PENS)
  })
})

describe('lifting (rules 1.6 and 2.5, SK-AC-5)', () => {
  it('a pen with 2 animals needs three lifts, on any tile: the last animal, the first, then the pen; no plot stays', () => {
    const state = farm('hoe')
    const pen = putPen(state, 'fennock', 7, [animal(90), animal(20)])
    const player = playerOf(state, 'p1')
    const { energy } = player
    expect(run(state, use(11, 11))).toEqual([{ type: 'lifted', t: 0, playerId: 'p1', tx: 11, ty: 11, item: 'fennockCrate' }])
    expect(pen).toEqual({ species: 'fennock', trough: 7, animals: [animal(90)] })
    run(state, use())
    expect(pen).toEqual({ species: null, trough: 7, animals: [] })
    expect(eventsOfType(run(state, use(11, 9)), 'lifted').map((e) => e.item)).toEqual(['pen'])
    expect([state.pens, state.plots]).toEqual([{}, {}])
    expect(player.inventory.slice(0, 4)).toEqual([{ item: 'hoe', count: 1 }, { item: 'fennockCrate', count: 2 }, { item: 'pen', count: 1 }, null])
    expect(player.energy).toBe(energy - 3 * ENERGY_PLACE)
  })

  it('refuses occupied, noEnergy, inventoryFull in that order; only the last animal counts', () => {
    const state = farm('hoe')
    const pen = putPen(state, 'quibbin', 0, [animal(50, { product: 'rare' }), animal(50, { product: 'common' })])
    const player = playerOf(state, 'p1')
    const { energy } = player
    player.energy = 0
    fillInventory(state, 'p1', { item: 'stone', count: 99 })
    refused(state, use(), 'occupied')
    pen.animals[1] = animal()
    refused(state, use(), 'noEnergy')
    player.energy = energy
    refused(state, use(), 'inventoryFull')
    putPen(state)
    refused(state, use(), 'inventoryFull')
  })

  it('a tended last animal stays until the next morning, and then until its product is collected', () => {
    const state = farm('hoe')
    const pen = putPen(state, 'quibbin', 1, [animal()])
    run(state, tend())
    refused(state, use(), 'occupied')
    pen.animals.push(animal())
    expect(eventTypes(run(state, use()))).toEqual(['lifted']) // an untended one still goes
    refused(state, use(), 'occupied')
    endOfDay(state)
    Object.assign(playerOf(state, 'p1'), { x: 10500, y: 10500, facing: 'right', asleep: false })
    expect(pen.animals).toMatchObject([{ tended: false, product: expect.any(String) as string }])
    refused(state, use(), 'occupied')
    run(state, harvest())
    expect(eventsOfType(run(state, use()), 'lifted').map((e) => e.item)).toEqual(['quibbinCrate'])
  })

  it('crating and moving in again gives no second tend on the same day', () => {
    const state = farm('hoe')
    const pen = putPen(state, 'quibbin', 0, [animal()])
    const player = playerOf(state, 'p1')
    const events: GameEvent[] = []
    for (let i = 0; i < 10; i++) {
      events.push(...run(state, tend()))
      player.selectedSlot = 0
      events.push(...run(state, use()))
      const crate = player.inventory.findIndex((slot) => slot?.item === 'quibbinCrate')
      if (crate < 0) continue
      player.selectedSlot = crate
      events.push(...run(state, use()))
    }
    expect(eventsOfType(events, 'tended')).toHaveLength(1)
    expect(player.today.tended).toBe(1)
    expect(pen.animals).toEqual([animal(50, { tended: true })])
  })
})

describe('moving in (rule 3.3, SK-AC-6)', () => {
  it('the first animal decides the species, each starts at HAPPY_START; penFull at 3; an emptied pen takes any species', () => {
    const state = farm({ item: 'quibbinCrate', count: 4 })
    const pen = putPen(state)
    const player = playerOf(state, 'p1')
    const { energy } = player
    expect(run(state, use())).toEqual([{ type: 'placed', t: 0, playerId: 'p1', tx: TX, ty: TY, item: 'quibbinCrate' }])
    expect(pen).toEqual({ species: 'quibbin', trough: 0, animals: [animal(HAPPY_START)] })
    run(state, use())
    run(state, use(11, 11))
    expect(pen.animals).toEqual([animal(HAPPY_START), animal(HAPPY_START), animal(HAPPY_START)])
    expect([player.inventory[0], player.energy]).toEqual([{ item: 'quibbinCrate', count: 1 }, energy - 3 * ENERGY_PLACE])
    refused(state, use(), 'penFull')

    hold(state, 'lumbrelCrate')
    refused(state, use(), 'wrongItem') // before penFull
    hold(state, 'hoe')
    for (let i = 0; i < 3; i++) run(state, use())
    hold(state, 'lumbrelCrate')
    run(state, use())
    expect(pen).toMatchObject({ species: 'lumbrel', animals: [animal(HAPPY_START)] })
  })

  it('one night of full care, and no less, brings a moved-in animal to a product', () => {
    expect(HAPPY_START + HAPPY_TENDED).toBe(HAPPY_PRODUCES)
    const products = [[true, true], [true, false], [false, true]].map(([fed, tended]) => {
      const state = farm('quibbinCrate')
      const pen = putPen(state, null, fed ? 1 : 0)
      run(state, use())
      if (tended) run(state, tend())
      endPensDay(state)
      return pen.animals[0]?.product !== null
    })
    expect(products).toEqual([true, false, false])
  })

  it('crating a happy animal and moving it in again leaves it below a product', () => {
    const state = farm('hoe')
    const pen = putPen(state, 'quibbin', 1, [animal(100)])
    run(state, use())
    hold(state, 'quibbinCrate')
    run(state, use())
    endPensDay(state)
    expect(pen.animals).toEqual([animal(20)])
  })

  it('refuses cannotPlace off a pen, and noEnergy last', () => {
    const state = farm('fennockCrate')
    playerOf(state, 'p1').energy = 0
    refused(state, use(), 'cannotPlace')
    putPen(state)
    refused(state, use(), 'noEnergy')
  })
})

describe('feeding (rule 4.1, SK-AC-7)', () => {
  it('uses only the items that fit whole, and says so', () => {
    const state = farm({ item: 'brindlehusk', count: 5 })
    const pen = putPen(state, 'lumbrel', 9, [animal()])
    const player = playerOf(state, 'p1')
    const { energy } = player
    expect(run(state, use())).toEqual([{ type: 'fed', t: 0, playerId: 'p1', tx: TX, ty: TY, item: 'brindlehusk', count: 1, servings: 5 }])
    expect([pen.trough, player.inventory[0], player.energy]).toEqual([14, { item: 'brindlehusk', count: 4 }, energy - 1])

    pen.trough = 11
    refused(state, use(), 'troughFull')
    hold(state, { item: 'feedMix', count: 9 })
    expect(eventsOfType(run(state, use()), 'fed')).toMatchObject([{ item: 'feedMix', count: 4, servings: 4 }])
    expect([pen.trough, player.inventory[0], player.energy]).toEqual([TROUGH_MAX, { item: 'feedMix', count: 5 }, energy - 2])
    refused(state, use(), 'troughFull')
  })

  it('a small stack goes in whole and empties the slot', () => {
    const state = farm({ item: 'dewbulb', count: 2 })
    const pen = putPen(state, 'fennock', 0, [animal()])
    run(state, use())
    expect([pen.trough, playerOf(state, 'p1').inventory[0]]).toEqual([10, null])
  })

  it('each species takes exactly its two crops, common only', () => {
    const crops = ['dewbulb', 'sunpod', 'snowknot', 'brindlehusk', 'gildplum', 'quibbinEgg', 'veilpear'] as const
    for (const species of SPECIES_IDS) {
      const pen: Pen = { species, trough: 0, animals: [animal()] }
      expect(crops.filter((item) => feedCount(pen, { item, count: 1 }) > 0)).toEqual(crops.filter((c) => (SPECIES[species].eats as readonly string[]).includes(c)))
      for (const item of SPECIES[species].eats) expect(feedCount(pen, { item, count: 1, rarity: 'rare' })).toBe(0)
    }
  })

  it('refuses wrongItem for a rare crop, one it does not like, a product and an empty pen; then troughFull, then noEnergy', () => {
    const state = farm({ item: 'dewbulb', count: 3, rarity: 'rare' })
    const pen = putPen(state, 'fennock', TROUGH_MAX, [animal()])
    playerOf(state, 'p1').energy = 0
    for (const hand of [{ item: 'dewbulb', count: 3, rarity: 'rare' }, 'sunpod', 'fennockFloss'] as const) {
      hold(state, hand)
      refused(state, use(), 'wrongItem')
    }
    hold(state, 'feedMix')
    refused(state, use(), 'troughFull')
    pen.trough = 0
    refused(state, use(), 'noEnergy')
    putPen(state)
    refused(state, use(), 'wrongItem')
  })

  it('feed on soil is still notUsable', () => {
    for (const item of ['dewbulb', 'feedMix'] as const) refused(farm(item), use(), 'notUsable')
  })
})

describe('tending (rule 4.2, SK-AC-8)', () => {
  it('takes the animals in order for 1 energy each, then nothingToTend; the next morning all can be tended again', () => {
    const state = farm()
    const pen = putPen(state, 'quibbin', 3, [animal(40), animal(60), animal(80)])
    const player = playerOf(state, 'p1')
    const { energy } = player
    for (const [i, happiness] of [40, 60, 80].entries()) {
      expect(run(state, tend())[0]).toEqual({ type: 'tended', t: i * TICK_MS, playerId: 'p1', tx: TX, ty: TY, species: 'quibbin', happiness })
      expect(pen.animals.map((a) => a.tended)).toEqual([true, i > 0, i > 1])
      expect(countTend).toHaveBeenCalledTimes(i + 1)
    }
    expect(player.energy).toBe(energy - 3)
    refused(state, tend(), 'nothingToTend')
    expect(countTend).toHaveBeenCalledTimes(3)
    expect(eventsOfType(endOfDay(state), 'dayEnded')[0]?.unfed).toBe(0)
    expect(pen.animals.map((a) => [a.happiness, a.tended])).toEqual([[48, false], [68, false], [88, false]])
  })

  it('refuses each reason in order', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    player.energy = 0
    refused(state, tend(TX, TY, 'nobody'), 'unknownPlayer')
    addPlayer(state, 'p2', { tile: { x: 10, y: 11 } })
    player.asleep = true
    refused(state, tend(), 'asleep')
    player.asleep = false
    refused(state, tend(12, 10), 'outOfReach')
    refused(state, tend(), 'nothingToTend')
    putPen(state)
    refused(state, tend(), 'nothingToTend')
    putPen(state, 'lumbrel', 0, [animal()])
    refused(state, tend(), 'noEnergy')
  })

  it('two players who tend the last animal together: the second is refused', () => {
    const state = farm()
    addPlayer(state, 'p2', { tile: { x: 10, y: 11 } })
    putPen(state, 'quibbin', 0, [animal()])
    const events = run(state, tend(), tend(TX, TY, 'p2'))
    expect(eventTypes(events)).toEqual(['tended', 'rejected'])
    expect(eventsOfType(events, 'rejected')).toMatchObject([{ playerId: 'p2', reason: 'nothingToTend' }])
  })
})

describe('collecting (rule 4.3, SK-AC-14)', () => {
  it('three products cost 1 energy and give an event each with RARITY_YIELD items; state.rng stays', () => {
    const state = farm()
    const pen = putPen(state, 'quibbin', 0, [animal(50, { product: 'mythic' }), animal(50, { product: 'common' }), animal(50, { product: 'epic' })])
    const player = playerOf(state, 'p1')
    const { energy } = player
    const { rng } = state
    const base = { type: 'collected', t: 0, playerId: 'p1', tx: TX, ty: 11, item: 'quibbinEgg' }
    expect(run(state, harvest(TX, 11)).slice(0, 3)).toStrictEqual([
      { ...base, count: 3, rarity: 'mythic' },
      { ...base, count: 1 },
      { ...base, count: 2, rarity: 'epic' },
    ])
    expect(pen.animals).toEqual([animal(), animal(), animal()])
    expect(player.inventory.slice(0, 3)).toEqual([{ item: 'quibbinEgg', count: 3, rarity: 'mythic' }, { item: 'quibbinEgg', count: 1 }, { item: 'quibbinEgg', count: 2, rarity: 'epic' }])
    expect(player.energy).toBe(energy - ENERGY_HARVEST)
    expect(state.rng).toBe(rng)
    expect(countCollected).toHaveBeenCalledTimes(1)
    expect(countCollected).toHaveBeenCalledWith(state, player, 6, 'pen', expect.any(Array))
  })

  it('what does not fit stays, also when it comes first', () => {
    const state = farm({ item: 'lumbrelCream', count: 98 })
    const pen = putPen(state, 'lumbrel', 0, [animal(50, { product: 'rare' }), animal(50, { product: 'common' }), animal(50, { product: 'common' })])
    fillInventory(state, 'p1', { item: 'stone', count: 99 })
    expect(eventsOfType(run(state, harvest()), 'collected').map((e) => e.count)).toEqual([1])
    expect(pen.animals.map((a) => a.product)).toEqual(['rare', null, 'common'])
    refused(state, harvest(), 'inventoryFull')
  })

  it('refuses nothingToHarvest, noEnergy, inventoryFull in order', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    const { energy } = player
    player.energy = 0
    fillInventory(state, 'p1', { item: 'stone', count: 99 })
    putPen(state)
    refused(state, harvest(), 'nothingToHarvest')
    const pen = putPen(state, 'fennock', 0, [animal()])
    refused(state, harvest(), 'nothingToHarvest')
    pen.animals.push(animal(50, { product: 'rare' }))
    refused(state, harvest(), 'noEnergy')
    player.energy = energy
    refused(state, harvest(), 'inventoryFull')
  })
})

describe('the night (rules 4.4 to 4.8)', () => {
  /** A pen with key `tile`, on the given day of the first spring, after one night. */
  function night(pen: Pen, options: Parameters<typeof makeState>[0] = {}, tile = PEN_KEY) {
    const state = makeState(options)
    state.pens[tile] = pen
    const unfed = endPensDay(state)
    return { pen, unfed }
  }

  it('SK-AC-9 +8 fed and tended, -2 fed only, -20 hungry either way, within 0 to 100', () => {
    const after = (happiness: number, fed: boolean, tended: boolean) =>
      night({ species: 'quibbin', trough: fed ? 1 : 0, animals: [animal(happiness, { tended })] }).pen.animals[0]?.happiness
    expect([after(50, true, true), after(50, true, false), after(50, false, true), after(50, false, false)]).toEqual([58, 48, 30, 30])
    expect([after(96, true, true), after(1, true, false), after(15, false, false)]).toEqual([HAPPY_MAX, 0, 0])
  })

  it('SK-AC-9 from HAPPY_START with daily care: 30 after 1 night, 70 after 6, 100 after 10', () => {
    const state = makeState()
    const pen = putPen(state, 'lumbrel', 0, [animal(HAPPY_START)])
    const seen = Array.from({ length: 11 }, () => {
      pen.trough = 3
      for (const a of pen.animals) a.tended = true
      endPensDay(state)
      return pen.animals[0]?.happiness
    })
    expect(seen).toEqual([30, 38, 46, 54, 62, 70, 78, 86, 94, 100, 100])
  })

  it('SK-AC-10 5 servings for 3 fennocks: two eat, 1 is left, unfed is 1, also in dayEnded', () => {
    const three = (): Pen => ({ species: 'fennock', trough: 5, animals: [animal(), animal(), animal()] })
    const { pen, unfed } = night(three())
    expect([pen.trough, unfed, pen.animals.map((a) => a.happiness)]).toEqual([1, 1, [48, 48, 30]])
    expect(pen.animals.map((a) => a.product !== null)).toEqual([true, true, false])
    const state = farm()
    state.pens[PEN_KEY] = three()
    expect(eventsOfType(endOfDay(state), 'dayEnded')[0]?.unfed).toBe(1)
  })

  it('unfed adds up over all pens; an empty pen eats nothing', () => {
    const state = makeState()
    const empty = putPen(state, null, 5)
    putPen(state, 'quibbin', 0, [animal(), animal()], at(30, 30))
    putPen(state, 'lumbrel', 2, [animal()], at(40, 30))
    expect([endPensDay(state), empty]).toEqual([3, { species: null, trough: 5, animals: [] }])
  })

  it('SK-AC-11 100 hungry nights leave it at 0 without a product; the fourth good night gives one', () => {
    const state = makeState()
    const pen = putPen(state, 'quibbin', 0, [animal()])
    for (let i = 0; i < 100; i++) endPensDay(state)
    expect(pen.animals).toEqual([animal(0)])
    const products = [1, 2, 3, 4].map(() => {
      pen.trough = 1
      for (const a of pen.animals) a.tended = true
      endPensDay(state)
      return pen.animals[0]?.product !== null
    })
    expect(products).toEqual([false, false, false, true])
  })

  it('SK-AC-12 at 29 nothing, at 30 one product; a waiting one is kept, and its animal still eats', () => {
    const { pen } = night({ species: 'quibbin', trough: 3, animals: [animal(21, { tended: true }), animal(22, { tended: true }), animal(90, { product: 'legendary' })] })
    expect(pen.animals[0]).toEqual(animal(29))
    expect(pen.animals[1]?.happiness).toBe(30)
    expect(pen.animals[1]?.product).not.toBeNull()
    expect(pen.animals[2]).toEqual(animal(88, { product: 'legendary' }))
    expect(pen.trough).toBe(0)
  })

  /** The products of three animals that end the night at `happiness`, on pen tile (8,8) at day index 2. */
  function vector(happiness: number, seed = 1, settings: Partial<WorldSettings> = {}) {
    const start = happiness - 8
    const animals = [0, 1, 2].map(() => animal(start, { tended: true }))
    return night({ species: 'quibbin', trough: 3, animals }, { seed, day: 3, settings }, at(8, 8)).pen.animals.map((a) => a.product)
  }

  it('SK-AC-13 the vector of rule 4.7, and common only with rarity off', () => {
    expect([30, 69, 70, 99, 100].map((h) => vector(h))).toEqual([
      ['rare', 'common', 'common'],
      ['rare', 'common', 'common'],
      ['rare', 'rare', 'rare'],
      ['rare', 'rare', 'rare'],
      ['epic', 'rare', 'rare'], // rule 4.7 says rare, but by almanac.md rule 15.2 a draw of 171 is below 3 * (45 + 12 + 3) = 180
    ])
    for (let seed = 1; seed <= 200; seed++) expect(vector(100, seed, { rarity: 'off' })).toEqual(['common', 'common', 'common'])
  })

  it('SK-AC-13 the luck is the setting times the happiness factor, at most MAX_LUCK', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rolls = (luck: number) => [0, 1, 2].map((i) => rollRarity(seed, 2, tileIndex(8, 8) + i, luck))
      expect(vector(100, seed)).toEqual(rolls(3))
      expect(vector(50, seed, { rarity: 'lucky' })).toEqual(rolls(2))
      expect(vector(100, seed, { rarity: 'lucky' })).toEqual(rolls(MAX_LUCK))
    }
  })

  it('uses the day index of the ending day, and never draws state.rng', () => {
    const state = farm()
    state.day = 3
    const pen = putPen(state, 'quibbin', 3, [animal(71), animal(71), animal(71)], at(8, 8))
    const { rng } = state
    endOfDay(state)
    expect(state.day).toBe(4)
    expect(pen.animals.map((a) => a.product)).toEqual([0, 1, 2].map((i) => rollRarity(1, 2, tileIndex(8, 8) + i, 1)))
    expect(state.rng).toBe(rng)
  })

  it('the order in which pens were placed does not matter', () => {
    const build = (keys: string[]): FarmState => {
      const state = makeState({ seed: 9 })
      for (const key of keys) putPen(state, 'fennock', 5, [animal(80), animal(80), animal(80)], key)
      endPensDay(state)
      return state
    }
    expect(hashState(build([at(8, 8), at(30, 30)]))).toBe(hashState(build([at(30, 30), at(8, 8)])))
  })
})

describe('the counter (rule 1.1, SK-AC-26, pens part)', () => {
  function shop(gold: number, bag: Record<number, ItemStack>, overgrowth: WorldSettings['overgrowth'] = 'light'): FarmState {
    const state = makeState({ gold, clockMs: clockMsAt(9, 0), settings: { overgrowth } })
    addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, inventory: slotsWith(bag) })
    return state
  }
  const buy = (item: ShopItemId, count = 1): Intent => ({ type: 'buy', t: 0, playerId: 'p1', item, count })
  const wood: ItemStack = { item: 'wood', count: PEN_WOOD }
  const stone: ItemStack = { item: 'stone', count: PEN_STONE }

  it('a pen takes gold and materials together, or nothing; gold alone with overgrowth off', () => {
    refused(shop(PEN_PRICE - 1, {}), buy('pen'), 'notEnoughGold')
    refused(shop(PEN_PRICE, { 0: wood, 1: { ...stone, count: PEN_STONE - 1 } }), buy('pen'), 'notEnoughItems')
    for (const state of [shop(PEN_PRICE, { 0: wood, 1: stone }), shop(PEN_PRICE, {}, 'off')]) {
      expect(eventTypes(run(state, buy('pen')))).toEqual(['bought'])
      expect([state.gold, playerOf(state, 'p1').inventory.filter((s) => s !== null)]).toEqual([0, [{ item: 'pen', count: 1 }]])
    }
  })

  it('crates and feed cost gold only', () => {
    for (const species of SPECIES_IDS) {
      const state = shop(SPECIES[species].price, {})
      run(state, buy(`${species}Crate`))
      expect([state.gold, playerOf(state, 'p1').inventory[0]]).toEqual([0, { item: `${species}Crate`, count: 1 }])
    }
    const state = shop(FEED_PRICE * 9, {})
    run(state, buy('feedMix', 9))
    expect([state.gold, playerOf(state, 'p1').inventory[0]]).toEqual([0, { item: 'feedMix', count: 9 }])
  })
})

it.each<[SpeciesId, number]>([['quibbin', 714], ['fennock', 1428], ['lumbrel', 2666]])('SK-AC-27 a %s with daily care nets about %i gold in 28 days', (species, net) => {
  const SEEDS = 1000
  const { servings, product } = SPECIES[species]
  let gold = 0
  for (let seed = 1; seed <= SEEDS; seed++) {
    const state = makeState({ seed })
    const pen = putPen(state, species, 0, [animal(HAPPY_START)])
    for (let day = 0; day < 28; day++) {
      Object.assign(state, { season: (['spring', 'summer', 'autumn', 'winter'] as const)[Math.floor(day / 7)], day: (day % 7) + 1 })
      pen.trough = servings
      for (const a of pen.animals) a.tended = true
      endPensDay(state)
      for (const a of pen.animals) {
        if (a.product !== null) gold += RARITY_YIELD[a.product] * (sellPrice(product, a.product) ?? 0)
        a.product = null
      }
      gold -= servings * FEED_PRICE
    }
  }
  expect(Math.abs(gold / SEEDS / net - 1)).toBeLessThan(0.05)
})

describe('replay (SK-AC-25, pens part)', () => {
  const settings: WorldSettings = { ...DEFAULT_SETTINGS, ...NO_WILD }
  /** p1 spawns on (4,5) and looks down at (4,6): a pen, two animals, feed, care, two nights, a harvest and every lift. */
  function log(): Intent[] {
    const record = starterRecord('p1', 'Ana', settings.energy)
    record.inventory = slotsWith({ 0: { item: 'hoe', count: 1 }, 1: { item: 'pen', count: 1 }, 2: { item: 'quibbinCrate', count: 2 }, 3: { item: 'feedMix', count: 4 } })
    const steps: Omit<Intent, 't' | 'playerId'>[] = []
    const hand = (slot: number, times = 1) => steps.push({ type: 'selectSlot', slot } as Intent, ...Array.from({ length: times }, () => use(4, 6)))
    hand(1)
    hand(2, 2)
    hand(3)
    steps.push(tend(4, 6), tend(4, 6), sleep, harvest(4, 6), tend(4, 6), tend(4, 6), sleep, harvest(4, 6))
    hand(0, 3)
    return [joinIntent(0, 'p1', 'Ana', record), ...steps.map((step, i) => ({ ...step, t: 10 + i * 20, playerId: 'p1' }) as Intent)]
  }
  const UNTIL = 1000

  it('gives equal states and events in one call, in chunks and through JSON', () => {
    const whole = replay(5, log(), UNTIL, settings)
    const types = eventTypes(whole.events)
    expect(types).not.toContain('rejected')
    const count = (type: string): number => types.filter((t) => t === type).length
    expect(['placed', 'fed', 'tended', 'collected', 'lifted'].map(count)).toEqual([3, 1, 4, 4, 3])
    expect(whole.state.pens).toEqual({})

    let state = createFarm(5, settings)
    const events: GameEvent[] = []
    for (let end = 50; end <= UNTIL; end += 50) {
      const start = end - 50
      events.push(...advance(state, log().filter((i) => i.t >= start && i.t < end), end))
      state = cloneState(state)
    }
    expect(events).toEqual(whole.events)
    expect(hashState(state)).toBe(hashState(whole.state))
  })

  it('hashState changes with the happiness of one animal', () => {
    const state = farm()
    const pen = putPen(state, 'quibbin', 0, [animal(), animal()])
    const before = hashState(state)
    pen.animals[1] = animal(51)
    expect(hashState(state)).not.toBe(before)
  })

  it('with the switch off the same log places, feeds and tends nothing', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', async (original) => ({ ...(await original<object>()), PENS_ON: false }))
    const off = await import('./replay.ts')
    const { state, events } = off.replay(5, log(), UNTIL, settings)
    const types = eventTypes(events)
    for (const type of ['placed', 'fed', 'tended', 'collected', 'lifted'] as const) expect(types).not.toContain(type)
    expect(state.pens).toEqual({})
    expect(eventsOfType(events, 'dayEnded').map((e) => e.unfed)).toEqual([0, 0])
    expect(state.players.p1?.inventory.map((slot) => slot && rarityOf(slot) && slot.item).slice(1, 4)).toEqual(['pen', 'quibbinCrate', 'feedMix'])
  })
})
