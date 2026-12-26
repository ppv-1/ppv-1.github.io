// Casting and reeling in (specs/farm/pantry.md rules 1, 2 and 4, PP-AC-1 to 3 and 5 to 9), and a replay with both. The catch over many draws: fishing-catch.test.ts and fishing-worth.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { CHEST_SLOTS, ENERGY_CAST, MAX_CASTS, MAX_STACK, MS_PER_DAY, REEL_MAX_MS, REEL_MIN_MS, TICK_MS } from './constants.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { hashState } from './hash.ts'
import { isIntent } from './intents.ts'
import { tileIndex } from './map.ts'
import { replay } from './replay.ts'
import { fromSave, toSave } from './save.ts'
import { addAbsent, addPlayer, clockMsAt, cloneState, eventsOfType, eventTypes, fillInventory, joinIntent, makeState, playerOf, setEnergy, setSlot, slotsWith } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import type { CastIntent, FarmState, GameEvent, Intent, Rarity, ReelIntent, RejectReason } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), FISHING_ON: true, STORAGE_ON: true }))

/** p1 stands on the west bank of the home pond, with water on the right. */
const BANK = { x: 28, y: 2 }
const WATER = { tx: 29, ty: 2 }
type Hits = ReelIntent['hits']

function farm(options: StateOptions = {}): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1', { tile: BANK, facing: 'right', inventory: slotsWith({ 0: { item: 'withyRod', count: 1 }, 1: { item: 'hoe', count: 1 } }) })
  return state
}

const cast = (state: FarmState, playerId = 'p1'): CastIntent => ({ type: 'cast', t: state.time, playerId, ...WATER })
const reel = (state: FarmState, hits: Hits, playerId = 'p1'): Intent => ({ type: 'reel', t: state.time, playerId, hits })

/** Applies the intent in one tick. */
const run = (state: FarmState, intent: Intent): GameEvent[] => advance(state, [intent], state.time + TICK_MS)

/** The bite of the line of a player, on the clock of the day. */
function biteOf(state: FarmState, playerId = 'p1'): number {
  const { line } = playerOf(state, playerId)
  if (line === null) throw new Error('no line')
  return line.biteAt
}

/** Waits until `after` ms after the bite. */
function wait(state: FarmState, after: number, playerId = 'p1'): void {
  advance(state, [], state.time + biteOf(state, playerId) + after - state.clockMs)
}

/** One whole cast that ends at the first moment that counts. */
function fish(state: FarmState, hits: Hits, playerId = 'p1') {
  const clock = state.clockMs
  run(state, cast(state, playerId))
  const bite = biteOf(state, playerId) - clock
  wait(state, REEL_MIN_MS, playerId)
  const [reeled] = eventsOfType(run(state, reel(state, hits, playerId)), 'reeled')
  return { bite, fish: reeled?.fish, rarity: reeled?.rarity ?? 'common' }
}

function refused(state: FarmState, intent: Intent, reason: RejectReason): void {
  const before = cloneState(state)
  expect(validateIntent(state, intent)).toBe(reason)
  expect(eventsOfType(run(state, intent), 'rejected').map((e) => e.reason)).toEqual([reason])
  expect(state).toEqual({ ...before, time: before.time + TICK_MS, clockMs: before.clockMs + TICK_MS })
}

