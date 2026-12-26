import { describe, expect, it } from 'vitest'
import { applyHarvest, applyUseItem, checkHarvest, checkUseItem, useItemCost } from './actions.ts'
import {
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  MAP_W,
  MAX_STACK,
  STARTER_SEED_COUNT,
} from './constants.ts'
import { advance, createFarm } from './farm.ts'
import {
  addPlayer,
  cloneState,
  eventsOfType,
  fillInventory,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setEnergy,
  setPlot,
  setSelectedSlot,
  setSlot,
} from './test-helpers.ts'
import type { FarmState, GameEvent, HarvestIntent, RejectReason, TileXY, UseItemIntent } from './types.ts'

const HOME: TileXY = { x: 10, y: 10 } // soil, surrounded by soil
const HOE_SLOT = 0
const CAN_SLOT = 1
const SEED_SLOT = 2

function key(x: number, y: number): string {
  return String(y * MAP_W + x)
}

function use(tx: number, ty: number, playerId = 'p1'): UseItemIntent {
  return { type: 'useItem', t: 0, playerId, tx, ty }
}

function harvest(tx: number, ty: number, playerId = 'p1'): HarvestIntent {
  return { type: 'harvest', t: 0, playerId, tx, ty }
}

/** Runs a useItem like the dispatcher: check, then apply when it passed. Returns the reason and the events. */
function doUse(state: FarmState, intent: UseItemIntent): { reason: RejectReason | null; events: GameEvent[] } {
  const events: GameEvent[] = []
  const reason = checkUseItem(state, intent)
  if (reason === null) applyUseItem(state, intent, events)
  return { reason, events }
}

function doHarvest(state: FarmState, intent: HarvestIntent): { reason: RejectReason | null; events: GameEvent[] } {
  const events: GameEvent[] = []
  const reason = checkHarvest(state, intent)
  if (reason === null) applyHarvest(state, intent, events)
  return { reason, events }
}

/** A farm with p1 standing on HOME holding the starter kit, `slot` selected. */
function farmWith(slot = HOE_SLOT, options: { seed?: number } = {}): FarmState {
  const state = makeState(options)
  addPlayer(state, 'p1', { tile: HOME, selectedSlot: slot })
  return state
}

describe('useItemCost', () => {
  it('gives the named constants and null for produce', () => {
    expect(useItemCost('hoe')).toBe(ENERGY_HOE)
    expect(useItemCost('wateringCan')).toBe(ENERGY_WATER)
    expect(useItemCost('dewbulbSeed')).toBe(ENERGY_PLANT)
    expect(useItemCost('snowknotSeed')).toBe(ENERGY_PLANT)
    expect(useItemCost('dewbulb')).toBeNull()
  })
})

describe('hoe (G-AC-17)', () => {
  it('G-AC-17 hoe on soil makes an empty unwatered plot, costs 4 and emits tilled', () => {
    const state = farmWith(HOE_SLOT)
    const { reason, events } = doUse(state, use(11, 10))
    expect(reason).toBeNull()
    expect(state.plots[key(11, 10)]).toEqual({ watered: false, crop: null })
    expect(playerOf(state, 'p1').energy).toBe(100 - ENERGY_HOE)
    expect(events).toEqual([{ type: 'tilled', t: 0, playerId: 'p1', tx: 11, ty: 10 }])
  })

  it('G-AC-17 hoe on path, water, a tilled empty plot or a live crop is notTillable', () => {
    const onPath = makeState()
    addPlayer(onPath, 'p1', { tile: { x: 10, y: 6 } })
    expect(checkUseItem(onPath, use(10, 5))).toBe('notTillable')

    const byPond = makeState()
    addPlayer(byPond, 'p1', { tile: { x: 29, y: 4 } })
    expect(checkUseItem(byPond, use(30, 3))).toBe('notTillable')

    const state = farmWith(HOE_SLOT)
    setPlot(state, 11, 10)
    expect(checkUseItem(state, use(11, 10))).toBe('notTillable')
    setCrop(state, 9, 10, { kind: 'dewbulb', days: 1 })
    expect(checkUseItem(state, use(9, 10))).toBe('notTillable')
    setCrop(state, 9, 9, { kind: 'dewbulb', days: 3 })
    expect(checkUseItem(state, use(9, 9))).toBe('notTillable')
  })

  it('G-AC-17 hoe on a withered crop emits cleared and leaves the plot tilled', () => {
    const state = farmWith(HOE_SLOT)
    setCrop(state, 11, 11, { kind: 'sunpod', days: 2, withered: true }, true)
    const { reason, events } = doUse(state, use(11, 11))
    expect(reason).toBeNull()
    expect(state.plots[key(11, 11)]).toEqual({ watered: true, crop: null })
    expect(events).toEqual([{ type: 'cleared', t: 0, playerId: 'p1', tx: 11, ty: 11, crop: 'sunpod' }])
    expect(playerOf(state, 'p1').energy).toBe(100 - ENERGY_HOE)
  })

  it('events carry t = state.time', () => {
    const state = farmWith(HOE_SLOT)
    state.time = 1230
    expect(doUse(state, use(10, 10)).events[0]?.t).toBe(1230)
  })
})

