import { describe, expect, it } from 'vitest'
import { advance, createFarm, validateIntent } from './farm.ts'
import { lowestFreeSpawn } from './players.ts'
import { zeroTally } from './common.ts'
import { MAX_ENERGY } from './constants.ts'
import {
  addAbsent,
  addPlayer,
  eventsOfType,
  joinIntent,
  makeState,
  playerOf,
  slotsWith,
  starterSlots,
} from './test-helpers.ts'
import type { Intent, PlayerRecord } from './types.ts'

/** Both clearing tools, so that a join has none to grant (clearing.md rule 4.3; clearing.test.ts has the grant). */
const TOOLS = { 1: { item: 'tanglehook', count: 1 }, 2: { item: 'rubblemaul', count: 1 } } as const

describe('join (rule 13.2)', () => {
  it('G-AC-39 a new player gets the starter kit, the lowest free spawn and its centre; restored false', () => {
    const state = createFarm(1)
    const events = advance(state, [joinIntent(0, 'p1', 'Ann')], 10)
    expect(events).toEqual([{ type: 'playerJoined', t: 0, playerId: 'p1', name: 'Ann', restored: false }])
    expect(state.players.p1).toEqual({
      id: 'p1',
      name: 'Ann',
      inventory: Object.assign(starterSlots(), { 3: TOOLS[1], 4: TOOLS[2] }), // clearing.md rule 4.2
      selectedSlot: 0,
      energy: MAX_ENERGY,
      today: zeroTally(),
      thisSeason: zeroTally(),
      casts: 0,
      thisYear: zeroTally(),
      coat: 'own',
      x: 4500,
      y: 5500,
      facing: 'down',
      moveX: 0,
      moveY: 0, run: false,
      asleep: false,
      spawnIndex: 0,
      line: null,
    })
  })

  it('G-AC-39 later players take spawn 1, 2, 3 and a freed spawn is reused first', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'a'), joinIntent(0, 'b'), joinIntent(0, 'c'), joinIntent(0, 'd')], 10)
    expect(['a', 'b', 'c', 'd'].map((id) => playerOf(state, id).spawnIndex)).toEqual([0, 1, 2, 3])
    expect([playerOf(state, 'c').x, playerOf(state, 'c').y]).toEqual([3500, 5500])
    expect([playerOf(state, 'd').x, playerOf(state, 'd').y]).toEqual([7500, 5500])
    advance(state, [{ type: 'leave', t: 10, playerId: 'b' }, joinIntent(10, 'e')], 20)
    expect(playerOf(state, 'e').spawnIndex).toBe(1)
    expect([playerOf(state, 'e').x, playerOf(state, 'e').y]).toEqual([6500, 5500])
  })

  it('lowestFreeSpawn skips indices used by present players', () => {
    const state = makeState()
    addPlayer(state, 'a', { spawnIndex: 0 })
    addPlayer(state, 'b', { spawnIndex: 2 })
    expect(lowestFreeSpawn(state)).toBe(1)
  })

  it('G-AC-29 a claimed spawn tile is skipped for the lowest free one; spawnIndex stays', () => {
    const state = makeState()
    addPlayer(state, 'a', { spawnIndex: 0, tile: { x: 6, y: 5 } }) // stands on the tile of spawn 1
    advance(state, [joinIntent(0, 'b')], 10)
    expect(playerOf(state, 'b')).toMatchObject({ spawnIndex: 1, x: 4500, y: 5500 })
    // Asleep players claim nothing.
    const other = makeState()
    addPlayer(other, 'a', { spawnIndex: 0, tile: { x: 6, y: 5 }, asleep: true })
    addPlayer(other, 'c', { spawnIndex: 2 })
    advance(other, [joinIntent(0, 'b')], 10)
    expect(playerOf(other, 'b')).toMatchObject({ spawnIndex: 1, x: 6500, y: 5500 })
  })

  it('G-AC-40 a 5th join is farmFull and joining a present id is alreadyPresent', () => {
    const state = createFarm(1)
    advance(state, ['a', 'b', 'c', 'd'].map((id) => joinIntent(0, id)), 10)
    const events = advance(state, [joinIntent(10, 'e'), joinIntent(10, 'a')], 20)
    expect(eventsOfType(events, 'rejected').map((e) => [e.playerId, e.reason])).toEqual([
      ['e', 'farmFull'],
      ['a', 'alreadyPresent'],
    ])
    expect(events).toHaveLength(2)
    expect(Object.keys(state.players)).toHaveLength(4)
  })

  it('G-AC-40 alreadyPresent comes before farmFull', () => {
    const state = makeState()
    for (const id of ['a', 'b', 'c', 'd']) addPlayer(state, id)
    expect(validateIntent(state, joinIntent(0, 'a'))).toBe('alreadyPresent')
  })

  it('G-AC-41 leave then rejoin with record null restores inventory and energy; restored true; no second kit', () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, 'p1', 'Ann')], 10)
    const p = playerOf(state, 'p1')
    p.inventory = slotsWith({ 0: { item: 'hoe', count: 1 }, ...TOOLS, 5: { item: 'dewbulb', count: 7 } })
    p.energy = 42
    p.selectedSlot = 5
    const left = advance(state, [{ type: 'leave', t: 10, playerId: 'p1' }], 20)
    expect(left).toEqual([{ type: 'playerLeft', t: 10, playerId: 'p1' }])
    expect(state.players).toEqual({})
    expect(state.absent.p1).toEqual({
      id: 'p1',
      name: 'Ann',
      inventory: slotsWith({ 0: { item: 'hoe', count: 1 }, ...TOOLS, 5: { item: 'dewbulb', count: 7 } }),
      selectedSlot: 5,
      energy: 42,
      today: zeroTally(),
      thisSeason: zeroTally(),
      casts: 0,
      thisYear: zeroTally(),
      coat: 'own',
    })
    const back = advance(state, [joinIntent(20, 'p1', 'Annie')], 30)
    expect(back).toEqual([{ type: 'playerJoined', t: 20, playerId: 'p1', name: 'Annie', restored: true }])
    const q = playerOf(state, 'p1')
    expect(q.inventory).toEqual(slotsWith({ 0: { item: 'hoe', count: 1 }, ...TOOLS, 5: { item: 'dewbulb', count: 7 } }))
    expect([q.energy, q.selectedSlot, q.name]).toEqual([42, 5, 'Annie'])
    expect(state.absent).toEqual({})
  })

  it('AL-AC-35 a record above the farm energy is cut to it; a lower one and a new player are not raised or cut', () => {
    const state = makeState({ settings: { energy: 150 } })
    addAbsent(state, 'p2', { energy: 149 })
    const rich = addAbsent(makeState(), 'p1', { energy: 200 })
    advance(state, [joinIntent(0, 'p1', 'P', rich), joinIntent(0, 'p2'), joinIntent(0, 'p3')], 10)
    expect(['p1', 'p2', 'p3'].map((id) => playerOf(state, id).energy)).toEqual([150, 149, 150])
  })

  it('a join, a leave and a rejoin keep the rarity of every stack', () => {
    const state = makeState()
    const inventory = slotsWith({ ...TOOLS, 4: { item: 'dewbulb', count: 2, rarity: 'epic' } })
    advance(state, [joinIntent(0, 'p1', 'P', addAbsent(makeState(), 'p1', { inventory }))], 10)
    advance(state, [{ type: 'leave', t: 10, playerId: 'p1' }, joinIntent(10, 'p1')], 20)
    expect(playerOf(state, 'p1').inventory).toEqual(inventory)
  })

  it('G-AC-41 a given record wins over absent and the join name replaces the record name', () => {
    const state = makeState()
    addAbsent(state, 'p1', { energy: 10 })
    const record: PlayerRecord = {
      id: 'p1',
      name: 'Old',
      inventory: slotsWith({ ...TOOLS, 3: { item: 'sunpod', count: 4 } }),
      selectedSlot: 3,
      energy: 77,
      today: { earned: 5, tilled: 4, planted: 3, watered: 2, harvested: 1, cleared: 6, tended: 7, collected: 8, fished: 9, made: 11 },
      thisSeason: { earned: 50, tilled: 40, planted: 30, watered: 20, harvested: 10, cleared: 60, tended: 70, collected: 80, fished: 90, made: 110 },
      casts: 12,
      thisYear: { earned: 51, tilled: 41, planted: 31, watered: 21, harvested: 11, cleared: 61, tended: 71, collected: 81, fished: 91, made: 111 },
      coat: 'rust',
    }
    const events = advance(state, [joinIntent(0, 'p1', 'New', record)], 10)
    expect(events[0]).toEqual({ type: 'playerJoined', t: 0, playerId: 'p1', name: 'New', restored: true })
    const p = playerOf(state, 'p1')
    expect([p.name, p.energy, p.selectedSlot]).toEqual(['New', 77, 3])
    expect(p.inventory).toEqual(record.inventory)
    expect(p.inventory).not.toBe(record.inventory)
    expect([p.today, p.thisSeason, p.thisYear, p.coat]).toEqual([record.today, record.thisSeason, record.thisYear, record.coat])
    expect(p.today).not.toBe(record.today)
    expect(state.absent).toEqual({})
  })

  it('a leave works while asleep', () => {
    const state = makeState()
    addPlayer(state, 'p1', { asleep: true })
    addPlayer(state, 'p2')
    expect(validateIntent(state, { type: 'leave', t: 0, playerId: 'p1' })).toBeNull()
  })

  it("ids such as '__proto__' and 'constructor' are ordinary own keys", () => {
    const state = createFarm(1)
    advance(state, [joinIntent(0, '__proto__'), joinIntent(0, 'constructor')], 10)
    expect(Object.keys(state.players).sort()).toEqual(['__proto__', 'constructor'])
    expect(Object.getPrototypeOf(state.players)).toBe(Object.prototype)
    advance(state, [{ type: 'leave', t: 10, playerId: '__proto__' }], 20)
    expect(Object.keys(state.absent)).toEqual(['__proto__'])
    expect(JSON.parse(JSON.stringify(state)).absent).toHaveProperty(['__proto__'])
  })
})

