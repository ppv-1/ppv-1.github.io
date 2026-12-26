// almanac.md rules 4.3 to 4.6: which tiles a wide tool changes, in which order, and what they cost.
import { describe, expect, it } from 'vitest'
import { ENERGY_HARVEST, ENERGY_HOE, ENERGY_WATER, MAX_STACK, SWATH_MAX_ENERGY, SWATH_WIDTH } from './constants.ts'
import { advance, canUseItem, validateIntent } from './farm.ts'
import { plotAt, tileIndex } from './map.ts'
import { nextInt } from './rng.ts'
import { actionTiles, harvestTiles, useItemTiles } from './swath.ts'
import { addPlayer, cloneState, fillInventory, makeState, playerOf, setCrop, setEnergy, setPlot, setSlot } from './test-helpers.ts'
import type { Facing, FarmState, GameEvent, TileXY, UpgradeLevel, UpgradeLine } from './types.ts'

const HOME: TileXY = { x: 10, y: 10 } // soil, surrounded by soil
const HOE_SLOT = 0
const CAN_SLOT = 1
const SEED_SLOT = 2
const LEVELS: readonly UpgradeLevel[] = [1, 2, 3]

function farmWith(line: UpgradeLine, level: UpgradeLevel, facing: Facing = 'down', tile = HOME): FarmState {
  const state = makeState({ settings: { overgrowth: 'off' } }) // a wide hoe skips overgrown tiles (clearing.md rule 3.9)
  state.upgrades[line] = level
  addPlayer(state, 'p1', { tile, facing, selectedSlot: line === 'wateringCan' ? CAN_SLOT : HOE_SLOT })
  return state
}

function act(state: FarmState, type: 'useItem' | 'harvest', tx: number, ty: number): GameEvent[] {
  return advance(state, [{ type, t: state.time, playerId: 'p1', tx, ty }], state.time + 10)
}

function xy(tiles: readonly TileXY[]): number[][] {
  return tiles.map((t) => [t.x, t.y])
}

/** The tiles of the events in order; `types` guards against any other event. */
function eventTiles(events: readonly GameEvent[], ...types: GameEvent['type'][]): number[][] {
  return events.map((e) => {
    expect(types).toContain(e.type)
    return 'tx' in e ? [e.tx, e.ty] : []
  })
}

/** Makes the 5 tiles across (10,11) ready for a line's action. */
function prepareRow(state: FarmState, line: UpgradeLine, n = 5): void {
  for (const x of [10, 9, 11, 8, 12].slice(0, n)) {
    if (line === 'wateringCan') setPlot(state, x, 11)
    if (line === 'basket') setCrop(state, x, 11, { kind: 'dewbulb', days: 3 })
  }
}