describe('watering can (G-AC-18)', () => {
  it('G-AC-18 can on an untilled tile is notTilled', () => {
    expect(checkUseItem(farmWith(CAN_SLOT), use(10, 11))).toBe('notTilled')
  })

  it('G-AC-18 can on a plot sets watered and costs 2; again the same day is alreadyWatered', () => {
    const state = farmWith(CAN_SLOT)
    setCrop(state, 10, 11, { kind: 'dewbulb' })
    const { reason, events } = doUse(state, use(10, 11))
    expect(reason).toBeNull()
    expect(state.plots[key(10, 11)]?.watered).toBe(true)
    expect(state.plots[key(10, 11)]?.crop).toEqual({ kind: 'dewbulb', days: 0, withered: false })
    expect(playerOf(state, 'p1').energy).toBe(100 - ENERGY_WATER)
    expect(events).toEqual([{ type: 'watered', t: 0, playerId: 'p1', tx: 10, ty: 11 }])
    expect(checkUseItem(state, use(10, 11))).toBe('alreadyWatered')
  })

  it('G-AC-18 can works on an empty tilled plot too', () => {
    const state = farmWith(CAN_SLOT)
    setPlot(state, 10, 11)
    expect(doUse(state, use(10, 11)).reason).toBeNull()
    expect(state.plots[key(10, 11)]).toEqual({ watered: true, crop: null })
  })
})

