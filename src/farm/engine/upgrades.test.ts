import { describe, expect, it } from 'vitest'
import { endDay } from './day-end.ts'
import { advance } from './farm.ts'
import { COUNTER_TILE } from './map.ts'
import { fromSave, toSave } from './save.ts'
import { maxEnergy } from './skills.ts'
import { addPlayer, clockMsAt, makeState, playerOf, setGold } from './test-helpers.ts'
import type { FarmState, GameEvent, UpgradeIntent, UpgradeLevel, UpgradeLine } from './types.ts'
import { applyUpgrade, checkUpgrade, upgradePrice } from './upgrades.ts'

const AT_COUNTER = { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }

function upgrade(line: UpgradeLine, level: UpgradeLevel = 2, playerId = 'p1'): UpgradeIntent {
  return { type: 'upgrade', t: 0, playerId, line, level }
}

function shopState(gold: number): FarmState {
  const state = makeState({ clockMs: clockMsAt(9, 0), time: 500, gold })
  addPlayer(state, 'p1', { tile: AT_COUNTER })
  return state
}

describe('upgrades (almanac.md rule 4.2)', () => {
  it('AL-AC-13 each of the four old lines goes 1, 2, 3 at its prices; all eight cost 10500', () => {
    const state = shopState(10500)
    const costs: Partial<Record<UpgradeLine, [number, number]>> = {
      hoe: [300, 1500],
      wateringCan: [500, 2500],
      basket: [400, 2000],
      sluice: [800, 2500],
    }
    for (const line of Object.keys(costs) as UpgradeLine[]) {
      for (const [i, cost] of (costs[line] ?? []).entries()) {
        const before = state.gold
        const events: GameEvent[] = []
        const intent = upgrade(line, (i + 2) as UpgradeLevel)
        expect(checkUpgrade(state, intent)).toBeNull()
        applyUpgrade(state, intent, events)
        expect(state.upgrades[line]).toBe(i + 2)
        expect(state.gold).toBe(before - cost)
        expect(events).toEqual([{ type: 'upgraded', t: 500, playerId: 'p1', line, level: i + 2, cost }])
      }
      expect(upgradePrice(state, line)).toBeNull()
      expect(checkUpgrade(state, upgrade(line))).toBe('maxLevel')
    }
    expect(state.gold).toBe(0)
  })

  it('AL-AC-56 the energy line goes 100, 150, 200, never over 200, and a morning starts at the new limit', () => {
    const state = shopState(5000)
    const limits = [maxEnergy(state)]
    for (const level of [2, 3] as const) {
      expect(checkUpgrade(state, upgrade('energy', level))).toBeNull()
      applyUpgrade(state, upgrade('energy', level), [])
      limits.push(maxEnergy(state))
    }
    expect([limits, state.gold]).toEqual([[100, 150, 200], 0])
    expect(checkUpgrade(state, upgrade('energy', 3))).toBe('maxLevel')
    playerOf(state, 'p1').asleep = true
    endDay(state, false, [])
    expect(playerOf(state, 'p1').energy).toBe(200)
    expect(fromSave(toSave(state))?.absent.p1?.energy).toBe(200)

    const prices = ([100, 150, 200] as const).map((energy) => {
      const other = shopState(9999)
      other.settings.energy = energy
      const before = upgradePrice(other, 'energy')
      other.upgrades.energy = 2
      return [before, upgradePrice(other, 'energy'), maxEnergy(other)]
    })
    expect(prices).toEqual([[1000, 4000, 150], [1000, null, 200], [null, null, 200]])
  })

  it('AL-AC-57 the rod line costs 800, then 3000, and needs no rod in the bag', () => {
    const state = shopState(3800)
    for (const level of [2, 3] as const) {
      expect(checkUpgrade(state, upgrade('withyRod', level))).toBeNull()
      applyUpgrade(state, upgrade('withyRod', level), [])
    }
    expect([state.gold, state.upgrades.withyRod, upgradePrice(state, 'withyRod')]).toEqual([0, 3, null])
  })

  it('AL-AC-13 refusals in order: each fix uncovers the next reason', () => {
    const state = makeState({ clockMs: clockMsAt(18, 0), gold: 0 })
    state.upgrades.hoe = 3
    expect(checkUpgrade(state, upgrade('hoe'))).toBe('unknownPlayer')
    addPlayer(state, 'p1', { asleep: true })
    expect(checkUpgrade(state, upgrade('hoe'))).toBe('asleep')
    playerOf(state, 'p1').asleep = false
    expect(checkUpgrade(state, upgrade('hoe'))).toBe('notAtShop')
    addPlayer(state, 'p1', { tile: AT_COUNTER })
    expect(checkUpgrade(state, upgrade('hoe'))).toBe('shopClosed')
    state.clockMs = clockMsAt(17, 59)
    expect(checkUpgrade(state, upgrade('hoe'))).toBe('maxLevel')
    state.upgrades.hoe = 2
    setGold(state, 1499)
    expect(checkUpgrade(state, upgrade('hoe'))).toBe('alreadyUpgraded')
    expect(checkUpgrade(state, upgrade('hoe', 3))).toBe('notEnoughGold')
    setGold(state, 1500)
    expect(checkUpgrade(state, upgrade('hoe', 3))).toBeNull()
  })

  it('AL-AC-13 two players who press the same button buy one level, at the price they saw', () => {
    const state = shopState(2000)
    addPlayer(state, 'p2', { tile: { x: AT_COUNTER.x + 1, y: AT_COUNTER.y } })
    const t = state.time
    const events = advance(state, [{ ...upgrade('hoe'), t }, { ...upgrade('hoe', 2, 'p2'), t }], t + 10)
    expect(events).toMatchObject([
      { type: 'upgraded', playerId: 'p1', level: 2, cost: 300 },
      { type: 'rejected', playerId: 'p2', intent: 'upgrade', reason: 'alreadyUpgraded' },
    ])
    expect([state.upgrades.hoe, state.gold]).toEqual([2, 1700])
  })
})