describe('swath order and width (AL-AC-10)', () => {
  const across: Record<Facing, { target: TileXY; order: number[][] }> = {
    down: { target: { x: 10, y: 11 }, order: [[10, 11], [9, 11], [11, 11], [8, 11], [12, 11]] },
    up: { target: { x: 10, y: 9 }, order: [[10, 9], [9, 9], [11, 9], [8, 9], [12, 9]] },
    left: { target: { x: 9, y: 10 }, order: [[9, 10], [9, 9], [9, 11], [9, 8], [9, 12]] },
    right: { target: { x: 11, y: 10 }, order: [[11, 10], [11, 9], [11, 11], [11, 8], [11, 12]] },
  }
  for (const facing of Object.keys(across) as Facing[]) {
    it(`AL-AC-10 facing ${facing}: every line and level, one event per tile in swath order`, () => {
      const { target, order } = across[facing]
      for (const line of ['hoe', 'wateringCan', 'basket'] as const) {
        for (const level of LEVELS) {
          const state = farmWith(line, level, facing)
          for (const [x = 0, y = 0] of order) {
            if (line === 'wateringCan') setPlot(state, x, y)
            if (line === 'basket') setCrop(state, x, y, { kind: 'dewbulb', days: 3 })
          }
          const want = order.slice(0, SWATH_WIDTH[level - 1])
          const before = cloneState(state)
          expect(xy(actionTiles(state, 'p1', target.x, target.y))).toEqual(want)
          expect(state).toEqual(before)
          const events = act(state, line === 'basket' ? 'harvest' : 'useItem', target.x, target.y)
          expect(eventTiles(events, line === 'hoe' ? 'tilled' : line === 'wateringCan' ? 'watered' : 'harvested')).toEqual(want)
        }
      }
    })
  }

  it('AL-AC-10 paths, plots and channels beside the target are skipped', () => {
    // Column 20 is path, so from (18,10) facing down the right-hand side runs into it.
    const state = farmWith('hoe', 3, 'down', { x: 18, y: 10 })
    setPlot(state, 17, 11)
    state.channels = [tileIndex(19, 11)]
    expect(xy(actionTiles(state, 'p1', 18, 11))).toEqual([[18, 11], [16, 11]])
    expect(eventTiles(act(state, 'useItem', 18, 11), 'tilled')).toEqual([[18, 11], [16, 11]])
    expect(plotAt(state, 19, 11)).toBeNull()
  })

  it('AL-AC-10 a tile off the map is skipped and never wraps to another row', () => {
    const state = farmWith('basket', 3, 'down', { x: 1, y: 10 })
    for (const [x, y] of [[0, 11], [1, 11], [39, 10], [2, 11], [3, 11]] as const) setCrop(state, x, y, { kind: 'dewbulb', days: 3 })
    expect(xy(actionTiles(state, 'p1', 1, 11))).toEqual([[1, 11], [0, 11], [2, 11], [3, 11]])
  })

  it('AL-AC-10 an invalid target refuses the whole action, with the reason for the target alone', () => {
    const state = farmWith('hoe', 3)
    setPlot(state, 10, 11)
    expect(canUseItem(state, 'p1', 10, 11)).toBe('notTillable')
    expect(actionTiles(state, 'p1', 10, 11)).toEqual([])
    expect(act(state, 'useItem', 10, 11)).toMatchObject([{ type: 'rejected', reason: 'notTillable' }])
    expect(Object.keys(state.plots)).toHaveLength(1)
    expect(actionTiles(state, 'p1', 10, 12)).toEqual([]) // out of reach
    expect(actionTiles(state, 'ghost', 10, 9)).toEqual([])
    playerOf(state, 'p1').asleep = true
    expect(actionTiles(state, 'p1', 10, 9)).toEqual([])
  })

  it('a wide hoe tills and clears in one action', () => {
    const state = farmWith('hoe', 2)
    setCrop(state, 9, 11, { kind: 'sunpod', withered: true })
    expect(act(state, 'useItem', 10, 11).map((e) => e.type)).toEqual(['tilled', 'cleared', 'tilled'])
  })

  it('a seed stays on the target at every level', () => {
    const state = farmWith('hoe', 3)
    state.upgrades = { hoe: 3, wateringCan: 3, basket: 3, sluice: 3, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 }
    prepareRow(state, 'wateringCan')
    playerOf(state, 'p1').selectedSlot = SEED_SLOT
    expect(xy(actionTiles(state, 'p1', 10, 11))).toEqual([[10, 11]])
    expect(eventTiles(act(state, 'useItem', 10, 11), 'planted')).toEqual([[10, 11]])
  })

  it('actionTiles shows the harvest while the target can be harvested, else the selected item', () => {
    const state = farmWith('basket', 2)
    playerOf(state, 'p1').selectedSlot = CAN_SLOT
    prepareRow(state, 'basket', 2)
    expect(xy(actionTiles(state, 'p1', 10, 11))).toEqual([[10, 11], [9, 11]])
    expect(xy(harvestTiles(state, 'p1', 10, 11))).toEqual([[10, 11], [9, 11]])
    expect(xy(useItemTiles(state, 'p1', 10, 11))).toEqual([[10, 11]])
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    expect(xy(actionTiles(state, 'p1', 10, 11))).toEqual([[10, 11]]) // no room: the level 1 can
  })
})

describe('swath energy (AL-AC-11)', () => {
  it('AL-AC-11 a level 2 can on 1, 2 and 3 dry plots costs 2, 4 and 4', () => {
    for (const [n, cost] of [[1, 2], [2, 4], [3, 4]] as const) {
      const state = farmWith('wateringCan', 2)
      prepareRow(state, 'wateringCan', n)
      expect(act(state, 'useItem', 10, 11)).toHaveLength(n)
      expect(playerOf(state, 'p1').energy).toBe(100 - cost)
    }
  })

  it('AL-AC-11 with 2 energy left a level 2 can waters only the target', () => {
    const state = farmWith('wateringCan', 2)
    prepareRow(state, 'wateringCan')
    setEnergy(state, 'p1', 2)
    expect(xy(actionTiles(state, 'p1', 10, 11))).toEqual([[10, 11]])
    expect(eventTiles(act(state, 'useItem', 10, 11), 'watered')).toEqual([[10, 11]])
    expect(playerOf(state, 'p1').energy).toBe(0)
  })

  it('AL-AC-11 for every line, level, n and energy: the most tiles it can pay for, never above the cost at a lower level', () => {
    // Written out, so a wrong formula cannot agree with itself: the cost of 1 to 5 tiles at level 3.
    const costs = { hoe: [4, 8, 8, 10, 10], wateringCan: [2, 4, 4, 5, 5], basket: [1, 2, 2, 3, 3] }
    const base = { hoe: ENERGY_HOE, wateringCan: ENERGY_WATER, basket: ENERGY_HARVEST }
    for (const line of ['hoe', 'wateringCan', 'basket'] as const) {
      const type = line === 'basket' ? 'harvest' : 'useItem'
      for (const level of LEVELS) {
        const width = SWATH_WIDTH[level - 1] ?? 0
        const costOf = (n: number): number => costs[line][n - 1] ?? 0
        expect(costOf(width)).toBe(SWATH_MAX_ENERGY[line][level - 1])
        for (let energy = 0; energy <= 12; energy++) {
          const state = farmWith(line, level)
          prepareRow(state, line)
          setEnergy(state, 'p1', energy)
          let n = width
          while (n > 0 && costOf(n) > energy) n--
          const reason = validateIntent(state, { type, t: 0, playerId: 'p1', tx: 10, ty: 11 })
          expect(reason).toBe(n === 0 ? 'noEnergy' : null)
          expect(actionTiles(state, 'p1', 10, 11)).toHaveLength(n)
          const events = act(state, type, 10, 11)
          expect(events.filter((e) => e.type !== 'rejected')).toHaveLength(n)
          const spent = energy - playerOf(state, 'p1').energy
          expect(spent).toBe(costOf(n))
          expect(spent).toBeLessThanOrEqual(n * base[line])
          for (const lower of LEVELS.filter((l) => l < level && n > 0 && (SWATH_WIDTH[l - 1] ?? 0) >= n)) {
            const old = farmWith(line, lower)
            prepareRow(old, line, n)
            act(old, type, 10, 11)
            expect(spent).toBeLessThanOrEqual(100 - playerOf(old, 'p1').energy)
          }
        }
      }
    }
  })
})

