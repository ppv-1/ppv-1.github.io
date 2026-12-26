// clearing.md rule 4 (CL-AC-22 to 25, 28, 48): hits, refusals, wide tools, granting and the paper model, with the switches on.
import { describe, expect, it, vi } from 'vitest'
import { applyUseItem, checkUseItem } from './actions.ts'
import { MAX_STACK, MS_PER_DAY, OBJECTS, TICK_MS, UPGRADE_MATERIALS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { hashState } from './hash.ts'
import { COUNTER_TILE, isWalkable, tileAt, tileIndex } from './map.ts'
import { generatedObject, objectAt } from './objects.ts'
import { replay } from './replay.ts'
import { useItemTiles } from './swath.ts'
import { addAbsent, addPlayer, centreOf, cloneState, clockMsAt, emptySlots, eventsOfType, joinIntent, makeState, playerOf, slotsWith } from './test-helpers.ts'
import type { FarmState, FieldObject, GameEvent, Intent, ItemStack, MaterialId, ObjectKind, TileXY, UseItemIntent } from './types.ts'

vi.mock('./constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  WILD_SEEDS_ON: true,
}))

const HOOK = 0
const MAUL = 1
const AT: TileXY = { x: 10, y: 20 }
const TARGET: TileXY = { x: 10, y: 21 }
const FULL: ItemStack = { item: 'dewbulb', count: MAX_STACK }

/** A home field with only the given marks around p1, who holds the hook in slot 0 and the maul in slot 1 and faces down. */
function field(marks: [number, number, FieldObject][] = [], bag: Record<number, ItemStack> = {}): FarmState {
  const state = makeState()
  state.clearHome = true
  for (const [x, y, object] of marks) state.objects[String(tileIndex(x, y))] = { ...object }
  addPlayer(state, 'p1', { tile: AT, inventory: slotsWith({ 0: { item: 'tanglehook', count: 1 }, 1: { item: 'rubblemaul', count: 1 }, ...bag }) })
  return state
}

const fresh = (kind: ObjectKind): FieldObject => ({ kind, hp: OBJECTS[kind].hp })
const markAt = (state: FarmState, x: number, y: number) => state.objects[String(tileIndex(x, y))]
const useIntent = (state: FarmState, { x, y }: TileXY = TARGET): UseItemIntent => ({ type: 'useItem', t: state.time, playerId: 'p1', tx: x, ty: y })
const hit = (state: FarmState, at: TileXY = TARGET): GameEvent[] => advance(state, [useIntent(state, at)], state.time + TICK_MS)
const bagOf = (state: FarmState) => playerOf(state, 'p1').inventory
const fillBag = (state: FarmState) => bagOf(state).forEach((slot, i, bag) => (bag[i] = slot ?? { ...FULL }))

/** The refusal, which must change nothing. */
function refusal(state: FarmState, at: TileXY = TARGET) {
  const before = cloneState(state)
  const reason = validateIntent(state, useIntent(state, at))
  expect(state).toEqual(before)
  return reason
}

describe('hits and drops (rules 4.5, 4.7, 4.8, CL-AC-22)', () => {
  for (const kind of ['weed', 'log', 'rock', 'stump', 'boulder'] as const) {
    it(`a ${kind} takes its hits for 2 energy each and drops once, with the last`, () => {
      const { hp, tool, level, drop, amount } = OBJECTS[kind]
      const state = field([[TARGET.x, TARGET.y, fresh(kind)]])
      const player = playerOf(state, 'p1')
      player.selectedSlot = tool === 'tanglehook' ? HOOK : MAUL
      state.upgrades[tool] = level
      for (let left = hp - 1; left >= 0; left--) {
        expect(bagOf(state)[2]).toBeNull()
        const energy = player.energy
        expect(hit(state)).toMatchObject([{ type: 'objectHit', playerId: 'p1', tx: 10, ty: 21, kind, left }])
        expect(player.energy).toBe(energy - 2)
        expect(markAt(state, 10, 21)).toEqual(left === 0 ? null : { kind, hp: left })
        expect(player.today.cleared).toBe(left === 0 ? 1 : 0)
      }
      expect(bagOf(state)[2]).toEqual({ item: drop, count: amount })
      expect(player.thisSeason.cleared).toBe(1)
      expect(refusal(state)).toBe('nothingToClear')
      expect(state.plots).toEqual({}) // bare soil, not a plot (rule 3.9)
    })
  }

  it('an object the seed put there gets a mark with the first hit', () => {
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 13, y: 17 }, inventory: slotsWith({ 0: { item: 'tanglehook', count: 1 } }) })
    hit(state, { x: 13, y: 18 }) // a log on seed 1
    expect(state.objects).toEqual({ [String(tileIndex(13, 18))]: { kind: 'log', hp: 2 } })
  })
})