describe('cast (rule 1)', () => {
  it('costs energy, counts, stops the walk and puts out a line, with one event', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    expect(run(state, cast(state))).toEqual([{ type: 'lineCast', t: 0, playerId: 'p1', ...WATER }])
    expect(player).toMatchObject({ energy: 100 - ENERGY_CAST, casts: 1, line: { ...WATER, biteAt: 3980 } })
  })

  it('PP-AC-2 is refused for each reason, in the order of rule 1.2', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    addPlayer(state, 'p2') // or a sleeping p1 would end the night
    // Everything is wrong at first, and each step puts one thing right.
    player.inventory = slotsWith({ 1: { item: 'hoe', count: 1 } })
    fillInventory(state, 'p1', { item: 'stone', count: MAX_STACK })
    setSlot(state, 'p1', 0, null)
    setEnergy(state, 'p1', ENERGY_CAST - 1)
    player.line = { ...WATER, biteAt: 5000 }
    player.asleep = true
    const dry = { tx: 27, ty: 2 }
    refused(state, { ...cast(state, 'nobody'), tx: 60 }, 'unknownPlayer')
    refused(state, { ...cast(state), tx: 60 }, 'asleep')
    player.asleep = false
    refused(state, { ...cast(state), tx: 30 }, 'outOfReach')
    refused(state, { ...cast(state), ...dry }, 'noItem')
    setSlot(state, 'p1', 0, { item: 'stone', count: 1 })
    refused(state, { ...cast(state), ...dry }, 'notUsable')
    setSlot(state, 'p1', 0, { item: 'withyRod', count: 1 })
    refused(state, { ...cast(state), ...dry }, 'notWater')
    refused(state, cast(state), 'lineOut')
    player.line = null
    refused(state, cast(state), 'noEnergy')
    setEnergy(state, 'p1', ENERGY_CAST)
    refused(state, cast(state), 'inventoryFull')
    setSlot(state, 'p1', 9, null)
    expect(validateIntent(state, cast(state))).toBeNull()
  })

  it('useItem with the rod is notUsable (rule 1.6), and casts stop at MAX_CASTS', () => {
    const state = farm()
    refused(state, { type: 'useItem', t: 0, playerId: 'p1', ...WATER }, 'notUsable')
    const player = playerOf(state, 'p1')
    player.casts = MAX_CASTS
    run(state, cast(state))
    expect(player.casts).toBe(MAX_CASTS)
  })

  it('PP-AC-5 cast while walking or running stops on the next tile centre, and the line stays out', () => {
    for (const isRun of [false, true]) {
      const state = farm()
      const player = playerOf(state, 'p1')
      Object.assign(player, { x: 28_500, y: 5500, facing: 'up' })
      run(state, { type: 'move', t: 0, playerId: 'p1', dx: 0, dy: -1, run: isRun })
      advance(state, [], 50)
      expect(player.y).toBeLessThan(5500)
      expect(player.y).toBeGreaterThan(4500)
      run(state, { ...cast(state), tx: 29, ty: 3 }) // in reach of the tile the step goes to
      advance(state, [], 1000)
      expect(player).toMatchObject({ x: 28_500, y: 4500, moveX: 0, moveY: 0, run: false })
      expect(player.line).not.toBeNull()
    }
  })

  it('PP-AC-5 the line ends on a turn, a step, selectSlot, moveItem, sleep, leave and a day end, with no event and no energy back', () => {
    const base = { t: TICK_MS, playerId: 'p1' }
    const move = { ...base, type: 'move' as const, run: false }
    const ends: Intent[] = [
      { ...move, dx: 0, dy: 1 },
      { ...move, dx: 1, dy: 0 }, // against the water
      { ...base, type: 'selectSlot', slot: 0 },
      { ...base, type: 'moveItem', from: 1, to: 5 },
    ]
    for (const intent of ends) {
      const state = farm()
      run(state, cast(state))
      expect(run(state, intent)).toEqual([])
      expect(playerOf(state, 'p1')).toMatchObject({ line: null, energy: 100 - ENERGY_CAST, casts: 1 })
      refused(state, reel(state, 3), 'noLine')
    }

    const still = farm()
    run(still, cast(still))
    run(still, { ...move, dx: 0, dy: 0 })
    run(still, { ...base, t: still.time, type: 'ping', kind: 'look', tx: 28, ty: 2 })
    expect(playerOf(still, 'p1').line).not.toBeNull()

    const sleeper = farm()
    addPlayer(sleeper, 'p2')
    run(sleeper, cast(sleeper))
    Object.assign(playerOf(sleeper, 'p1'), { x: 5500, y: 5500 }) // at the door
    run(sleeper, { ...base, type: 'sleep' })
    expect(playerOf(sleeper, 'p1')).toMatchObject({ asleep: true, line: null })

    const leaver = farm()
    run(leaver, cast(leaver))
    run(leaver, { ...base, type: 'leave' })
    run(leaver, joinIntent(leaver.time, 'p1'))
    expect(playerOf(leaver, 'p1')).toMatchObject({ line: null, casts: 1 })
  })

  it('PP-AC-5 and 6 a line that is out at the forced day end never bites, and casts start again at 0, for absent records too', () => {
    const state = farm({ clockMs: MS_PER_DAY - 1000 })
    const away = addAbsent(state, 'p3', { casts: 9 })
    run(state, cast(state))
    expect(biteOf(state)).toBeGreaterThanOrEqual(MS_PER_DAY)
    const events = advance(state, [], 1000)
    expect(eventTypes(events)).toContain('dayEnded')
    expect(eventTypes(events)).not.toContain('reeled')
    expect(state.day).toBe(2)
    expect([playerOf(state, 'p1').line, playerOf(state, 'p1').casts, away.casts]).toEqual([null, 0, 0])
  })
})

