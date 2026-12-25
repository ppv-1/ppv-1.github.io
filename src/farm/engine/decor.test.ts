// stock.md rules 1 and 8 with the switches on: SK-AC-20, SK-AC-40 and the fence parts of SK-AC-2. SK-AC-3 is in movement-blocking.test.ts,
// regrowth in objects.test.ts, the random sequences of SK-AC-40 in chest.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkPlaceChest, cutsOff } from './chest.ts'
import { DECOR_IDS } from './common.ts'
import { ENERGY_PLACE, MAX_STACK, TICK_MS } from './constants.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { penCover } from './fixtures.ts'
import { hashState } from './hash.ts'
import { applyTime } from './intents.ts'
import { starterRecord } from './inventory.ts'
import { plotAt, tileAt, tileIndex } from './map.ts'
import { checkPlace } from './place-fixture.ts'
import { replay } from './replay.ts'
import { penTiles } from './stock.ts'
import { addPlayer, centreOf, cloneState, emptySlots, eventsOfType, fillInventory, joinIntent, makeState, playerOf, setCrop, setPlot, slotsWith } from './test-helpers.ts'
import type { Axis, DecorId, FarmState, GameEvent, Intent, ItemId, RejectReason } from './types.ts'

vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  STORAGE_ON: true,
  PENS_ON: true,
  ORCHARD_ON: true,
  COMPOST_ON: true,
  DECOR_ON: true,
}))

const [HOME_X, HOME_Y] = [10, 10] // soil, surrounded by soil
const [TX, TY] = [10, 11]
/** One step at the default speed ends within this; a held key would go on. */
const STEP_MS = 500
const COUNT = 40
const SLOT: Readonly<Record<'hoe' | DecorId, number>> = { hoe: 0, railFence: 1, fieldGate: 2, paver: 3 }
const at = (x: number, y: number): number => tileIndex(x, y)
const key = (x: number, y: number): string => String(at(x, y))

/** p1 at (10,10) facing down, with the hoe and all decor. Overgrowth is off, so only a mark puts an object on a tile. */
function farm(item: 'hoe' | DecorId = 'hoe'): FarmState {
  const state = makeState({ settings: { overgrowth: 'off', weather: 'off' } })
  const inventory = slotsWith({ [SLOT.hoe]: { item: 'hoe', count: 1 }, ...Object.fromEntries(DECOR_IDS.map((id) => [SLOT[id], { item: id, count: COUNT }])) })
  addPlayer(state, 'p1', { tile: { x: HOME_X, y: HOME_Y }, inventory, selectedSlot: SLOT[item] })
  return state
}
const use = (t: number, tx = TX, ty = TY, playerId = 'p1'): Intent => ({ type: 'useItem', t, playerId, tx, ty })
const move = (t: number, dx: Axis, dy: Axis, playerId = 'p1'): Intent => ({ type: 'move', t, playerId, dx, dy, run: false })
const run = (state: FarmState, ...intents: Intent[]): GameEvent[] => advance(state, intents, state.time + TICK_MS)

function refused(state: FarmState, intent: Intent, reason: RejectReason): void {
  const before = JSON.stringify({ ...state, time: 0, clockMs: 0 })
  expect(validateIntent(state, intent)).toBe(reason)
  expect(eventsOfType(run(state, intent), 'rejected').map((e) => e.reason)).toEqual([reason])
  expect(JSON.stringify({ ...state, time: 0, clockMs: 0 })).toBe(before)
}

/** p1 stands on (px,py) and uses `item` on (tx,ty). */
function useFrom(state: FarmState, item: 'hoe' | DecorId, [px, py]: readonly [number, number], [tx, ty]: readonly [number, number]): Intent {
  Object.assign(playerOf(state, 'p1'), centreOf({ x: px, y: py }), { selectedSlot: SLOT[item] })
  return use(state.time, tx, ty)
}

