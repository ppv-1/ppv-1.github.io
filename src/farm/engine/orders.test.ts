import { afterEach, describe, expect, it, vi } from 'vitest'
import * as constants from './constants.ts'
import { MAX_GOLD, MAX_RIBBONS, TICK_MS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { tileIndex } from './map.ts'
import { checkDeliver, currentBoard, deliverStacks } from './orders.ts'
import { replay } from './replay.ts'
import { addPlayer, eventsOfType, eventTypes, joinIntent, makeState, playerOf, setCrop, setSlot } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { DeliverIntent, FarmState, GameEvent, Intent, ItemId, OrderIndex } from './types.ts'
import { weatherOn } from './weather.ts'

const AT_BOARD = { x: 15, y: 5 }
const BAG = 3

/** Spring of seed 1: 5 sunpod, 7 dewbulb, 10 dewbulb, 15 harvests, 250 gold; rewards 225, 525, 875, 150, 100. */
function atBoard(options: StateOptions = {}, item: ItemId = 'dewbulb', count = 20): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1', { tile: AT_BOARD })
  setSlot(state, 'p1', BAG, { item, count })
  return state
}

function deliver(order: OrderIndex, count: number, slot = BAG, playerId = 'p1'): DeliverIntent {
  return { type: 'deliver', t: 0, playerId, order, slot, count }
}

function run(state: FarmState, ...intents: Intent[]): GameEvent[] {
  return advance(state, intents.map((i) => ({ ...i, t: state.time })), state.time + TICK_MS)
}

function night(state: FarmState): GameEvent[] {
  const events: GameEvent[] = []
  endDay(state, true, events)
  return events
}

describe('deliver (almanac.md rules 3.5, 3.7 and 10.1)', () => {
  it('AL-AC-7 takes only what is left, pays once, and then refuses', () => {
    const state = atBoard()
    expect(run(state, deliver(1, 3))).toEqual([{ type: 'delivered', t: 0, playerId: 'p1', order: 1, item: 'dewbulb', count: 3, value: 150 }])
    expect([state.orders.progress[1], state.gold]).toEqual([3, 150])
    expect(run(state, deliver(1, 17))).toEqual([
      { type: 'delivered', t: 10, playerId: 'p1', order: 1, item: 'dewbulb', count: 4, value: 200 },
      { type: 'orderDone', t: 10, order: 1, reward: 525, ribbon: false },
    ])
    expect(playerOf(state, 'p1').inventory[BAG]).toEqual({ item: 'dewbulb', count: 13 })
    expect(state.orders.progress).toEqual([0, 7, 0, 0, 0])
    expect(eventsOfType(run(state, deliver(1, 1)), 'rejected')[0]?.reason).toBe('orderDone')
    expect(state.gold).toBe(150 + 525)
  })

  it('AL-AC-7 two players fill one order', () => {
    const state = atBoard({}, 'dewbulb', 4)
    addPlayer(state, 'p2', { tile: { x: 16, y: 5 } })
    setSlot(state, 'p2', BAG, { item: 'dewbulb', count: 3 })
    const events = run(state, deliver(1, 4), deliver(1, 3, BAG, 'p2'))
    expect(eventTypes(events)).toEqual(['delivered', 'delivered', 'orderDone'])
    expect([playerOf(state, 'p1').inventory[BAG], playerOf(state, 'p2').inventory[BAG]]).toEqual([null, null])
  })

  it('AL-AC-7 the refusals come in the order of rule 10.1', () => {
    const state = atBoard({}, 'sunpod', 2)
    const p = playerOf(state, 'p1')
    p.asleep = true
    p.y = 6500
    state.orders.progress[1] = 7
    const bad = deliver(1, 9, 9) // a done order, an empty slot
    expect(checkDeliver(state, { ...bad, playerId: 'ghost' })).toBe('unknownPlayer')
    expect(checkDeliver(state, bad)).toBe('asleep')
    p.asleep = false
    expect(checkDeliver(state, bad)).toBe('notAtBoard')
    p.y = 5500
    expect(checkDeliver(state, bad)).toBe('orderDone')
    state.orders.progress[1] = 6
    expect(checkDeliver(state, bad)).toBe('emptySlot')
    expect(checkDeliver(state, deliver(1, 9))).toBe('wrongItem')
    expect(checkDeliver(state, deliver(3, 9))).toBe('wrongItem')
    expect(checkDeliver(state, deliver(4, 9))).toBe('wrongItem')
    expect(checkDeliver(state, deliver(0, 3))).toBe('notEnoughItems')
    expect(checkDeliver(state, deliver(0, 2))).toBeNull()
  })

  it('rewards stop at MAX_GOLD', () => {
    const state = atBoard({ gold: MAX_GOLD - 1 })
    run(state, deliver(1, 7))
    expect(state.gold).toBe(MAX_GOLD)
  })
})

