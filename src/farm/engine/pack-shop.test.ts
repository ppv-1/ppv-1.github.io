// Buying a mystery pack (almanac.md rules 17.1, 17.4, 17.5 and the buyPack row of rule 10.1).
import { describe, expect, it } from 'vitest'
import { PACK_PRICES, TICK_MS } from './constants.ts'
import { endDay } from './day-end.ts'
import { advance, validateIntent } from './farm.ts'
import { COUNTER_TILE } from './map.ts'
import { drawSeeds } from './packs.ts'
import { fromSave, toSave } from './save.ts'
import { addPlayer, clockMsAt, cloneState, fillInventory, makeState, playerOf, setSlot } from './test-helpers.ts'
import type { FarmState, GameEvent, PackSize } from './types.ts'

const SIZES: readonly PackSize[] = [3, 5, 10]

function shop(gold = 5000, seed = 1): FarmState {
  const state = makeState({ clockMs: clockMsAt(9, 0), gold, seed })
  for (const id of ['p1', 'p2']) addPlayer(state, id, { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 } })
  return state
}

const buy = (state: FarmState, size: PackSize, playerId = 'p1'): GameEvent[] =>
  advance(state, [{ type: 'buyPack', t: state.time, playerId, size }], state.time + TICK_MS)

function seedCount(state: FarmState): number {
  return playerOf(state, 'p1').inventory.slice(3).reduce((n, s) => n + (s?.count ?? 0), 0)
}

describe('buyPack', () => {
  it('AL-AC-48 takes the gold, adds the seeds in draw order and moves the draws on, for every size', () => {
    for (const size of SIZES) {
      const state = shop(PACK_PRICES[size])
      state.packDraws = 18
      const seeds = drawSeeds(1, 18, size)
      expect(buy(state, size)).toEqual([{ type: 'packOpened', t: 0, playerId: 'p1', size, seeds, cost: PACK_PRICES[size] }])
      expect([state.gold, state.packDraws, state.packBought, seedCount(state)]).toEqual([0, 18 + size, true, size])
      for (const seed of seeds) {
        const held = playerOf(state, 'p1').inventory.find((s) => s?.item === seed)
        expect(held).toEqual({ item: seed, count: seeds.filter((s) => s === seed).length })
      }
      expect(state.rng).toBe(1)
      expect(toSave(fromSave(toSave(state)) as FarmState)).toEqual(toSave(state))
    }
  })

  it('AL-AC-48 the first pack of 3 on seed 1 is the one of rule 17.12, also after a reload', () => {
    const state = shop()
    const again = cloneState(state)
    const opened = buy(state, 3)
    expect(opened).toMatchObject([{ seeds: ['hastebloomSeed', 'mistcupSeed', 'charmwortSeed'] }])
    expect(buy(again, 3)).toEqual(opened)
  })

  it('AL-AC-48 one pack a day for the whole farm; the next morning it works again', () => {
    const state = shop()
    buy(state, 3)
    expect(buy(state, 10, 'p2')).toMatchObject([{ type: 'rejected', reason: 'packSoldOut' }])
    expect(state.packDraws).toBe(3)
    endDay(state, true, [])
    expect(state.packBought).toBe(false)
    state.clockMs = clockMsAt(9, 0)
    for (const id of ['p1', 'p2']) addPlayer(state, id, { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 } })
    expect(buy(state, 5, 'p2')).toMatchObject([{ type: 'packOpened', seeds: drawSeeds(1, 3, 5) }])
  })

  it('AL-AC-48 refuses in the order of rule 10.1 and changes nothing', () => {
    const state = shop(149)
    const p1 = playerOf(state, 'p1')
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    state.packBought = true
    state.clockMs = clockMsAt(8, 59)
    p1.x = 500
    p1.asleep = true
    const reason = (): unknown => {
      const before = JSON.stringify(state)
      const got = validateIntent(state, { type: 'buyPack', t: 0, playerId: 'p1', size: 3 })
      expect(JSON.stringify(state)).toBe(before)
      return got
    }
    expect(validateIntent(state, { type: 'buyPack', t: 0, playerId: 'ghost', size: 3 })).toBe('unknownPlayer')
    expect(reason()).toBe('asleep')
    p1.asleep = false
    expect(reason()).toBe('notAtShop')
    p1.x = playerOf(state, 'p2').x
    expect(reason()).toBe('shopClosed')
    state.clockMs = clockMsAt(9, 0)
    expect(reason()).toBe('packSoldOut')
    state.packBought = false
    expect(reason()).toBe('notEnoughGold')
    state.gold = 150
    expect(reason()).toBe('inventoryFull')
    const control = cloneState(state)
    buy(state, 3)
    advance(control, [], control.time + TICK_MS)
    expect(state).toEqual(control)
  })

  it('the answer before buying never depends on the draw, and whatever is drawn then fits', () => {
    for (const size of SIZES) {
      for (let free = 0; free <= 7; free++) {
        for (const held of [0, 1, 90]) {
          const answers = new Set<unknown>()
          for (let seed = 1; seed <= 30; seed++) {
            const state = shop(5000, seed)
            fillInventory(state, 'p1', { item: 'hoe', count: 1 })
            for (let i = 0; i < free; i++) setSlot(state, 'p1', 23 - i, null)
            if (held > 0) setSlot(state, 'p1', 3, { item: 'mistcupSeed', count: held })
            const answer = validateIntent(state, { type: 'buyPack', t: 0, playerId: 'p1', size })
            answers.add(answer)
            if (answer !== null) continue
            const count = (s: FarmState): number => playerOf(s, 'p1').inventory.reduce((n, x) => n + (x?.count ?? 0), 0)
            const before = count(state)
            buy(state, size)
            expect(count(state)).toBe(before + size)
          }
          expect(answers.size).toBe(1)
          if (free >= size) expect([...answers]).toEqual([null])
        }
      }
    }
  })
})