describe('seeds (G-AC-19)', () => {
  it('G-AC-19 seed on an empty plot plants it at days 0, seed count - 1, cost 1', () => {
    const state = farmWith(SEED_SLOT)
    setPlot(state, 9, 9)
    const { reason, events } = doUse(state, use(9, 9))
    expect(reason).toBeNull()
    expect(state.plots[key(9, 9)]).toEqual({ watered: false, crop: { kind: 'dewbulb', days: 0, withered: false } })
    const p = playerOf(state, 'p1')
    expect(p.inventory[SEED_SLOT]).toEqual({ item: 'dewbulbSeed', count: STARTER_SEED_COUNT - 1 })
    expect(p.energy).toBe(100 - ENERGY_PLANT)
    expect(events).toEqual([{ type: 'planted', t: 0, playerId: 'p1', tx: 9, ty: 9, crop: 'dewbulb' }])
  })

  it('G-AC-19 the last seed leaves the slot null', () => {
    const state = farmWith(SEED_SLOT)
    setSlot(state, 'p1', SEED_SLOT, { item: 'sunpodSeed', count: 1 })
    setPlot(state, 9, 9)
    expect(doUse(state, use(9, 9)).reason).toBeNull()
    expect(playerOf(state, 'p1').inventory[SEED_SLOT]).toBeNull()
    expect(state.plots[key(9, 9)]?.crop?.kind).toBe('sunpod')
  })

  it('G-AC-19 seed on a planted plot is occupied, out of season outOfSeason, on untilled soil notTilled', () => {
    const state = farmWith(SEED_SLOT)
    setCrop(state, 9, 9, { kind: 'dewbulb' })
    expect(checkUseItem(state, use(9, 9))).toBe('occupied')
    setCrop(state, 9, 10, { kind: 'dewbulb', withered: true })
    expect(checkUseItem(state, use(9, 10))).toBe('occupied')
    setPlot(state, 11, 9)
    setSlot(state, 'p1', SEED_SLOT, { item: 'flarecurlSeed', count: 3 })
    expect(checkUseItem(state, use(11, 9))).toBe('outOfSeason')
    expect(checkUseItem(state, use(11, 11))).toBe('notTilled')
  })

  it('G-AC-19 a seed in season plants in that season', () => {
    const state = makeState({ season: 'winter' })
    addPlayer(state, 'p1', { tile: HOME, selectedSlot: SEED_SLOT })
    setSlot(state, 'p1', SEED_SLOT, { item: 'snowknotSeed', count: 2 })
    setPlot(state, 10, 9)
    expect(doUse(state, use(10, 9)).reason).toBeNull()
    setSlot(state, 'p1', SEED_SLOT, { item: 'dewbulbSeed', count: 2 })
    setPlot(state, 11, 9)
    expect(checkUseItem(state, use(11, 9))).toBe('outOfSeason')
  })
})

describe('harvest (G-AC-20, G-AC-21, G-AC-22)', () => {
  it('G-AC-20 harvest of a ripe dewbulb removes the crop, adds produce and costs 1', () => {
    const state = farmWith(HOE_SLOT, { seed: 0 }) // seed 0: first nextInt(100) is 26, no bonus
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 }, true)
    const { reason, events } = doHarvest(state, harvest(11, 10))
    expect(reason).toBeNull()
    expect(state.plots[key(11, 10)]).toEqual({ watered: true, crop: null })
    const p = playerOf(state, 'p1')
    expect(p.inventory[3]).toEqual({ item: 'dewbulb', count: 1 })
    expect(p.energy).toBe(100 - ENERGY_HARVEST)
    expect(events).toEqual([
      { type: 'harvested', t: 0, playerId: 'p1', tx: 11, ty: 10, crop: 'dewbulb', count: 1, bonus: false, regrows: false, seedBack: false },
    ])
  })

  it('G-AC-20 an unripe, empty, untilled or withered target is nothingToHarvest', () => {
    const state = farmWith()
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 2 })
    expect(checkHarvest(state, harvest(11, 10))).toBe('nothingToHarvest')
    setPlot(state, 11, 11)
    expect(checkHarvest(state, harvest(11, 11))).toBe('nothingToHarvest')
    expect(checkHarvest(state, harvest(9, 9))).toBe('nothingToHarvest')
    setCrop(state, 9, 10, { kind: 'dewbulb', days: 3, withered: true })
    expect(checkHarvest(state, harvest(9, 10))).toBe('nothingToHarvest')
  })

  it('G-AC-20 a ripe sunpod stays with days 2 and regrows true', () => {
    const state = farmWith(HOE_SLOT, { seed: 0 })
    setCrop(state, 9, 11, { kind: 'sunpod', days: 4 })
    const { reason, events } = doHarvest(state, harvest(9, 11))
    expect(reason).toBeNull()
    expect(state.plots[key(9, 11)]?.crop).toEqual({ kind: 'sunpod', days: 2, withered: false })
    expect(eventsOfType(events, 'harvested')[0]?.regrows).toBe(true)
    expect(checkHarvest(state, harvest(9, 11))).toBe('nothingToHarvest')
  })

  it('G-AC-21 harvest with a full inventory is inventoryFull and leaves rng, plot and energy unchanged', () => {
    const state = farmWith()
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    const before = cloneState(state)
    expect(checkHarvest(state, harvest(11, 10))).toBe('inventoryFull')
    expect(state).toEqual(before)
  })

  it('G-AC-21 a full inventory with room in a same-item stack still harvests', () => {
    const state = farmWith(HOE_SLOT, { seed: 0 })
    setSlot(state, 'p1', 5, { item: 'dewbulb', count: MAX_STACK - 1 })
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    expect(doHarvest(state, harvest(11, 10)).reason).toBeNull()
    expect(playerOf(state, 'p1').inventory[5]).toEqual({ item: 'dewbulb', count: MAX_STACK })
  })

  it('G-AC-22 seed 1: the first harvest gives 1, the second 2 with bonus (nextInt 62 then 0)', () => {
    const state = farmWith(HOE_SLOT, { seed: 1 })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    setCrop(state, 11, 11, { kind: 'dewbulb', days: 3 })
    const first = eventsOfType(doHarvest(state, harvest(11, 10)).events, 'harvested')[0]
    const second = eventsOfType(doHarvest(state, harvest(11, 11)).events, 'harvested')[0]
    expect([first?.count, first?.bonus]).toEqual([1, false])
    expect([second?.count, second?.bonus]).toEqual([2, true])
    expect(playerOf(state, 'p1').inventory[3]).toEqual({ item: 'dewbulb', count: 3 })
  })

  it('G-AC-22 a bonus that does not fit is dropped and reported false (the draw still happens)', () => {
    const state = farmWith(HOE_SLOT, { seed: 1 })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    setCrop(state, 11, 11, { kind: 'dewbulb', days: 3 })
    doHarvest(state, harvest(11, 10)) // draws 62, adds dewbulb x1 to slot 3
    setSlot(state, 'p1', 3, { item: 'dewbulb', count: MAX_STACK - 1 })
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    const rngBefore = state.rng
    const ev = eventsOfType(doHarvest(state, harvest(11, 11)).events, 'harvested')[0]
    expect([ev?.count, ev?.bonus]).toEqual([1, false])
    expect(state.rng).not.toBe(rngBefore)
    expect(playerOf(state, 'p1').inventory[3]).toEqual({ item: 'dewbulb', count: MAX_STACK })
  })

  it('a rejected harvest never draws the RNG', () => {
    const state = farmWith()
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    setEnergy(state, 'p1', 0)
    const before = cloneState(state)
    expect(checkHarvest(state, harvest(11, 10))).toBe('noEnergy')
    expect(state).toEqual(before)
  })
})