describe.each(DECOR_IDS)('%s (rules 1.2 to 1.6, 8.4)', (item) => {
  it('is placed on bare soil or an empty plot, and lifted again to bare, untilled soil', () => {
    const state = farm(item)
    const player = playerOf(state, 'p1')
    const { energy } = player
    setPlot(state, TX, TY, { watered: true, crop: null, compost: 'rich' })
    expect(run(state, use(0))).toEqual([{ type: 'placed', t: 0, playerId: 'p1', tx: TX, ty: TY, item }])
    expect([state.decor, state.plots]).toEqual([{ [key(TX, TY)]: item }, {}])
    expect(player.inventory[SLOT[item]]).toEqual({ item, count: COUNT - 1 })
    expect(player.energy).toBe(energy - ENERGY_PLACE)

    player.selectedSlot = SLOT.hoe
    const t = state.time
    expect(run(state, use(t))).toEqual([{ type: 'lifted', t, playerId: 'p1', tx: TX, ty: TY, item }])
    expect([state.decor, plotAt(state, TX, TY)]).toEqual([{}, null])
    expect(player.inventory[SLOT[item]]).toEqual({ item, count: COUNT })
    expect(player.energy).toBe(energy - 2 * ENERGY_PLACE)
  })

  it('is refused for each reason of rule 11.1, in order', () => {
    const state = farm(item)
    const player = playerOf(state, 'p1')
    const [x, y] = [1, 2] // whatever blocks here cuts off (1,1)
    Object.assign(player, centreOf({ x: 1, y: 3 }), { energy: ENERGY_PLACE - 1 })
    state.objects[key(x, y)] = { kind: 'rock', hp: 2 }
    state.channels = [at(x, y)]
    refused(state, use(state.time, x, y), 'cannotPlace') // a channel hides the object
    state.channels = []
    refused(state, use(state.time, x, y), 'overgrown')
    state.objects = {}
    setCrop(state, x, y, { kind: 'dewbulb', withered: true })
    state.channels = [at(x, y)]
    refused(state, use(state.time, x, y), 'cannotPlace')
    state.channels = []
    refused(state, use(state.time, x, y), 'occupied')
    setPlot(state, x, y)
    refused(state, use(state.time, x, y), item === 'railFence' ? 'cutsOff' : 'noEnergy')
    Object.assign(player, centreOf({ x: 1, y: 2 }))
    refused(state, use(state.time, 1, 1), 'noEnergy')
    player.energy = ENERGY_PLACE
    run(state, use(state.time, 1, 1))
    expect([state.decor, player.energy]).toEqual([{ [key(1, 1)]: item }, 0])
  })

  it('cannotPlace on a path, a chest and every other fixture', () => {
    const covers: ((state: FarmState) => void)[] = [
      (s) => (s.chests[key(TX, TY)] = emptySlots()),
      (s) => (s.pens[key(TX - 1, TY)] = { species: null, trough: 0, animals: [] }),
      (s) => (s.trees[key(TX, TY)] = { kind: 'veilpear', days: 0 }),
      ...DECOR_IDS.map((id) => (s: FarmState) => void (s.decor[key(TX, TY)] = id)),
    ]
    for (const cover of covers) {
      const state = farm(item)
      cover(state)
      refused(state, use(0), 'cannotPlace')
    }
    const state = farm(item)
    refused(state, useFrom(state, item, [10, 6], [10, 5]), 'cannotPlace')
  })

  it('under a player, awake or asleep, only a rail fence is refused (rule 1.4)', () => {
    for (const asleep of [false, true]) {
      const state = farm(item)
      addPlayer(state, 'p2', { tile: { x: TX, y: TY }, asleep })
      if (item === 'railFence') refused(state, use(0), 'cannotPlace')
      else expect(eventsOfType(run(state, use(0)), 'placed')).toHaveLength(1)
    }
    const own = farm(item)
    expect(validateIntent(own, use(0, HOME_X, HOME_Y))).toBe(item === 'railFence' ? 'cannotPlace' : null)
  })

  it('lifting is refused with noEnergy, then inventoryFull', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    state.decor[key(TX, TY)] = item
    player.inventory[SLOT[item]] = null
    fillInventory(state, 'p1', { item: 'stone', count: MAX_STACK })
    player.energy = ENERGY_PLACE - 1
    refused(state, use(state.time), 'noEnergy')
    player.energy = ENERGY_PLACE
    refused(state, use(state.time), 'inventoryFull')
  })
})

it('SK-AC-2 a pen is refused with cannotPlace over any decor, on each of its 9 tiles', () => {
  const tiles = penTiles('down', TX, TY)
  for (const item of DECOR_IDS) {
    for (const { x, y } of tiles) {
      const state = farm()
      state.decor[key(x, y)] = item
      expect(checkPlace(state, playerOf(state, 'p1'), 'pen', tiles)).toBe('cannotPlace')
    }
  }
})