describe('reel (rule 2)', () => {
  it('PP-AC-1 gives the vectors of rule 4.8 for 1, 2 and 3 hits', () => {
    const vectors: [number, string, Rarity[]][] = [
      [3980, 'siltwink', ['common', 'common', 'rare']],
      [4100, 'reedmump', ['common', 'common', 'common']],
      [3840, 'siltwink', ['common', 'rare', 'epic']],
      [3270, 'siltwink', ['common', 'common', 'common']],
    ]
    for (const hits of [1, 2, 3] as const) {
      const state = farm()
      expect(vectors.map(() => fish(state, hits))).toEqual(vectors.map(([bite, id, rarities]) => ({ bite, fish: id, rarity: rarities[hits - 1] })))
    }
  })

  it('PP-AC-1 leaves state.rng alone over 20 casts', () => {
    const state = farm()
    for (let i = 0; i < 20; i++) {
      setEnergy(state, 'p1', 100)
      fish(state, 3)
    }
    expect([state.rng, playerOf(state, 'p1').casts]).toEqual([1, 20])
  })

  it('PP-AC-2 is refused for each reason, in the order of rule 2.1, and isIntent takes no other hits', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    addPlayer(state, 'p2')
    refused(state, reel(state, 3, 'nobody'), 'unknownPlayer')
    player.asleep = true
    refused(state, reel(state, 3), 'asleep')
    player.asleep = false
    refused(state, reel(state, 0), 'noLine')
    run(state, cast(state))
    refused(state, reel(state, 1), 'noBite')
    for (const hits of [4, -1, 1.5]) expect(isIntent({ ...reel(state, 3), hits })).toBe(false)
  })

  it('PP-AC-3 lands a fish from biteAt + 2500 to + 8000 and at no other time', () => {
    const early = farm()
    run(early, cast(early))
    wait(early, REEL_MIN_MS - TICK_MS)
    refused(early, reel(early, 3), 'noBite')
    // The refused reel took the tick before the first legal one.
    expect(eventsOfType(run(early, reel(early, 3)), 'reeled')).toEqual([{ type: 'reeled', t: 6480, playerId: 'p1', ...WATER, fish: 'siltwink', rarity: 'rare' }])

    const last = farm()
    run(last, cast(last))
    wait(last, REEL_MAX_MS)
    expect(eventsOfType(run(last, reel(last, 3)), 'reeled')).toMatchObject([{ fish: 'siltwink' }])

    const late = farm()
    run(late, cast(late))
    wait(late, REEL_MAX_MS + TICK_MS)
    const bag = structuredClone(playerOf(late, 'p1').inventory)
    expect(run(late, reel(late, 3))).toEqual([{ type: 'reeled', t: 11_990, playerId: 'p1', ...WATER, fish: null }])
    expect(playerOf(late, 'p1')).toMatchObject({ line: null, inventory: bag, today: { fished: 0 } })
  })

  it('0 hits pull the line in at any time, without a fish', () => {
    for (const after of [-1000, REEL_MIN_MS]) {
      const state = farm()
      run(state, cast(state))
      wait(state, after)
      expect(run(state, reel(state, 0))).toEqual([{ type: 'reeled', t: 3980 + after, playerId: 'p1', ...WATER, fish: null }])
      expect(playerOf(state, 'p1')).toMatchObject({ line: null, today: { fished: 0 } })
    }
  })

  it('PP-AC-7 a landed fish is always one item, stacks by rarity, and counts once in both tallies', () => {
    const state = farm()
    for (let i = 0; i < 4; i++) fish(state, 3)
    const player = playerOf(state, 'p1')
    expect(player.inventory.slice(2, 7)).toEqual([
      { item: 'siltwink', count: 1, rarity: 'rare' },
      { item: 'reedmump', count: 1 },
      { item: 'siltwink', count: 1, rarity: 'epic' },
      { item: 'siltwink', count: 1 },
      null,
    ])
    expect([player.today.fished, player.thisSeason.fished, player.today.harvested]).toEqual([4, 4, 0])
  })

  it('PP-AC-7 the farm setting changes the luck: lucky with 3 hits is 4 times, off is always common', () => {
    const third = (rarity: 'lucky' | 'off', hits: Hits) => {
      const state = farm({ settings: { rarity } })
      return [1, 2, 3].map(() => fish(state, hits).rarity)
    }
    // Draws 326, 592 and 80. Four times the chances: mythic below 12, legendary below 60, epic below 240, rare below 880.
    expect(third('lucky', 3)).toEqual(['rare', 'rare', 'epic'])
    expect(third('lucky', 2)).toEqual(['rare', 'common', 'epic'])
    expect(third('lucky', 1)).toEqual(['common', 'common', 'common'])
    expect(third('off', 3)).toEqual(['common', 'common', 'common'])
  })

  it('PP-AC-8 a bag that fills while the line is out gets no fish, but room in a stack is enough', () => {
    const land = (stack: { item: 'stone' | 'siltwink'; count: number; rarity?: Rarity }) => {
      const state = farm()
      run(state, cast(state))
      fillInventory(state, 'p1', { item: 'stone', count: MAX_STACK })
      setSlot(state, 'p1', 9, stack)
      wait(state, REEL_MIN_MS)
      const before = structuredClone(playerOf(state, 'p1').inventory)
      const [reeled] = eventsOfType(run(state, reel(state, 3)), 'reeled')
      const { inventory, line, today } = playerOf(state, 'p1')
      expect(line).toBeNull()
      return { fish: reeled?.fish, same: JSON.stringify(inventory) === JSON.stringify(before), count: inventory[9]?.count, fished: today.fished }
    }
    expect(land({ item: 'stone', count: 1 })).toEqual({ fish: null, same: true, count: 1, fished: 0 })
    expect(land({ item: 'siltwink', count: 1 })).toEqual({ fish: null, same: true, count: 1, fished: 0 }) // the fish is rare
    expect(land({ item: 'siltwink', count: 1, rarity: 'rare' })).toEqual({ fish: 'siltwink', same: false, count: 2, fished: 1 })
  })
})

