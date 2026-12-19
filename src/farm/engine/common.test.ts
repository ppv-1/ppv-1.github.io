import { describe, expect, it } from 'vitest'
import { addTally, copyStack, isItemId, isSeedId, isShopItemId, zeroTally } from './common.ts'
import { MAX_TALLY } from './constants.ts'
import { addAbsent, makeState } from './test-helpers.ts'

describe('tallies (almanac.md rule 6.1)', () => {
  it('addTally adds to today and this season, each capped at MAX_TALLY', () => {
    const record = addAbsent(makeState(), 'p1', { thisSeason: { ...zeroTally(), earned: MAX_TALLY - 5 } })
    addTally(record, 'earned', 10)
    addTally(record, 'watered', 3)
    expect(record.today).toEqual({ ...zeroTally(), earned: 10, watered: 3 })
    expect(record.thisSeason).toEqual({ ...zeroTally(), earned: MAX_TALLY, watered: 3 })
  })
})

describe('stacks and item guards', () => {
  it('copyStack keeps a rarity and never writes one for common', () => {
    expect(copyStack({ item: 'dewbulb', count: 2, rarity: 'mythic' })).toEqual({ item: 'dewbulb', count: 2, rarity: 'mythic' })
    expect(Object.keys(copyStack({ item: 'dewbulb', count: 2 }))).toEqual(['item', 'count'])
  })

  it('channel is an item that buy may name, but not a seed; produce is not', () => {
    expect([isItemId('channel'), isShopItemId('channel'), isSeedId('channel')]).toEqual([true, true, false])
    expect([isItemId('gildplum'), isShopItemId('gildplum'), isShopItemId('gildplumSeed')]).toEqual([true, false, true])
    expect([isItemId('constructor'), isShopItemId('constructor')]).toEqual([false, false])
  })
})