describe('refusals (rule 4.4, CL-AC-23)', () => {
  it('come in order, and each changes nothing', () => {
    const state = field()
    const player = playerOf(state, 'p1')
    fillBag(state)
    player.energy = 1
    expect(refusal(state)).toBe('nothingToClear')
    state.objects[String(tileIndex(TARGET.x, TARGET.y))] = { kind: 'boulder', hp: 1 }
    expect(refusal(state)).toBe('wrongTool')
    player.selectedSlot = MAUL
    expect(refusal(state)).toBe('toolTooWeak')
    state.upgrades.rubblemaul = 2
    expect(refusal(state)).toBe('noEnergy')
    expect(useItemTiles(state, 'p1', TARGET.x, TARGET.y)).toEqual([])
    player.energy = 2
    expect(refusal(state)).toBe('inventoryFull')
    player.inventory[5] = { item: 'stone', count: MAX_STACK - 4 }
    expect(refusal(state)).toBeNull()
  })

  it('with a full bag all hits but the last work', () => {
    const state = field([[TARGET.x, TARGET.y, fresh('log')]])
    fillBag(state)
    hit(state)
    hit(state)
    expect(refusal(state)).toBe('inventoryFull')
    expect(hit(state)).toMatchObject([{ type: 'rejected', reason: 'inventoryFull' }])
    expect(markAt(state, 10, 21)).toEqual({ kind: 'log', hp: 1 })
  })
})

describe('wide tools (rules 4.6, 4.7, CL-AC-24)', () => {
  const row: [number, number, FieldObject][] = [[10, 21, fresh('weed')], [9, 21, fresh('rock')], [11, 21, fresh('log')], [8, 21, fresh('stump')], [12, 21, fresh('weed')]]

  it.each([
    { level: 1, energy: 100, tiles: [10], cost: 2 },
    { level: 2, energy: 100, tiles: [10, 11], cost: 4 },
    { level: 3, energy: 100, tiles: [10, 11, 8, 12], cost: 5 },
    { level: 3, energy: 4, tiles: [10, 11, 8], cost: 4 },
    { level: 3, energy: 2, tiles: [10], cost: 2 },
  ] as const)('level $level with $energy energy hits x $tiles for $cost', ({ level, energy, tiles, cost }) => {
    const state = field(row)
    state.upgrades.tanglehook = level
    playerOf(state, 'p1').energy = energy
    const shown = useItemTiles(state, 'p1', 10, 21)
    const events = eventsOfType(hit(state), 'objectHit')
    expect(events.map((e) => e.tx)).toEqual(tiles)
    expect(shown).toEqual(events.map((e) => ({ x: e.tx, y: e.ty })))
    expect(playerOf(state, 'p1').energy).toBe(energy - cost)
    expect(markAt(state, 9, 21)).toEqual(fresh('rock'))
  })

  it('all three tiles of a level 2 maul cost 4, and five of level 3 cost 5', () => {
    for (const [level, n, cost] of [[2, 3, 4], [3, 5, 5]] as const) {
      const state = field([8, 9, 10, 11, 12].map((x) => [x, 21, fresh('boulder')]))
      state.upgrades.rubblemaul = level
      playerOf(state, 'p1').selectedSlot = MAUL
      expect(hit(state)).toHaveLength(n)
      expect(playerOf(state, 'p1').energy).toBe(100 - cost)
    }
  })

  it('a side tile whose drop does not fit is skipped and not paid for; one that drops nothing yet is hit', () => {
    const state = field([[10, 21, fresh('weed')], [9, 21, fresh('weed')], [11, 21, fresh('log')]], { 2: { item: 'fibre', count: MAX_STACK - 1 } })
    fillBag(state)
    state.upgrades.tanglehook = 2
    expect(useItemTiles(state, 'p1', 10, 21)).toEqual([{ x: 10, y: 21 }, { x: 11, y: 21 }])
    expect(hit(state)).toMatchObject([{ tx: 10, left: 0 }, { tx: 11, left: 2 }])
    expect(playerOf(state, 'p1').energy).toBe(96)
    expect(markAt(state, 9, 21)).toEqual(fresh('weed'))
  })
})