describe('harvest, big day and ribbon (almanac.md rules 3.6 to 3.8)', () => {
  it('AL-AC-8 harvest counts every item, bonus items included, and pays once at its amount', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    let items = 0
    const done: GameEvent[] = []
    while (items < 18) {
      setCrop(state, 10, 11, { kind: 'dewbulb', days: 3 })
      const events = run(state, { type: 'harvest', t: 0, playerId: 'p1', tx: 10, ty: 11 })
      items += eventsOfType(events, 'harvested')[0]?.count ?? 0
      expect(state.orders.progress[3]).toBe(Math.min(15, items))
      done.push(...eventsOfType(events, 'orderDone'))
    }
    expect(items).toBeGreaterThan(state.time / TICK_MS) // at least one bonus item was in it
    expect(done).toMatchObject([{ order: 3, reward: 150, ribbon: false }])
    expect(state.gold).toBe(150 + 150)
  })

  it('AL-AC-8 a wide harvest counts every tile and finishes the order once', () => {
    const state = makeState()
    state.upgrades.basket = 2
    state.orders.progress[3] = 14
    addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'down' })
    for (const x of [9, 10, 11]) setCrop(state, x, 11, { kind: 'dewbulb', days: 3 })
    const events = run(state, { type: 'harvest', t: 0, playerId: 'p1', tx: 10, ty: 11 })
    expect(eventsOfType(events, 'harvested')).toHaveLength(3)
    expect(eventsOfType(events, 'orderDone')).toHaveLength(1)
    expect(state.orders.progress[3]).toBe(15)
  })

  it('AL-AC-8 bigDay keeps the best night', () => {
    const state = makeState()
    const best = [3, 1, 4].map((count) => {
      state.bin = [{ item: 'dewbulb', count }]
      night(state)
      return state.orders.progress[4]
    })
    expect(best).toEqual([150, 150, 200])
  })

  it('AL-AC-8 bigDay completes on the last night, before dayEnded, and the fifth order gives one ribbon', () => {
    const state = makeState({ day: 7 })
    state.orders.progress = [5, 7, 10, 15, 0]
    state.bin = [{ item: 'dewbulb', count: 6 }]
    const events = night(state)
    expect(eventTypes(events)).toEqual(['orderDone', 'dayEnded', 'seasonChanged'])
    expect(events[0]).toEqual({ type: 'orderDone', t: TICK_MS, order: 4, reward: 100, ribbon: true })
    expect(state.ribbons).toEqual({ spring: 1, summer: 0, autumn: 0, winter: 0 })
    expect(state.gold).toBe(150 + 300 + 100)
  })

  it('ribbons stop at MAX_RIBBONS', () => {
    const state = atBoard()
    state.orders.progress = [5, 6, 10, 15, 250]
    state.ribbons.spring = MAX_RIBBONS
    expect(eventsOfType(run(state, deliver(1, 1)), 'orderDone')[0]?.ribbon).toBe(true)
    expect(state.ribbons.spring).toBe(MAX_RIBBONS)
  })
})

describe('season end (almanac.md rule 3.9)', () => {
  it('AL-AC-9 pays back 3 of 7 dewbulbs, nothing for a done order, and starts a board for the players present', () => {
    const state = makeState({ day: 7 })
    for (const id of ['a', 'b', 'c']) addPlayer(state, id)
    state.orders.progress = [5, 3, 0, 9, 200]
    const events = night(state)
    expect(eventsOfType(events, 'dayEnded')[0]?.paidBack).toBe(150)
    expect(state.gold).toBe(150 + 150)
    expect(state.orders).toEqual({ size: 3, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } })
  })

  it('keeps the board mid-season, and uses size 1 with nobody present', () => {
    const state = makeState({ day: 6 })
    state.orders = { size: 2, progress: [0, 3, 0, 0, 0], animals: 0, extras: { catch: false, make: false } }
    expect(eventsOfType(night(state), 'dayEnded')[0]?.paidBack).toBe(0)
    expect(state.orders).toEqual({ size: 2, progress: [0, 3, 0, 0, 0], animals: 0, extras: { catch: false, make: false } })
    night(state)
    expect(state.orders.size).toBe(1)
  })
})