describe('wide harvest (AL-AC-12)', () => {
  /** No free slot, and room for `room` more dewbulbs. */
  function fullBag(state: FarmState, room: number): void {
    setSlot(state, 'p1', 5, { item: 'dewbulb', count: MAX_STACK - room })
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
  }

  it('AL-AC-12 room for one item takes the target only, draws once and costs 1', () => {
    const state = farmWith('basket', 3)
    prepareRow(state, 'basket')
    fullBag(state, 1)
    const rng = { rng: state.rng }
    nextInt(rng, 100)
    expect(xy(actionTiles(state, 'p1', 10, 11))).toEqual([[10, 11]])
    expect(eventTiles(act(state, 'harvest', 10, 11), 'harvested')).toEqual([[10, 11]])
    expect(state.rng).toBe(rng.rng)
    expect(playerOf(state, 'p1').energy).toBe(100 - ENERGY_HARVEST)
    expect(playerOf(state, 'p1').inventory[5]?.count).toBe(MAX_STACK)
  })

  it('a side tile that does not fit is skipped, makes no draw and is not paid for; a later one that fits is taken', () => {
    const state = farmWith('basket', 3)
    prepareRow(state, 'basket')
    setCrop(state, 9, 11, { kind: 'sunpod', days: 4 })
    fullBag(state, 50)
    setEnergy(state, 'p1', 2) // pays for three tiles (rule 4.4): the sunpod must not use one up
    const rng = { rng: state.rng }
    nextInt(rng, 100)
    nextInt(rng, 100)
    nextInt(rng, 100)
    const events = act(state, 'harvest', 10, 11)
    expect(eventTiles(events, 'harvested')).toEqual([[10, 11], [11, 11], [8, 11]])
    expect(state.rng).toBe(rng.rng)
    expect(playerOf(state, 'p1').energy).toBe(0)
    expect(plotAt(state, 9, 11)?.crop).toEqual({ kind: 'sunpod', days: 4, withered: false })
  })

  it('inventoryFull only when the target does not fit, even if a side tile would', () => {
    const state = farmWith('basket', 3)
    prepareRow(state, 'basket')
    setCrop(state, 10, 11, { kind: 'sunpod', days: 4 })
    fullBag(state, 50)
    expect(act(state, 'harvest', 10, 11)).toMatchObject([{ type: 'rejected', reason: 'inventoryFull' }])
  })

  it('one bonus draw per tile in swath order, and the bonus counts towards a full bag (seed 1 draws 62, 0, 52)', () => {
    const state = farmWith('basket', 2)
    prepareRow(state, 'basket')
    expect(act(state, 'harvest', 10, 11).map((e) => e.type === 'harvested' && [e.tx, e.count, e.bonus])).toEqual([
      [10, 1, false],
      [9, 2, true],
      [11, 1, false],
    ])
    const tight = farmWith('basket', 2)
    prepareRow(tight, 'basket')
    fullBag(tight, 3)
    expect(xy(actionTiles(tight, 'p1', 10, 11))).toEqual([[10, 11], [9, 11]])
    expect(eventTiles(act(tight, 'harvest', 10, 11), 'harvested')).toEqual([[10, 11], [9, 11]])
    expect(playerOf(tight, 'p1').inventory[5]?.count).toBe(MAX_STACK)
  })
})