describe('seed mounds (rule 16.4, CL-AC-48)', () => {
  const MOUND: TileXY = { x: 41, y: 26 } // seed 1, near: 1 tawnyburr seed (rule 16.5)
  function atMound(): FarmState {
    const state = makeState({ settings: { overgrowth: 'off' } })
    addPlayer(state, 'p1', { tile: { x: 41, y: 25 }, inventory: slotsWith({ 0: { item: 'tanglehook', count: 1 }, 1: { item: 'rubblemaul', count: 1 } }) })
    return state
  }

  it('takes 3 hits of the hook and gives its seeds once; the maul is the wrong tool', () => {
    const state = atMound()
    playerOf(state, 'p1').selectedSlot = MAUL
    expect(refusal(state, MOUND)).toBe('wrongTool')
    playerOf(state, 'p1').selectedSlot = HOOK
    const left = [0, 1, 2].flatMap(() => eventsOfType(hit(state, MOUND), 'objectHit').map((e) => [e.kind, e.left]))
    expect(left).toEqual([['cache', 2], ['cache', 1], ['cache', 0]])
    expect(bagOf(state).slice(2, 4)).toEqual([{ item: 'tawnyburrSeed', count: 1 }, null])
    expect(refusal(state, MOUND)).toBe('nothingToClear')
    state.objects[String(tileIndex(MOUND.x, MOUND.y))] = { kind: 'weed', hp: 1 }
    hit(state, MOUND)
    expect(bagOf(state).slice(2, 5)).toEqual([{ item: 'tawnyburrSeed', count: 1 }, { item: 'fibre', count: 1 }, null])
  })

  it('without room only the last hit is refused, and the mound stays', () => {
    const state = atMound()
    fillBag(state)
    hit(state, MOUND)
    hit(state, MOUND)
    expect(refusal(state, MOUND)).toBe('inventoryFull')
    expect(markAt(state, MOUND.x, MOUND.y)).toEqual({ kind: 'cache', hp: 1 })
  })
})

describe('who gets the tools (rules 4.2, 4.3, CL-AC-25)', () => {
  const HOOK_STACK: ItemStack = { item: 'tanglehook', count: 1 }
  const MAUL_STACK: ItemStack = { item: 'rubblemaul', count: 1 }
  const tools = (state: FarmState, id: string) => playerOf(state, id).inventory.filter((s) => s?.item === 'tanglehook' || s?.item === 'rubblemaul')

  it('a new player has the five starter slots', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1')], TICK_MS)
    expect(bagOf(state).slice(0, 6)).toEqual([{ item: 'hoe', count: 1 }, { item: 'wateringCan', count: 1 }, { item: 'dewbulbSeed', count: 9 }, HOOK_STACK, MAUL_STACK, null])
  })

  it('an old record gets them on join, hook first, and never twice', () => {
    const state = createFarm(1)
    const record = addAbsent(state, 'p1', { inventory: emptySlots().map((_, i) => (i === 7 ? null : { ...FULL })) })
    advance(state, [joinIntent(0, 'p1', 'p1', record)], TICK_MS)
    expect(tools(state, 'p1')).toEqual([HOOK_STACK])
    bagOf(state)[2] = null
    for (let i = 0; i < 2; i++) endDay(state, true, [])
    expect(bagOf(state)[2]).toEqual(MAUL_STACK)
    expect(tools(state, 'p1')).toHaveLength(2)
    advance(state, [{ type: 'leave', t: state.time, playerId: 'p1' }, joinIntent(state.time, 'p1')], state.time + TICK_MS)
    expect(tools(state, 'p1')).toHaveLength(2)
  })

  it('a full bag gets none until the morning after a slot is freed, absent players too', () => {
    const state = createFarm(1)
    const full = () => emptySlots().map(() => ({ ...FULL }))
    const absent = addAbsent(state, 'p2', { inventory: full() })
    addAbsent(state, 'p1', { inventory: full() })
    advance(state, [joinIntent(0, 'p1')], TICK_MS)
    endDay(state, true, [])
    expect(bagOf(state)).toEqual(full())
    for (const bag of [bagOf(state), absent.inventory]) bag[9] = bag[4] = null
    endDay(state, true, [])
    for (const bag of [bagOf(state), absent.inventory]) expect([bag[4], bag[9]]).toEqual([HOOK_STACK, MAUL_STACK])
  })
})