describe('orders off (almanac.md rule 14.3)', () => {
  it('AL-AC-34 refuses deliver, counts nothing, gives no ribbon and survives a season change', () => {
    const state = atBoard({ day: 7, settings: { orders: 'off' } })
    expect(validateIntent(state, deliver(1, 1))).toBe('notAtBoard')
    setCrop(state, 15, 6, { kind: 'dewbulb', days: 3 })
    run(state, { type: 'harvest', t: 0, playerId: 'p1', tx: 15, ty: 6 })
    state.bin = [{ item: 'dewbulb', count: 99 }]
    const events = night(state)
    expect(eventTypes(events)).toEqual(['dayEnded', 'seasonChanged'])
    expect(eventsOfType(events, 'dayEnded')[0]?.paidBack).toBe(0)
    expect(state.orders).toEqual({ size: 1, progress: [0, 0, 0, 0, 0], animals: 0, extras: { catch: false, make: false } })
    expect(state.ribbons.spring).toBe(0)
  })
})

describe('Stock orders switched off (stock.md rule 10)', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('tending and collecting change nothing', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', () => ({ ...constants, STOCK_ORDERS_ON: false }))
    const { countCollected, countTend } = await import('./orders.ts')
    const state = atBoard()
    const before = structuredClone(state)
    const events: GameEvent[] = []
    countTend(state, playerOf(state, 'p1'), events)
    countCollected(state, playerOf(state, 'p1'), 3, 'pen', events)
    countCollected(state, playerOf(state, 'p1'), 3, 'tree', events)
    expect([state, events]).toEqual([before, []])
  })
})

/** A solo player who only sends intents: every refusal fails the test. */
class Farmer {
  readonly state: FarmState
  readonly log: Intent[] = []
  readonly events: GameEvent[] = []

  constructor(seed: number) {
    this.state = createFarm(seed)
    this.act(joinIntent(0, 'p1'))
  }

  act(intent: Intent, ms = TICK_MS): void {
    const stamped = { ...intent, t: this.state.time }
    this.log.push(stamped)
    this.events.push(...advance(this.state, [stamped], this.state.time + ms))
  }

  private tile(): { x: number; y: number } {
    const p = playerOf(this.state, 'p1')
    return { x: Math.floor(p.x / 1000), y: Math.floor(p.y / 1000) }
  }

  /** One axis at a time; the first move of a new direction only turns. */
  private walk(x: number, y: number): void {
    for (let at = this.tile(); at.x !== x || at.y !== y; at = this.tile()) {
      const dx = Math.sign(x - at.x) as -1 | 0 | 1
      this.act({ type: 'move', t: 0, playerId: 'p1', dx, dy: dx === 0 ? (Math.sign(y - at.y) as -1 | 0 | 1) : 0, run: false })
      this.act({ type: 'move', t: 0, playerId: 'p1', dx: 0, dy: 0, run: false }, 250)
    }
  }

  /** Along the path of row 5, which is free from end to end. */
  goTo(x: number, y: number): void {
    this.walk(this.tile().x, 5)
    this.walk(x, 5)
    this.walk(x, y)
  }

  slotOf(item: ItemId): number {
    return playerOf(this.state, 'p1').inventory.findIndex((s) => s?.item === item)
  }

  use(item: ItemId, x: number, y: number): void {
    this.act({ type: 'selectSlot', t: 0, playerId: 'p1', slot: this.slotOf(item) })
    this.act({ type: 'useItem', t: 0, playerId: 'p1', tx: x, ty: y })
  }

  /** One press of Deliver: every stack the order still needs, whatever its rarity. */
  handOver(order: number): void {
    const stacks = deliverStacks(this.state, 'p1', order as OrderIndex)
    for (const { slot, count } of stacks) this.act({ type: 'deliver', t: 0, playerId: 'p1', order: order as OrderIndex, slot, count })
  }

  sleep(): void {
    this.goTo(4, 5)
    this.act({ type: 'sleep', t: 0, playerId: 'p1' })
  }
}