describe('energy (G-AC-23)', () => {
  const cases: { name: string; slot: number; cost: number; prepare: (s: FarmState) => void; act: 'use' | 'harvest' }[] = [
    { name: 'hoe', slot: HOE_SLOT, cost: ENERGY_HOE, prepare: () => undefined, act: 'use' },
    { name: 'can', slot: CAN_SLOT, cost: ENERGY_WATER, prepare: (s) => void setPlot(s, 11, 10), act: 'use' },
    { name: 'seed', slot: SEED_SLOT, cost: ENERGY_PLANT, prepare: (s) => void setPlot(s, 11, 10), act: 'use' },
    {
      name: 'harvest',
      slot: HOE_SLOT,
      cost: ENERGY_HARVEST,
      prepare: (s) => void setCrop(s, 11, 10, { kind: 'dewbulb', days: 3 }),
      act: 'harvest',
    },
  ]
  for (const c of cases) {
    it(`G-AC-23 ${c.name}: one below the cost is noEnergy and changes nothing; equal succeeds to 0`, () => {
      const low = farmWith(c.slot)
      c.prepare(low)
      setEnergy(low, 'p1', c.cost - 1)
      const before = cloneState(low)
      const r = c.act === 'use' ? doUse(low, use(11, 10)) : doHarvest(low, harvest(11, 10))
      expect(r.reason).toBe('noEnergy')
      expect(r.events).toEqual([])
      expect(low).toEqual(before)

      const exact = farmWith(c.slot)
      c.prepare(exact)
      setEnergy(exact, 'p1', c.cost)
      const ok = c.act === 'use' ? doUse(exact, use(11, 10)) : doHarvest(exact, harvest(11, 10))
      expect(ok.reason).toBeNull()
      expect(playerOf(exact, 'p1').energy).toBe(0)
    })
  }

  it('G-AC-23 noEnergy comes after the target checks', () => {
    const state = farmWith(HOE_SLOT)
    setEnergy(state, 'p1', 0)
    setPlot(state, 11, 10)
    expect(checkUseItem(state, use(11, 10))).toBe('notTillable')
    expect(checkUseItem(state, use(10, 10))).toBe('noEnergy')
  })
})

