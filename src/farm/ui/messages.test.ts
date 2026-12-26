import { describe, expect, it } from 'vitest'
import type { RejectReason } from '../engine/index.ts'
import { counterText, REJECT_MESSAGES, rejectText } from './messages.ts'

// The closed set of engine/types.ts, listed here so a new reason fails this test until it has a message.
const REASONS: readonly RejectReason[] = [
  'unknownPlayer', 'alreadyPresent', 'farmFull', 'asleep', 'notAsleep', 'sameSlot', 'emptySlot', 'outOfReach',
  'noItem', 'notUsable', 'notTillable', 'notTilled', 'alreadyWatered', 'occupied', 'outOfSeason',
  'nothingToHarvest', 'noEnergy', 'inventoryFull', 'notAtShop', 'shopClosed', 'notInStock', 'notEnoughGold',
  'notAtBin', 'cannotShip', 'notEnoughItems', 'notAtBed',
  'notAtBoard', 'orderDone', 'wrongItem', 'cannotPlace', 'maxLevel', 'alreadyUpgraded', 'packSoldOut',
  'overgrown', 'nothingToClear', 'wrongTool', 'toolTooWeak', 'chestLimit', 'cutsOff', 'chestNotEmpty', 'notAtChest', 'chestFull', 'cannotStore',
  'limitReached', 'penFull', 'troughFull', 'nothingToTend', 'alreadyComposted',
  'alreadyOwned', 'notWater', 'lineOut', 'noLine', 'noBite', 'machineBusy', 'notReady', 'colourLocked',
]

describe('REJECT_MESSAGES (FU-AC-3)', () => {
  it('has exactly the 56 reject reasons', () => {
    expect(REASONS).toHaveLength(56)
    expect(Object.keys(REJECT_MESSAGES).sort()).toEqual([...REASONS].sort())
  })

  it('gives each a short plain sentence with no exclamation mark or em-dash', () => {
    for (const reason of REASONS) {
      const text = REJECT_MESSAGES[reason]
      expect(text.length).toBeGreaterThan(0)
      expect(text.length).toBeLessThanOrEqual(60)
      expect(text).not.toMatch(/[!\u2014]/)
    }
  })

  it('uses the spec texts', () => {
    expect(REJECT_MESSAGES.noEnergy).toBe('Too tired. Sleep to get your energy back.')
    expect(REJECT_MESSAGES.shopClosed).toBe('The shop is open from 07:00 to 18:00.')
    expect(REJECT_MESSAGES.notUsable).toBe('That does nothing on the ground. Ship it instead.')
  })
  it('names the chest and the materials where the reason is about them', () => {
    expect(rejectText('cannotPlace', 'chest')).toBe('A chest needs free soil.')
    expect(rejectText('cannotPlace', 'channel')).toBe(REJECT_MESSAGES.cannotPlace)
    // stock.md rule 15.13: with gates in the shop the message names one; ui.md FU-AC-3 keeps it at 60 characters.
    expect(rejectText('cutsOff', 'chest')).toBe('That would close off part of the farm. Leave a gap or gate.')
    expect(counterText('notEnoughItems')).toBe('You need more materials.')
    expect(counterText('notEnoughGold')).toBe(REJECT_MESSAGES.notEnoughGold)
  })
})