describe('the first spring (almanac.md rule 3.12)', () => {
  // The hardest board, and no rain on days 1 to 6.
  const HARD_SEED = 8329

  it('AL-AC-16 one careful player finishes the hardest first board with legal intents only', () => {
    const farmer = new Farmer(HARD_SEED)
    const { state } = farmer
    const board = currentBoard(state)
    const goals = board.map((o) => (o.kind === 'deliver' ? `${o.amount} ${o.crop}` : String(o.amount)))
    expect(goals.slice(0, 2).sort()).toEqual(['6 sunpod', '7 dewbulb'])
    expect(goals.slice(2)).toEqual(['14 dewbulb', '19', '250'])
    for (let day = 0; day < 6; day++) expect(['rain', 'storm']).not.toContain(weatherOn(HARD_SEED, day, state.settings))

    const sunpodOrder = goals.indexOf('6 sunpod')
    const dewbulbOrder = 1 - sunpodOrder
    // 20 plots in columns 8 to 14, rows 6 to 8: 3 sunpod, then 17 dewbulb.
    const field = Array.from({ length: 20 }, (_, i) => ({ x: 8 + Math.floor(i / 3), y: 6 + (i % 3) }))
    const plotAtTile = ({ x, y }: { x: number; y: number }) => state.plots[String(tileIndex(x, y))]
    const work = (from: number, to: number, action: (tile: { x: number; y: number }) => void): void => {
      for (const tile of field.slice(from, to)) {
        farmer.goTo(tile.x, 7)
        action(tile)
      }
    }
    const water = (count: number): void =>
      work(0, count, (tile) => {
        if (plotAtTile(tile)?.watered === false) farmer.use('wateringCan', tile.x, tile.y)
      })
    const harvest = (from: number, to: number): void =>
      work(from, to, (tile) => farmer.act({ type: 'harvest', t: 0, playerId: 'p1', tx: tile.x, ty: tile.y }))

    // Day 1: 10 dewbulb (9 from the kit) and 3 sunpod.
    work(0, 13, (tile) => farmer.use('hoe', tile.x, tile.y))
    const opening = 72000 - state.clockMs
    if (opening > 0) farmer.act({ type: 'move', t: 0, playerId: 'p1', dx: 0, dy: 0, run: false }, opening)
    farmer.goTo(15, 4)
    farmer.act({ type: 'buy', t: 0, playerId: 'p1', item: 'dewbulbSeed', count: 1 })
    farmer.act({ type: 'buy', t: 0, playerId: 'p1', item: 'sunpodSeed', count: 3 })
    work(0, 3, (tile) => farmer.use('sunpodSeed', tile.x, tile.y))
    work(3, 13, (tile) => farmer.use('dewbulbSeed', tile.x, tile.y))
    water(13)
    farmer.sleep()
    // Day 2: make room for 7 more.
    water(13)
    work(13, 20, (tile) => farmer.use('hoe', tile.x, tile.y))
    farmer.sleep()
    // Day 3.
    water(13)
    farmer.sleep()
    // Day 4: the small order pays for 17 more dewbulb. The shop opens at 09:00.
    harvest(3, 13)
    const wait = 72000 - state.clockMs
    if (wait > 0) farmer.act({ type: 'move', t: 0, playerId: 'p1', dx: 0, dy: 0, run: false }, wait)
    farmer.goTo(15, 4)
    farmer.handOver(dewbulbOrder)
    farmer.handOver(2)
    farmer.act({ type: 'buy', t: 0, playerId: 'p1', item: 'dewbulbSeed', count: 17 })
    work(3, 20, (tile) => farmer.use('dewbulbSeed', tile.x, tile.y))
    water(20)
    farmer.sleep()
    // Day 5: first sunpods.
    harvest(0, 3)
    water(20)
    farmer.sleep()
    // Day 6.
    water(20)
    farmer.sleep()
    // Day 7: the second harvest fills the rest.
    harvest(0, 20)
    farmer.goTo(15, 4)
    farmer.handOver(sunpodOrder)
    farmer.handOver(2)
    farmer.goTo(20, 5)
    for (let slot = farmer.slotOf('dewbulb'); slot >= 0; slot = farmer.slotOf('dewbulb')) {
      farmer.act({ type: 'ship', t: 0, playerId: 'p1', slot, count: playerOf(state, 'p1').inventory[slot]?.count ?? 0 })
    }
    farmer.sleep()

    expect(eventsOfType(farmer.events, 'rejected')).toEqual([])
    expect([state.season, state.day]).toEqual(['summer', 1])
    const done = eventsOfType(farmer.events, 'orderDone')
    expect(done.map((e) => e.order).sort()).toEqual([0, 1, 2, 3, 4])
    expect(done.map((e) => e.ribbon)).toEqual([false, false, false, false, true])
    expect(state.ribbons.spring).toBe(1)
    // AL-AC-19: the recorded log gives the same farm and events.
    const again = replay(HARD_SEED, farmer.log, state.time)
    expect(again.state).toEqual(state)
    expect(again.events).toEqual(farmer.events)
  })
})