describe('whose draw it is (rule 4.2)', () => {
  it('PP-AC-6 two players on the same tile get their own draws', () => {
    const state = farm()
    addPlayer(state, 'p2', { tile: { x: 28, y: 3 }, inventory: slotsWith({ 0: { item: 'withyRod', count: 1 } }) })
    advance(state, [cast(state), cast(state, 'p2')], TICK_MS)
    expect([playerOf(state, 'p1').line, playerOf(state, 'p2').line].map((line) => line?.tx)).toEqual([29, 29])
    expect(biteOf(state)).toBe(3980)
    expect(biteOf(state, 'p2')).not.toBe(3980)
  })

  it('PP-AC-6 a loaded save gives the draw of the next cast', () => {
    const state = farm()
    fish(state, 3)
    const loaded = fromSave(toSave(state))
    if (loaded === null) throw new Error('save refused')
    run(loaded, joinIntent(loaded.time, 'p1'))
    Object.assign(playerOf(loaded, 'p1'), { x: 28_500, y: 2500 })
    expect(fish(loaded, 3)).toEqual({ bite: 4100, fish: 'reedmump', rarity: 'common' })
  })
})

describe('the rod as an item (rule 1.1)', () => {
  it('PP-AC-9 is bought once, and is never stored', () => {
    const state = makeState({ clockMs: clockMsAt(12, 0), gold: 1000 })
    const player = addPlayer(state, 'p1', { tile: { x: 14, y: 4 } })
    const buy = (count: number): Intent => ({ type: 'buy', t: state.time, playerId: 'p1', item: 'withyRod', count })
    refused(state, buy(2), 'alreadyOwned')
    expect(run(state, buy(1))).toMatchObject([{ type: 'bought', item: 'withyRod', cost: 400 }])
    refused(state, buy(1), 'alreadyOwned')
    const slot = player.inventory.findIndex((stack) => stack?.item === 'withyRod')
    state.chests[String(tileIndex(13, 5))] = Array.from({ length: CHEST_SLOTS }, () => null)
    refused(state, { type: 'store', t: state.time, playerId: 'p1', tx: 13, ty: 5, to: 'chest', slot, item: 'withyRod', count: 1 }, 'cannotStore')
  })
})

