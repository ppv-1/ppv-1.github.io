// G-AC-44: every RejectReason is reachable through `advance`, emits exactly one `rejected` event and changes
// nothing else; `validateIntent` (and `canUseItem` for `useItem`) give the same reason beforehand.
import { describe, expect, it } from 'vitest'
import { MAP_W, MAX_PLAYERS } from './constants.ts'
import { advance, canUseItem, validateIntent } from './farm.ts'
import { hashState } from './hash.ts'
import { BIN_TILE, BOARD_TILE, COUNTER_TILE } from './map.ts'
import {
  addPlayer,
  cloneState,
  clockMsAt,
  fillInventory,
  joinIntent,
  makeState,
  setCrop,
  setEnergy,
  setGold,
  setPlot,
  setSelectedSlot,
  setSlot,
} from './test-helpers.ts'
import type { FarmState, Intent, RejectReason, TileXY } from './types.ts'

/** Every RejectReason (rule 15.3) that has a case here. The type check below fails to compile if one is in neither list. */
const ALL_REASONS = [
  'unknownPlayer',
  'alreadyPresent',
  'farmFull',
  'asleep',
  'notAsleep',
  'sameSlot',
  'emptySlot',
  'outOfReach',
  'noItem',
  'notUsable',
  'notTillable',
  'notTilled',
  'alreadyWatered',
  'occupied',
  'outOfSeason',
  'nothingToHarvest',
  'noEnergy',
  'inventoryFull',
  'notAtShop',
  'shopClosed',
  'notInStock',
  'notEnoughGold',
  'notAtBin',
  'cannotShip',
  'notEnoughItems',
  'notAtBed',
  'notAtBoard',
  'orderDone',
  'wrongItem',
  'maxLevel',
  'alreadyUpgraded',
  'cannotPlace',
  'packSoldOut',
] as const satisfies readonly RejectReason[]
/** Only possible with a clearing, stock, pantry or ledger switch on (constants.ts), so their cases stand in the tests of the modules that give them. */
type SwitchedReason =
  | 'overgrown'
  | 'nothingToClear'
  | 'wrongTool'
  | 'toolTooWeak'
  | 'chestLimit'
  | 'cutsOff'
  | 'chestNotEmpty'
  | 'notAtChest'
  | 'chestFull'
  | 'cannotStore'
  | 'limitReached'
  | 'penFull'
  | 'troughFull'
  | 'nothingToTend'
  | 'alreadyComposted'
  | 'alreadyOwned'
  | 'notWater'
  | 'lineOut'
  | 'noLine'
  | 'noBite'
  | 'machineBusy'
  | 'notReady'
  | 'colourLocked'
const COMPLETE: [Exclude<RejectReason, (typeof ALL_REASONS)[number] | SwitchedReason>] extends [never] ? true : false = true

const HOME: TileXY = { x: 10, y: 10 } // soil, surrounded by soil
const NEAR: TileXY = { x: 11, y: 10 } // soil in reach of HOME
const FAR: TileXY = { x: 12, y: 10 } // soil out of reach of HOME
const PATH: TileXY = { x: 20, y: 10 }
const AT_COUNTER: TileXY = { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }
const AT_BIN: TileXY = { x: BIN_TILE.x, y: BIN_TILE.y + 1 }
const AT_BOARD: TileXY = { x: BOARD_TILE.x, y: BOARD_TILE.y + 1 }
const CAN_SLOT = 1
const SEED_SLOT = 2
const EMPTY_SLOT = 5
const OPEN = clockMsAt(9, 0)

/** p1 stands on HOME at 09:00 in spring; p2 is a second, awake player so a sleeper never ends the day. */
function base(): FarmState {
  const state = makeState({ clockMs: OPEN })
  addPlayer(state, 'p1', { tile: HOME })
  addPlayer(state, 'p2')
  return state
}

interface Case {
  reason: RejectReason
  intent: Intent
  setup: (state: FarmState) => void
}