describe('a fenced field (rules 1.9 and 1.12b, SK-AC-40)', () => {
  /** The ring round the 3x3 field (9..11, 14..16), and the tile in the middle of its top side. */
  const RING = Array.from({ length: 25 }, (_, i) => [8 + (i % 5), 13 + Math.floor(i / 5)] as const).filter(([x, y]) => x === 8 || x === 12 || y === 13 || y === 17)
  const GAP = [10, 13] as const
  const OUTSIDE = [10, 12] as const
  const INSIDE = [10, 14] as const

  /** Every tile of the ring but the gap gets a rail fence, each through an intent from outside. */
  function fenced(): FarmState {
    const state = farm()
    for (const [x, y] of RING) {
      if (x === GAP[0] && y === GAP[1]) continue
      const from = [x === 8 ? 7 : x === 12 ? 13 : x, y === 13 ? 12 : y === 17 ? 18 : y] as const
      expect(eventsOfType(run(state, useFrom(state, 'railFence', from, [x, y])), 'placed')).toHaveLength(1)
    }
    return state
  }

  it('SK-AC-40 the last fence is refused from both sides, also over an object inside; a gate there is accepted', () => {
    const state = fenced()
    expect(Object.keys(state.decor)).toHaveLength(RING.length - 1)
    for (const [x, y] of [[9, 14], [10, 14], [11, 14], [9, 15], [10, 15], [11, 15], [9, 16], [10, 16], [11, 16]] as const) state.objects[key(x, y)] = { kind: 'boulder', hp: 6 }
    refused(state, useFrom(state, 'railFence', OUTSIDE, GAP), 'cutsOff')
    state.objects = {}
    refused(state, useFrom(state, 'railFence', INSIDE, GAP), 'cutsOff')
    run(state, useFrom(state, 'fieldGate', OUTSIDE, GAP))
    expect(state.decor[key(...GAP)]).toBe('fieldGate')
    expect(cutsOff(state, [at(...GAP)])).toBe(true) // still the only way in
  })

  it('SK-AC-40 the gate leaves the inside reachable, and the fences hold on the other side', () => {
    const state = fenced()
    run(state, useFrom(state, 'fieldGate', OUTSIDE, GAP))
    const player = playerOf(state, 'p1')
    advance(state, [move(state.time, 0, 1)], state.time + 10 * STEP_MS)
    expect(player).toMatchObject(centreOf({ x: 10, y: 16 }))
    advance(state, [move(state.time, 0, -1), move(state.time + TICK_MS, 0, -1)], state.time + 10 * STEP_MS)
    expect(player.y).toBeLessThan(centreOf({ x: 10, y: 13 }).y)
  })

  it('SK-AC-40 the only gate cannot be swapped for a fence, until there is a second one', () => {
    const state = fenced()
    run(state, useFrom(state, 'fieldGate', OUTSIDE, GAP))
    refused(state, useFrom(state, 'railFence', OUTSIDE, GAP), 'cannotPlace')
    run(state, useFrom(state, 'hoe', OUTSIDE, GAP))
    refused(state, useFrom(state, 'railFence', OUTSIDE, GAP), 'cutsOff')
    run(state, useFrom(state, 'hoe', [10, 18], [10, 17]))
    run(state, useFrom(state, 'fieldGate', [10, 18], [10, 17]))
    expect(eventsOfType(run(state, useFrom(state, 'railFence', OUTSIDE, GAP)), 'placed')).toHaveLength(1)
  })
})