describe('unknown players (rule 15.2)', () => {
  const intents: Intent[] = [
    { type: 'leave', t: 0, playerId: 'ghost' },
    { type: 'move', run: false, t: 0, playerId: 'ghost', dx: 1, dy: 0 },
    { type: 'selectSlot', t: 0, playerId: 'ghost', slot: 1 },
    { type: 'moveItem', t: 0, playerId: 'ghost', from: 0, to: 1 },
    { type: 'useItem', t: 0, playerId: 'ghost', tx: 4, ty: 6 },
    { type: 'harvest', t: 0, playerId: 'ghost', tx: 4, ty: 6 },
    { type: 'buy', t: 0, playerId: 'ghost', item: 'dewbulbSeed', count: 1 },
    { type: 'ship', t: 0, playerId: 'ghost', slot: 0, count: 1 },
    { type: 'sleep', t: 0, playerId: 'ghost' },
    { type: 'wake', t: 0, playerId: 'ghost' },
  ]
  it('G-AC-40 leave of an absent id and any intent from an unknown id is unknownPlayer', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    addAbsent(state, 'ghost')
    for (const intent of intents) expect(validateIntent(state, intent)).toBe('unknownPlayer')
  })
})

describe('selectSlot and moveItem (rules 12.4, 12.5)', () => {
  it('selectSlot sets selectedSlot and emits nothing; asleep is rejected', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    addPlayer(state, 'p2', { asleep: true })
    const events = advance(
      state,
      [
        { type: 'selectSlot', t: 0, playerId: 'p1', slot: 6 },
        { type: 'selectSlot', t: 0, playerId: 'p2', slot: 6 },
      ],
      10,
    )
    expect(playerOf(state, 'p1').selectedSlot).toBe(6)
    expect(events).toEqual([{ type: 'rejected', t: 0, playerId: 'p2', intent: 'selectSlot', reason: 'asleep' }])
  })

  it('moveItem moves a stack to an empty slot and emits nothing', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    const events = advance(state, [{ type: 'moveItem', t: 0, playerId: 'p1', from: 2, to: 10 }], 10)
    expect(events).toEqual([])
    expect(playerOf(state, 'p1').inventory).toEqual(slotsWith({ 0: { item: 'hoe', count: 1 }, 1: { item: 'wateringCan', count: 1 }, 10: { item: 'dewbulbSeed', count: 9 } }))
  })

  it('moveItem checks run in order: unknownPlayer, asleep, sameSlot, emptySlot', () => {
    const state = makeState()
    addPlayer(state, 'p1')
    addPlayer(state, 'p2', { asleep: true })
    const mi = (playerId: string, from: number, to: number): Intent => ({ type: 'moveItem', t: 0, playerId, from, to })
    expect(validateIntent(state, mi('x', 5, 5))).toBe('unknownPlayer')
    expect(validateIntent(state, mi('p2', 5, 5))).toBe('asleep')
    expect(validateIntent(state, mi('p1', 5, 5))).toBe('sameSlot')
    expect(validateIntent(state, mi('p1', 5, 6))).toBe('emptySlot')
    expect(validateIntent(state, mi('p1', 0, 6))).toBeNull()
  })
})