const T = 0
const CASES: readonly Case[] = [
  { reason: 'unknownPlayer', intent: { type: 'move', run: false, t: T, playerId: 'ghost', dx: 1, dy: 0 }, setup: () => {} },
  { reason: 'alreadyPresent', intent: joinIntent(T, 'p1'), setup: () => {} },
  {
    reason: 'farmFull',
    intent: joinIntent(T, 'p9'),
    setup: (s) => {
      for (let i = 3; i <= MAX_PLAYERS; i++) addPlayer(s, `p${i}`)
    },
  },
  {
    reason: 'asleep',
    intent: { type: 'move', run: false, t: T, playerId: 'p1', dx: 1, dy: 0 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: HOME, asleep: true, spawnIndex: 0 })
    },
  },
  { reason: 'notAsleep', intent: { type: 'wake', t: T, playerId: 'p1' }, setup: () => {} },
  { reason: 'sameSlot', intent: { type: 'moveItem', t: T, playerId: 'p1', from: 0, to: 0 }, setup: () => {} },
  { reason: 'emptySlot', intent: { type: 'moveItem', t: T, playerId: 'p1', from: EMPTY_SLOT, to: 0 }, setup: () => {} },
  { reason: 'outOfReach', intent: { type: 'useItem', t: T, playerId: 'p1', tx: FAR.x, ty: FAR.y }, setup: () => {} },
  {
    reason: 'noItem',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => setSelectedSlot(s, 'p1', EMPTY_SLOT),
  },
  {
    reason: 'notUsable',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => setSlot(s, 'p1', 0, { item: 'dewbulb', count: 3 }),
  },
  {
    reason: 'notTillable',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: PATH.x, ty: PATH.y },
    setup: (s) => addPlayer(s, 'p1', { tile: { x: PATH.x - 1, y: PATH.y }, spawnIndex: 0 }),
  },
  {
    reason: 'notTilled',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => setSelectedSlot(s, 'p1', CAN_SLOT),
  },
  {
    reason: 'alreadyWatered',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => {
      setSelectedSlot(s, 'p1', CAN_SLOT)
      setPlot(s, NEAR.x, NEAR.y, { watered: true, crop: null })
    },
  },
  {
    reason: 'occupied',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => {
      setSelectedSlot(s, 'p1', SEED_SLOT)
      setCrop(s, NEAR.x, NEAR.y, { kind: 'dewbulb', days: 1 })
    },
  },
  {
    reason: 'outOfSeason',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => {
      setSlot(s, 'p1', SEED_SLOT, { item: 'flarecurlSeed', count: 2 })
      setSelectedSlot(s, 'p1', SEED_SLOT)
      setPlot(s, NEAR.x, NEAR.y)
    },
  },
  {
    reason: 'nothingToHarvest',
    intent: { type: 'harvest', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => setCrop(s, NEAR.x, NEAR.y, { kind: 'dewbulb', days: 2 }),
  },
  {
    reason: 'noEnergy',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => setEnergy(s, 'p1', 0),
  },
  {
    reason: 'inventoryFull',
    intent: { type: 'harvest', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => {
      setCrop(s, NEAR.x, NEAR.y, { kind: 'dewbulb', days: 3 })
      fillInventory(s, 'p1', { item: 'hoe', count: 1 })
    },
  },
  { reason: 'notAtShop', intent: { type: 'buy', t: T, playerId: 'p1', item: 'dewbulbSeed', count: 1 }, setup: () => {} },
  {
    reason: 'shopClosed',
    intent: { type: 'buy', t: T, playerId: 'p1', item: 'dewbulbSeed', count: 1 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_COUNTER, spawnIndex: 0 })
      s.clockMs = clockMsAt(18, 0)
    },
  },
  {
    reason: 'notInStock',
    intent: { type: 'buy', t: T, playerId: 'p1', item: 'flarecurlSeed', count: 1 },
    setup: (s) => addPlayer(s, 'p1', { tile: AT_COUNTER, spawnIndex: 0 }),
  },
  {
    reason: 'notEnoughGold',
    intent: { type: 'buy', t: T, playerId: 'p1', item: 'dewbulbSeed', count: 1 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_COUNTER, spawnIndex: 0 })
      setGold(s, 19)
    },
  },
  {
    reason: 'notAtBin',
    intent: { type: 'ship', t: T, playerId: 'p1', slot: 3, count: 1 },
    setup: (s) => setSlot(s, 'p1', 3, { item: 'dewbulb', count: 2 }),
  },
  {
    reason: 'cannotShip',
    intent: { type: 'ship', t: T, playerId: 'p1', slot: SEED_SLOT, count: 1 },
    setup: (s) => addPlayer(s, 'p1', { tile: AT_BIN, spawnIndex: 0 }),
  },
  {
    reason: 'notEnoughItems',
    intent: { type: 'ship', t: T, playerId: 'p1', slot: 3, count: 3 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_BIN, spawnIndex: 0 })
      setSlot(s, 'p1', 3, { item: 'dewbulb', count: 2 })
    },
  },
  { reason: 'notAtBed', intent: { type: 'sleep', t: T, playerId: 'p1' }, setup: () => {} },
  { reason: 'notAtBoard', intent: { type: 'deliver', t: T, playerId: 'p1', order: 0, slot: 0, count: 1 }, setup: () => {} },
  {
    reason: 'orderDone',
    intent: { type: 'deliver', t: T, playerId: 'p1', order: 3, slot: 0, count: 1 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_BOARD, spawnIndex: 0 })
      s.orders.progress[3] = 15
    },
  },
  {
    reason: 'wrongItem',
    intent: { type: 'deliver', t: T, playerId: 'p1', order: 0, slot: 0, count: 1 },
    setup: (s) => addPlayer(s, 'p1', { tile: AT_BOARD, spawnIndex: 0 }),
  },
  {
    reason: 'maxLevel',
    intent: { type: 'upgrade', t: T, playerId: 'p1', line: 'sluice', level: 3 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_COUNTER, spawnIndex: 0 })
      s.upgrades.sluice = 3
    },
  },
  {
    reason: 'cannotPlace',
    intent: { type: 'useItem', t: T, playerId: 'p1', tx: NEAR.x, ty: NEAR.y },
    setup: (s) => {
      setSlot(s, 'p1', 0, { item: 'channel', count: 1 })
      s.channels = [NEAR.y * MAP_W + NEAR.x]
    },
  },
  {
    reason: 'alreadyUpgraded',
    intent: { type: 'upgrade', t: T, playerId: 'p1', line: 'sluice', level: 2 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_COUNTER, spawnIndex: 0 })
      s.upgrades.sluice = 2
    },
  },
  {
    reason: 'packSoldOut',
    intent: { type: 'buyPack', t: T, playerId: 'p1', size: 3 },
    setup: (s) => {
      addPlayer(s, 'p1', { tile: AT_COUNTER, spawnIndex: 0 })
      s.packBought = true
    },
  },
]