describe('replay (game.md rule 18.2)', () => {
  it('a log with the rod bought, fish caught and lost, and a line out at the day end gives the same farm, in one call or in chunks', () => {
    const GOLD = 1000
    const live = createFarm(5, undefined, GOLD)
    const log: Intent[] = []
    const events: GameEvent[] = []
    const player = () => playerOf(live, 'p1')
    const play = (intent: Intent): void => {
      log.push(intent)
      events.push(...run(live, intent))
    }
    const idle = (ms: number): void => {
      events.push(...advance(live, [], live.time + ms))
    }
    const walk = (dx: -1 | 0 | 1, dy: -1 | 0 | 1, there: () => boolean): void => {
      // The first one turns, the second one walks.
      for (let i = 0; i < 2; i++) play({ type: 'move', t: live.time, playerId: 'p1', dx, dy, run: false })
      for (let i = 0; i < 2000 && !there(); i++) idle(TICK_MS)
      expect(there()).toBe(true)
      play({ type: 'move', t: live.time, playerId: 'p1', dx: 0, dy: 0, run: false })
      idle(500)
    }
    play(joinIntent(0, 'p1'))
    walk(1, 0, () => player().x > 13_600)
    walk(0, -1, () => player().y < 5400)
    idle(clockMsAt(12, 0) - live.clockMs)
    play({ type: 'buy', t: live.time, playerId: 'p1', item: 'withyRod', count: 1 })
    play({ type: 'selectSlot', t: live.time, playerId: 'p1', slot: player().inventory.findIndex((stack) => stack?.item === 'withyRod') })
    walk(0, 1, () => player().y > 4600)
    walk(1, 0, () => player().x > 27_600)
    walk(0, -1, () => player().y < 3400)
    for (const hits of [3, 0, 2, 1, 3] as const) {
      play(cast(live))
      idle(biteOf(live) - live.clockMs)
      play(reel(live, hits)) // too early, unless it is 0
      if (hits === 0) continue
      idle(REEL_MIN_MS)
      play(reel(live, hits))
    }
    idle(MS_PER_DAY - 1000 - live.clockMs)
    play(cast(live))
    idle(2000)
    expect(live.day).toBe(2)
    expect(eventsOfType(events, 'lineCast')).toHaveLength(6)
    expect(eventsOfType(events, 'reeled').map((e) => e.fish !== null)).toEqual([true, false, true, true, true])
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['noBite', 'noBite', 'noBite', 'noBite'])

    const whole = replay(5, log, live.time, undefined, GOLD)
    expect(whole.events).toEqual(events)
    expect(whole.state).toEqual(live)
    expect(hashState(whole.state)).toBe(hashState(live))
  })
})