describe('check order, reach and selection (G-AC-25, G-AC-38)', () => {
  it('unknownPlayer and asleep come first', () => {
    const state = farmWith()
    expect(checkUseItem(state, use(50, 50, 'nobody'))).toBe('unknownPlayer')
    expect(checkHarvest(state, harvest(10, 10, 'nobody'))).toBe('unknownPlayer')
    expect(checkUseItem(state, use(10, 10, 'constructor'))).toBe('unknownPlayer')
    playerOf(state, 'p1').asleep = true
    expect(checkUseItem(state, use(20, 20))).toBe('asleep')
    expect(checkHarvest(state, harvest(20, 20))).toBe('asleep')
  })

  it('G-AC-25 a tile action at Chebyshev distance 2 is outOfReach, before noItem', () => {
    const state = farmWith()
    expect(checkUseItem(state, use(12, 10))).toBe('outOfReach')
    expect(checkUseItem(state, use(8, 12))).toBe('outOfReach')
    expect(checkHarvest(state, harvest(10, 8))).toBe('outOfReach')
    setSlot(state, 'p1', HOE_SLOT, null)
    expect(checkUseItem(state, use(12, 12))).toBe('outOfReach')
  })

  it('G-AC-25 all 9 tiles in reach accept a hoe when they are soil', () => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const state = farmWith(HOE_SLOT)
        expect(doUse(state, use(HOME.x + dx, HOME.y + dy)).reason).toBeNull()
        expect(state.plots[key(HOME.x + dx, HOME.y + dy)]).toEqual({ watered: false, crop: null })
      }
    }
  })

  it('G-AC-25 reach is measured from the feet tile, not the tile centre', () => {
    const state = farmWith()
    const p = playerOf(state, 'p1')
    p.x = HOME.x * 1000 + 999 // still tile 10
    expect(checkUseItem(state, use(11, 10))).toBeNull()
    p.x = HOME.x * 1000 + 1000 // tile 11
    expect(checkUseItem(state, use(12, 10))).toBeNull()
    expect(checkUseItem(state, use(9, 10))).toBe('outOfReach')
  })

  it('G-AC-38 the selected slot picks the item; empty is noItem; produce is notUsable', () => {
    const state = farmWith(HOE_SLOT)
    setPlot(state, 11, 10)
    expect(checkUseItem(state, use(11, 10))).toBe('notTillable')
    setSelectedSlot(state, 'p1', CAN_SLOT)
    expect(checkUseItem(state, use(11, 10))).toBeNull()
    setSelectedSlot(state, 'p1', 5)
    expect(checkUseItem(state, use(11, 10))).toBe('noItem')
    setSlot(state, 'p1', 5, { item: 'dewbulb', count: 4 })
    expect(checkUseItem(state, use(11, 10))).toBe('notUsable')
    setEnergy(state, 'p1', 0)
    expect(checkUseItem(state, use(11, 10))).toBe('notUsable')
  })

  it('check reads only', () => {
    const state = farmWith(SEED_SLOT)
    setPlot(state, 11, 10)
    const before = cloneState(state)
    expect(checkUseItem(state, use(11, 10))).toBeNull()
    expect(state).toEqual(before)
  })
})