describe('rejections (rule 15.3, G-AC-44)', () => {
  it('G-AC-44 the cases cover every RejectReason exactly once', () => {
    expect(COMPLETE).toBe(true)
    expect(CASES.map((c) => c.reason).sort()).toEqual([...ALL_REASONS].sort())
  })

  for (const c of CASES) {
    it(`G-AC-44 ${c.reason}: one rejected event, state otherwise unchanged, validateIntent agrees`, () => {
      const state = base()
      c.setup(state)
      expect(validateIntent(state, c.intent)).toBe(c.reason)
      if (c.intent.type === 'useItem') {
        expect(canUseItem(state, c.intent.playerId, c.intent.tx, c.intent.ty)).toBe(c.reason)
      }
      const control = cloneState(state)
      const events = advance(state, [c.intent], T + 10)
      advance(control, [], T + 10)
      expect(events).toEqual([{ type: 'rejected', t: T, playerId: c.intent.playerId, intent: c.intent.type, reason: c.reason }])
      expect(state).toEqual(control)
      expect(hashState(state)).toBe(hashState(control))
    })
  }

  it('G-AC-44 a rejected intent among accepted ones changes only what the accepted ones change', () => {
    const state = base()
    const control = cloneState(state)
    const sleepFar: Intent = { type: 'sleep', t: 0, playerId: 'p1' }
    const select: Intent = { type: 'selectSlot', t: 0, playerId: 'p1', slot: CAN_SLOT }
    const events = advance(state, [sleepFar, select, sleepFar], 10)
    advance(control, [select], 10)
    expect(events.map((e) => (e.type === 'rejected' ? e.reason : e.type))).toEqual(['notAtBed', 'notAtBed'])
    expect(hashState(state)).toBe(hashState(control))
  })
})