describe('cutsOff on the real map (rule 1.12, SK-AC-40)', () => {
  it('a rail fence gives the vectors of rule 1.12c; a gate is accepted in the last gap', () => {
    const state = farm()
    const cover = (item: DecorId, x: number, y: number) => checkPlace(state, playerOf(state, 'p1'), item, [{ x, y }])
    expect([cover('railFence', 1, 1), cover('railFence', 1, 2), cover('railFence', 1, 3)]).toEqual([null, 'cutsOff', 'cutsOff'])
    for (const [x, y] of [[25, 19], [24, 20], [26, 20]] as const) state.decor[key(x, y)] = 'railFence'
    expect([cover('railFence', 25, 21), cover('fieldGate', 25, 21), cover('paver', 25, 21)]).toEqual(['cutsOff', null, null])
    expect(cover('railFence', 25, 20)).toBeNull() // covers the pocket itself
  })

  it('a pen, a tree, a fence and a chest are each refused in the last gap; gates and slabs in the ring close nothing', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    const last = [{ x: 25, y: 21 }]
    const pen = penTiles('down', 25, 21)
    const answers = () => [checkPlace(state, player, 'pen', pen), checkPlace(state, player, 'veilpearSapling', last), checkPlace(state, player, 'railFence', last), checkPlaceChest(state, player, 25, 21)]
    for (const [x, y] of [[25, 19], [24, 20]] as const) state.decor[key(x, y)] = 'railFence'
    for (const open of ['fieldGate', 'paver'] as const) {
      state.decor[key(26, 20)] = open
      expect(answers()).toEqual([null, null, null, null])
    }
    state.decor[key(26, 20)] = 'railFence'
    const before = JSON.stringify(state)
    expect(answers()).toEqual(['cutsOff', 'cutsOff', 'cutsOff', 'cutsOff'])
    expect(JSON.stringify(state)).toBe(before)
  })

  it('the gaps in the fence of the home field are path, so no fixture stands in them, and fences beside them are fine', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    for (const [x, y] of [[39, 5], [20, 27]] as const) {
      expect(tileAt(x, y)).toBe('path')
      for (const item of ['railFence', 'fieldGate', 'veilpearSapling'] as const) expect(checkPlace(state, player, item, [{ x, y }])).toBe('cannotPlace')
      expect(checkPlace(state, player, 'pen', penTiles('up', x, y))).toBe('cannotPlace')
    }
    for (const [x, y] of [[19, 26], [21, 26], [19, 28], [21, 28], [38, 4], [38, 6], [40, 4], [40, 6]] as const) {
      expect(checkPlace(state, player, 'railFence', [{ x, y }])).toBeNull()
      state.decor[key(x, y)] = 'railFence'
    }
    // The bare rule on both gaps: either may close, not both, also with a pen's 9 tiles.
    const [east, south] = [[at(39, 5)], penCover(at(19, 25))]
    expect([cutsOff(state, east), cutsOff(state, south), cutsOff(state, [...east, ...south])]).toEqual([false, false, true])
  })

  it('a pen that fills the gap between the house and the shop is refused, unless it covers all that lies behind', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    expect(checkPlace(state, player, 'pen', penTiles('up', 10, 4))).toBe('cutsOff') // rows 2 to 4: row 1 is behind it
    expect(checkPlace(state, player, 'pen', penTiles('up', 10, 3))).toBeNull() // rows 1 to 3
  })
})

describe('gates and slabs change nothing but their tile (rules 8.2, 8.3, SK-AC-20)', () => {
  it('SK-AC-20 the same log with and without them gives the same farm and events, over a night too', () => {
    const start = (): FarmState => {
      const state = farm()
      playerOf(state, 'p1').inventory = slotsWith({ 0: { item: 'hoe', count: 1 }, 1: { item: 'wateringCan', count: 1 }, 2: { item: 'dewbulbSeed', count: 5 } })
      addPlayer(state, 'p2', { tile: { x: 7, y: 11 }, facing: 'right' })
      return state
    }
    const select = (t: number, slot: number): Intent => ({ type: 'selectSlot', t, playerId: 'p1', slot })
    const T = 6000
    const log: Intent[] = [
      move(0, 0, 1), move(0, 1, 0, 'p2'), // both walk over a gate, then a slab
      move(1500, 0, 0), move(1500, 0, 0, 'p2'),
      select(3000, 0), use(3010, 11, 14), select(3020, 1), use(3030, 11, 14), select(3040, 2), use(3050, 11, 14),
    ]
    const end = (decor: FarmState['decor']) => {
      const state = start()
      state.decor = { ...decor }
      const positions: unknown[] = []
      const events: GameEvent[] = []
      for (let until = 100; until <= T + 1000; until += 100) {
        events.push(...advance(state, log.filter((i) => i.t >= state.time && i.t < until), until))
        if (until === T) for (const p of Object.values(state.players)) p.asleep = true // no bed is in reach
        positions.push(Object.values(state.players).map(({ x, y, energy }) => [x, y, energy]))
      }
      expect(state.decor).toEqual(decor)
      return { state: { ...state, decor: {} }, events, positions }
    }
    const bare = end({})
    expect(end({ [key(10, 11)]: 'fieldGate', [key(10, 12)]: 'paver', [key(8, 11)]: 'fieldGate', [key(9, 11)]: 'paver' })).toEqual(bare)
    expect(bare.events.map((e) => e.type)).toContain('dayEnded')
    // The log does walk that far: three tiles down after 1.5 s.
    const [first, second] = bare.positions[25] as number[][]
    expect(first?.[1]).toBeGreaterThanOrEqual(centreOf({ x: 10, y: 13 }).y)
    expect(second?.[0]).toBeGreaterThanOrEqual(centreOf({ x: 9, y: 11 }).x)
  })
})

