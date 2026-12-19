import { describe, expect, it } from 'vitest'
import { addPlayer, makeState, setCrop } from '../../engine/test-helpers.ts'
import { aboveCommonText, harvestToast, rarityTable, ripeNote, stackName } from './rarity-text.ts'

describe('rarity text', () => {
  it('names a stack with its rarity first, and a common one plainly', () => {
    expect(stackName('dewbulb', 'epic')).toBe('Epic Dewbulb')
    expect(stackName('dewbulb', 'common')).toBe('Dewbulb')
  })

  it('shows the farm own odds: Standard and Lucky, and nothing when off', () => {
    const normal = rarityTable({ rarity: 'normal' })
    expect(normal?.map((r) => r.chance)).toEqual(['78 %', '16 %', '4.5 %', '1.2 %', '0.3 %'])
    expect(normal?.map((r) => r.items)).toEqual([1, 1, 2, 2, 3])
    expect(normal?.map((r) => r.price)).toEqual(['100 %', '150 %', '200 %', '350 %', '700 %'])
    expect(rarityTable({ rarity: 'lucky' })?.map((r) => r.chance)).toEqual(['56 %', '32 %', '9 %', '2.4 %', '0.6 %'])
    expect(rarityTable({ rarity: 'off' })).toBeNull()
  })

  it('toasts epic and better with the right article', () => {
    expect(harvestToast({ crop: 'dewbulb', rarity: 'mythic' }, 'Ada')).toBe('Ada harvested a mythic Dewbulb.')
    expect(harvestToast({ crop: 'dewbulb', rarity: 'epic' }, 'Ada')).toBe('Ada harvested an epic Dewbulb.')
    expect(harvestToast({ crop: 'dewbulb', rarity: 'rare' }, 'Ada')).toBeNull()
    expect(harvestToast({ crop: 'dewbulb' }, 'Ada')).toBeNull()
  })

  it('says what a Deliver takes above common, rarest first', () => {
    expect(aboveCommonText([{ count: 6, rarity: 'common' }])).toBe('')
    expect(aboveCommonText([{ count: 1, rarity: 'rare' }, { count: 6, rarity: 'common' }, { count: 1, rarity: 'epic' }])).toBe('with 1 epic, 1 rare')
  })

  it('names the best crop that stands ripe now, and nothing when none is above common', () => {
    const state = makeState()
    addPlayer(state, 'p')
    setCrop(state, 4, 8, { kind: 'dewbulb', days: 3 }, true)
    expect(ripeNote(state)).toBeNull()
    setCrop(state, 5, 8, { kind: 'dewbulb', days: 3, rarity: 'legendary' })
    expect(ripeNote(state)).toBe('A legendary Dewbulb is ripe.')
    setCrop(state, 6, 8, { kind: 'sunpod', days: 3, rarity: 'epic' })
    expect(ripeNote(state)).toBe('A legendary Dewbulb is ripe.')
  })
})