describe('through advance', () => {
  /** Solo farm: createFarm(seed) plus a join of 'p1' at t 0; p1 stands on spawn 0 (4,5). */
  function solo(seed: number): FarmState {
    const state = createFarm(seed)
    advance(state, [joinIntent(0, 'p1')], 10)
    return state
  }

  it('G-AC-22 seed 1 solo farm: first harvest count 1, second count 2 with bonus', () => {
    const state = solo(1)
    setCrop(state, 4, 6, { kind: 'dewbulb', days: 3 })
    setCrop(state, 5, 6, { kind: 'dewbulb', days: 3 })
    const events = advance(state, [harvest(4, 6), harvest(5, 6)].map((h, i) => ({ ...h, t: 10 + i })), 30)
    const got = eventsOfType(events, 'harvested').map((e) => [e.count, e.bonus])
    expect(got).toEqual([
      [1, false],
      [2, true],
    ])
  })

  it('G-AC-38 selectSlot sets the slot used by useItem', () => {
    const state = solo(1)
    setPlot(state, 4, 6)
    const events = advance(
      state,
      [
        { type: 'selectSlot', t: 10, playerId: 'p1', slot: CAN_SLOT },
        { type: 'useItem', t: 10, playerId: 'p1', tx: 4, ty: 6 },
        { type: 'selectSlot', t: 10, playerId: 'p1', slot: 6 },
        { type: 'useItem', t: 10, playerId: 'p1', tx: 4, ty: 6 },
      ],
      20,
    )
    expect(eventsOfType(events, 'watered')).toHaveLength(1)
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['noItem'])
  })

  it('G-AC-21 an inventoryFull harvest emits one rejected and leaves rng unchanged', () => {
    const state = solo(1)
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    setCrop(state, 4, 6, { kind: 'dewbulb', days: 3 })
    const rng = state.rng
    const events = advance(state, [harvest(4, 6)].map((h) => ({ ...h, t: 10 })), 20)
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['inventoryFull'])
    expect(state.rng).toBe(rng)
    expect(state.plots[key(4, 6)]?.crop?.days).toBe(3)
  })
})

describe('weather in actions (AL-AC-2, 3, 4)', () => {
  // Seed 1: spring 1 clear, spring 3 rain, summer 2 bright (almanac.md rule 2.4).
  const bonusAt = (date: { season: 'spring' | 'summer'; day: number }, rng: number): boolean | undefined => {
    const state = makeState({ seed: 1, ...date })
    addPlayer(state, 'p1', { tile: HOME })
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    state.rng = rng
    return eventsOfType(doHarvest(state, harvest(11, 10)).events, 'harvested')[0]?.bonus
  }

  it('AL-AC-3 a tile tilled in rain starts watered, and one tilled on a clear day does not', () => {
    for (const [day, watered] of [[3, true], [1, false]] as const) {
      const state = makeState({ seed: 1, day })
      addPlayer(state, 'p1', { tile: HOME, selectedSlot: HOE_SLOT })
      doUse(state, use(11, 10))
      expect(state.plots[key(11, 10)]?.watered).toBe(watered)
    }
  })

  it('AL-AC-3 a wide hoe in rain waters every tile it tills', () => {
    const state = makeState({ seed: 1, day: 3 })
    state.upgrades.hoe = 2
    addPlayer(state, 'p1', { tile: HOME, selectedSlot: HOE_SLOT, facing: 'right' })
    doUse(state, use(11, 10))
    expect([9, 10, 11].map((y) => state.plots[key(11, y)]?.watered)).toEqual([true, true, true])
  })

  it('AL-AC-4 a draw of 29 gives a bonus on a bright day and none on a clear one; 30 gives none on both', () => {
    expect(bonusAt({ season: 'summer', day: 2 }, 159)).toBe(true)
    expect(bonusAt({ season: 'spring', day: 1 }, 159)).toBe(false)
    expect(bonusAt({ season: 'summer', day: 2 }, 200)).toBe(false)
    expect(bonusAt({ season: 'spring', day: 1 }, 200)).toBe(false)
  })
})