/** ana at spawn 0, (4,5); her record brings the decor. */
function log(): Intent[] {
  const record = starterRecord('ana', 'Ana', 100)
  for (const [i, item] of (DECOR_IDS as readonly ItemId[]).entries()) record.inventory[3 + i] = { item, count: 5 }
  const select = (t: number, slot: number): Intent => ({ type: 'selectSlot', t, playerId: 'ana', slot })
  return [
    joinIntent(0, 'ana', 'Ana', record),
    select(10, 3), use(20, 4, 6, 'ana'), use(30, 3, 6, 'ana'), use(40, 5, 6, 'ana'),
    move(50, 0, 1, 'ana'), move(900, 0, 0, 'ana'), // against the fence
    select(1000, 4), use(1010, 4, 6, 'ana'), // cannotPlace
    select(1020, 0), use(1030, 4, 6, 'ana'),
    select(1040, 4), use(1050, 4, 6, 'ana'),
    move(1100, 0, 1, 'ana'), move(1110, 0, 0, 'ana'), // onto the gate
    select(1900, 5), use(1910, 4, 7, 'ana'),
    move(2500, 0, -1, 'ana'), move(2510, 0, -1, 'ana'), move(2520, 0, 0, 'ana'), // back to the door
    { type: 'sleep', t: 3500, playerId: 'ana' },
    select(4000, 0), use(4010, 5, 6, 'ana'),
  ]
}
const UNTIL = 5000

describe('replay with decor', () => {
  it('gives an equal state, events and hash, in one call, in chunks and through a clone', () => {
    const { settings } = makeState({ settings: { overgrowth: 'off' } })
    const whole = replay(1, log(), UNTIL, settings)
    expect(whole.events.filter((e) => e.type === 'placed' || e.type === 'lifted').map((e) => [e.type, e.item, e.tx, e.ty])).toEqual([
      ['placed', 'railFence', 4, 6], ['placed', 'railFence', 3, 6], ['placed', 'railFence', 5, 6], ['lifted', 'railFence', 4, 6],
      ['placed', 'fieldGate', 4, 6], ['placed', 'paver', 4, 7], ['lifted', 'railFence', 5, 6],
    ])
    expect(eventsOfType(whole.events, 'rejected').map((e) => e.reason)).toEqual(['cannotPlace'])
    expect(eventsOfType(whole.events, 'dayEnded')).toHaveLength(1)
    expect(whole.state.decor).toEqual({ [key(3, 6)]: 'railFence', [key(4, 6)]: 'fieldGate', [key(4, 7)]: 'paver' })
    for (const chunk of [TICK_MS, 170]) {
      let state = createFarm(1, settings)
      const events: GameEvent[] = []
      while (state.time < UNTIL) {
        const end = Math.min(state.time + chunk, UNTIL)
        const { time } = state
        events.push(...advance(state, log().filter((i) => applyTime(i.t) >= time && applyTime(i.t) < end), end))
        state = cloneState(state)
      }
      expect(state).toEqual(whole.state)
      expect(events).toEqual(whole.events)
      expect(hashState(state)).toBe(hashState(whole.state))
    }
    expect(hashState({ ...whole.state, decor: {} })).not.toBe(hashState(whole.state))
  })
})

describe('with DECOR_ON off', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('decor is not usable, and fences in the state stop nothing', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', async (original) => ({ ...(await original<object>()), PENS_ON: true, ORCHARD_ON: true, STORAGE_ON: true }))
    const off = await import('./farm.ts')
    for (const item of DECOR_IDS) expect(off.validateIntent(farm(item), use(0))).toBe('notUsable')
    const state = farm()
    state.decor[key(TX, TY)] = 'railFence'
    const bare = farm()
    const steps: Intent[] = [move(0, 0, 1), move(TICK_MS, 0, 0), use(STEP_MS, TX, TY + 1)]
    for (const s of [state, bare]) off.advance(s, steps, 2 * STEP_MS)
    expect({ ...state, decor: {} }).toEqual(bare)
    expect(playerOf(bare, 'p1').y).toBe(centreOf({ x: TX, y: TY }).y)
  })
})
