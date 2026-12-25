import { describe, expect, it } from 'vitest'
import { fromSave, STARTING_GOLD } from '../engine/index.ts'
import { devFarm, devSeed } from './dev-seed.ts'

describe('devSeed', () => {
  it('reads an integer seed in the u32 range', () => {
    expect(devSeed('?seed=1')).toBe(1)
    expect(devSeed('?seed=0')).toBe(0)
    expect(devSeed('?x=2&seed=4294967295')).toBe(4294967295)
    expect(devSeed('seed=7')).toBe(7)
  })

  it('returns null when missing or invalid', () => {
    for (const search of ['', '?', '?seed=', '?seed=-1', '?seed=1.5', '?seed=abc', '?seed=4294967296', '?seed=1e3', '?seed= 1', '?seed=99999999999']) {
      expect(devSeed(search)).toBeNull()
    }
  })
})

describe('devFarm', () => {
  const PLAYER = 'd'.repeat(32)

  it('makes a farm that loads, with the bag after the starter kit', () => {
    const save = devFarm(
      {
        seed: 9,
        overgrowth: 'off',
        gold: 700,
        season: 'winter',
        day: 5,
        upgrades: { tanglehook: 2 },
        bag: [{ item: 'wood', count: 40 }, { item: 'chest', count: 1 }],
      },
      PLAYER,
      'Bo',
    )
    if (save === null) throw new Error('refused')
    expect(fromSave(save)).not.toBeNull()
    expect(save).toMatchObject({ seed: 9, gold: 700, season: 'winter', day: 5, settings: { overgrowth: 'off' } })
    expect(save.upgrades).toMatchObject({ hoe: 1, tanglehook: 2, rubblemaul: 1 })
    const [player] = save.players
    expect(player).toMatchObject({ id: PLAYER, name: 'Bo' })
    const items = (player?.inventory ?? []).flatMap((slot) => (slot === null ? [] : [slot.item]))
    expect(items.slice(0, 2)).toEqual(['hoe', 'wateringCan'])
    expect(items.slice(-2)).toEqual(['wood', 'chest'])
  })

  it('without options is a new light farm on seed 1', () => {
    expect(devFarm({}, PLAYER, 'Bo')).toMatchObject({ seed: 1, gold: STARTING_GOLD, season: 'spring', day: 1, settings: { overgrowth: 'light' } })
  })

  it('is null for a farm that would not load', () => {
    const wood = { item: 'wood', count: 1 } as const
    expect(devFarm({ seed: -1 }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ day: 99 }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ upgrades: { hoe: 4 as 3 } }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ bag: [{ item: 'wood', count: 100 }] }, PLAYER, 'Bo')).toBeNull()
    expect(devFarm({ bag: Array.from({ length: 25 }, () => wood) }, PLAYER, 'Bo')).toBeNull()
  })
})
