import { describe, expect, it } from 'vitest'
import { COUNTER_TILE, DEFAULT_SETTINGS } from '../../engine/index.ts'
import { addPlayer, clockMsAt, fillInventory, makeState, setSlot } from '../../engine/test-helpers.ts'
import { inventorySlots } from './inventory-pick.ts'
import { PACK_CROP_IDS, packCropRows, packCropText, packets, packLeftText, packOpenedText, packOpenedToast, packRows } from './packs.ts'

function shopFarm() {
  const state = makeState({ clockMs: clockMsAt(10, 0) })
  addPlayer(state, 'p1', { tile: { x: COUNTER_TILE.x, y: COUNTER_TILE.y + 1 }, facing: 'up' })
  state.gold = 1000
  return state
}
const OFF = { rarity: 'off' } as const

describe('packRows (almanac.md rules 17.1, 17.10)', () => {
  it('lists the three sizes with their prices', () => {
    expect(packRows(shopFarm(), 'p1').map((r) => [r.name, r.price, r.disabledText])).toEqual([
      ['Pack of 3 seeds', 150, null],
      ['Pack of 5 seeds', 250, null],
      ['Pack of 10 seeds', 500, null],
    ])
  })

  it('gives the reason per row: gold, room, sold out', () => {
    const state = shopFarm()
    state.gold = 250
    expect(packRows(state, 'p1').map((r) => r.disabledReason)).toEqual([null, null, 'notEnoughGold'])
    fillInventory(state, 'p1', { item: 'hoe', count: 1 })
    expect(packRows(state, 'p1')[0]?.disabledText).toBe('Your bag needs more room.')
    state.packBought = true
    expect(packRows(state, 'p1').map((r) => r.disabledText)).toEqual(Array(3).fill('Sold out until tomorrow.'))
  })
})

describe('pack texts', () => {
  it('counts the bag, and keeps the seeds of a closed pack secret', () => {
    const full = 'Left in this bag: 4 Mistcup, 4 Zestroot, 4 Hastebloom, 3 Charmwort, 3 Echopod, 2 Gildplum.'
    expect(packLeftText({ seed: 1, packDraws: 0 })).toBe(full)
    expect(packLeftText({ seed: 1, packDraws: 3 })).toBe('Left in this bag: 3 Mistcup, 4 Zestroot, 3 Hastebloom, 2 Charmwort, 3 Echopod, 2 Gildplum.')
    expect(packLeftText({ seed: 1, packDraws: 3 }, 3)).toBe(full)
    expect(packLeftText({ seed: 1, packDraws: 18 })).toBe('Left in this bag: 2 Zestroot.')
  })

  it('names the seeds for the buyer and for the others', () => {
    const seeds = ['mistcupSeed' as const, 'gildplumSeed' as const, 'mistcupSeed' as const]
    expect(packOpenedToast({ seeds }, 'Ada')).toBe('Ada opened a mystery pack: 2 Mistcup, 1 Gildplum.')
    expect(packOpenedText({ seeds })).toBe('You opened a mystery pack: 2 Mistcup, 1 Gildplum.')
  })

  it('keeps the draw order of the packets and marks the gildplum', () => {
    const open = packets(['hastebloomSeed', 'gildplumSeed'], DEFAULT_SETTINGS)
    expect(open.map((p) => [p.name, p.jackpot])).toEqual([['Hastebloom seeds', false], ['Gildplum seeds', true]])
  })
})

describe('packCropText', () => {
  it('has a text for each pack crop and none for a shop crop', () => {
    for (const row of packCropRows(DEFAULT_SETTINGS)) expect(row.effect, row.crop).not.toBe('')
    for (const crop of PACK_CROP_IDS) expect(packCropText(crop, DEFAULT_SETTINGS)?.short, crop).toBeTruthy()
    expect(packCropText('dewbulb', DEFAULT_SETTINGS)).toBeNull()
  })

  it('says that the charmwort does nothing on a farm without rarity (rule 17.6d)', () => {
    expect(packCropText('charmwort', DEFAULT_SETTINGS)?.long).toContain('2 times as likely')
    expect(packCropText('charmwort', OFF)?.long).toContain('no effect')
    expect(packCropText('charmwort', OFF)?.short).toContain('no effect')
    expect(packCropText('echopod', OFF)?.long).not.toContain('rare')
  })

  it('is in the facts of a bag slot', () => {
    const state = shopFarm()
    setSlot(state, 'p1', 4, { item: 'mistcupSeed', count: 1 })
    expect(inventorySlots(state, 'p1')[4]?.facts).toBe('Ripe in 5 days. Every season. Sells for 60 gold. Waters the 8 tiles around it.')
  })
})