it('replay of a log with clearing gives the same state, events and hash, in one call or in chunks', () => {
  const use = (t: number, playerId: string): Intent => ({ type: 'useItem', t, playerId, tx: 13, ty: 18 })
  const walk = (t: number, playerId: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1): Intent => ({ type: 'move', run: false, t, playerId, dx, dy })
  const log: Intent[] = [
    joinIntent(0, 'ana'),
    walk(100, 'ana', 1, 0),
    walk(110, 'ana', 1, 0), // 9 tiles along the lane, then 12 down to (13,17), above a log
    walk(2200, 'ana', 0, 1),
    walk(6000, 'ana', 0, 0),
    { type: 'selectSlot', t: 6000, playerId: 'ana', slot: 4 },
    use(6010, 'ana'),
    { type: 'selectSlot', t: 6020, playerId: 'ana', slot: 3 },
    ...[6030, 6040, 6050, 6060].map((t) => use(t, 'ana')),
  ]
  const until = MS_PER_DAY + 1000
  const state = createFarm(1)
  const events = advance(state, log, until)
  expect(events.flatMap((e): (number | string)[] => (e.type === 'objectHit' ? [e.left] : e.type === 'rejected' ? [e.reason] : []))).toEqual(['wrongTool', 2, 1, 0, 'nothingToClear'])
  expect(eventsOfType(events, 'dayEnded')[0]?.tallies).toMatchObject([{ playerId: 'ana', cleared: 1 }])
  expect(playerOf(state, 'ana').today.cleared).toBe(0)

  const chunked = createFarm(1)
  const chunkEvents: GameEvent[] = []
  for (let t = 0; t < until; t += 1000) chunkEvents.push(...advance(chunked, log.filter((i) => i.t >= t && i.t < t + 1000), t + 1000))
  expect(chunked).toEqual(state)
  expect(chunkEvents).toEqual(events)
  expect(hashState(replay(1, log, until).state)).toBe(hashState(state))
})

it('paper model: on seed 1 with `light`, the energy of days 1 to 3 pays the materials of both level 2 tools', () => {
  const state = makeState({ gold: 500, clockMs: clockMsAt(9, 0) })
  const player = addPlayer(state, 'p1', { inventory: slotsWith({ 0: { item: 'tanglehook', count: 1 }, 1: { item: 'rubblemaul', count: 1 } }) })
  const need: Record<MaterialId, number> = { wood: 0, stone: 0, fibre: 0 }
  for (const line of ['tanglehook', 'rubblemaul'] as const) {
    for (const [item, n] of Object.entries(UPGRADE_MATERIALS[line][0] ?? {})) need[item as MaterialId] += n
  }
  expect(need).toEqual({ wood: 20, stone: 10, fibre: 10 })
  const held = (item: MaterialId) => player.inventory.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0)
  const wanted = (object: FieldObject | null): object is FieldObject => {
    const drop = object === null ? null : OBJECTS[object.kind].drop
    return object !== null && drop !== null && OBJECTS[object.kind].level === 1 && held(drop) < need[drop]
  }

  /** The nearest wanted object over open tiles: where to stand, and what to hit. */
  function nearest(): { stand: TileXY; target: TileXY; object: FieldObject; steps: number } | null {
    const queue = [{ x: Math.floor(player.x / 1000), y: Math.floor(player.y / 1000), steps: 0 }]
    const seen = new Set(queue.map((p) => tileIndex(p.x, p.y)))
    for (const { x, y, steps } of queue) {
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const target = { x: x + dx, y: y + dy }
        const tile = tileIndex(target.x, target.y)
        const object = objectAt(state, tile)
        if (wanted(object)) return { stand: { x, y }, target, object, steps }
        const terrain = tileAt(target.x, target.y)
        if (seen.has(tile) || object !== null || terrain === null || !isWalkable(terrain)) continue
        seen.add(tile)
        queue.push({ ...target, steps: steps + 1 })
      }
    }
    return null
  }

  let steps = 0
  let spent = 0
  for (const energy of [37, 82, 82]) {
    Object.assign(player, centreOf({ x: 4, y: 5 }), { energy })
    for (let next = nearest(); next !== null && player.energy >= 2; next = nearest()) {
      steps += next.steps
      Object.assign(player, centreOf(next.stand))
      player.selectedSlot = OBJECTS[next.object.kind].tool === 'tanglehook' ? HOOK : MAUL
      const intent = useIntent(state, next.target)
      expect(checkUseItem(state, intent)).toBeNull()
      applyUseItem(state, intent, [])
    }
    spent += energy - player.energy
  }
  expect([held('wood'), held('stone'), held('fibre')]).toEqual([20, 10, 10])
  // 60 for wood, 40 for stone, 20 for fibre, and the hits on what was left half cleared when a day's energy ran out.
  const lost = Object.entries(state.objects).reduce((n, [tile, mark]) => n + (mark === null ? 0 : (generatedObject(state, Number(tile))?.hp ?? 0) - mark.hp), 0)
  expect(spent).toBe(120 + 2 * lost)
  expect(lost).toBe(2)
  expect(steps).toBeLessThan(1920) // one day of walking at 4 tiles a second

  Object.assign(player, centreOf({ x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }))
  const events = advance(state, (['tanglehook', 'rubblemaul'] as const).map((line) => ({ type: 'upgrade', t: state.time, playerId: 'p1', line, level: 2 })), state.time + TICK_MS)
  expect(events.map((e) => e.type)).toEqual(['upgraded', 'upgraded'])
})
