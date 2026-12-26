import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SHOP_CROP_IDS } from '../../engine/index.ts'
import { guideCropRows, guideSections } from './guide.ts'

const allText = (): string => guideSections(DEFAULT_SETTINGS).flatMap((s) => [s.title, ...s.text, ...s.steps]).join('\n')
const section = (title: string) => guideSections(DEFAULT_SETTINGS).find((s) => s.title === title)

describe('rarity off (almanac.md rule 15.9)', () => {
  it('says nothing about rarity anywhere in How to play', () => {
    const text = guideSections({ ...DEFAULT_SETTINGS, rarity: 'off' }).flatMap((s) => [s.title, ...s.text, ...s.steps]).join('\n')
    expect(text.match(/.*(\brare|rarity|epic|legendary|mythic).*/gi)).toBeNull()
  })
})

describe('guide (FU-AC-56)', () => {
  // The sections of clearing.md rule 10.10, stock.md rule 15.10, pantry.md rule 7.8 and ledger.md rule 8.8 stand between Water channels and Rare crops.
  it('has the twenty-four sections in order, Crops third', () => {
    expect(guideSections(DEFAULT_SETTINGS).map((s) => s.title)).toEqual([
      'Goal', 'The daily loop', 'Crops', 'Energy', 'Time and sleep', 'Seasons', 'Season orders', 'Weather', 'Upgrades', 'Water channels',
      'Clearing land', 'Wild seeds', 'Storage', 'Animals', 'Orchard', 'Compost', 'Fences and gates', 'Fishing', 'Machines', 'The map', 'Skills', 'The farm ledger', 'Rare crops', 'Mystery seeds',
    ])
  })

  it('explains mystery packs with the prices, and the charmwort ring only where it has an effect', () => {
    const text = section('Mystery seeds')?.text.join(' ') ?? ''
    expect(text).toContain('a closed pack of 3, 5 or 10 seeds for 150, 250 or 500 gold')
    expect(text).toContain('a bag of 20')
    expect(text).toContain('watered Charmwort')
    const off = guideSections({ ...DEFAULT_SETTINGS, rarity: 'off' }).find((s) => s.title === 'Mystery seeds')?.text.join(' ')
    expect(off).not.toContain('Charmwort')
  })

  it('explains channels with the constants, the frost and the held key', () => {
    const text = section('Water channels')?.text.join(' ') ?? ''
    expect(text).toContain('30 gold')
    expect(text).toContain('for 2 energy')
    expect(text).toContain('up to 12 tiles')
    expect(text).toContain('28 tiles for 800 gold, then 52 for 2500')
    expect(text).toContain('never lifts a channel')
    expect(section('Weather')?.text.join(' ')).toContain('channels are frozen that day and water nothing')
  })

  it('builds its numbers and key names from the constants and bindings', () => {
    expect(section('The daily loop')?.text[0]).toBe('Use the item in hand: Space or left click. Harvest, open the shop or the bin, or sleep: E or right click. Bag: I.')
    expect(section('The daily loop')?.text[1]).toBe('Hold Space or E while you walk to keep working along a row.')
    expect(section('The daily loop')?.steps[1]).toContain('from 07:00 to 18:00')
    expect(section('Energy')?.text[0]).toContain('You wake with 100 energy. Tilling costs 4, watering 2, planting 1 and harvesting 1.')
    expect(section('Energy')?.text[0]).toContain('Each cost is for one tile.')
    expect(section('Upgrades')?.text).toEqual([
      'The shop sells better tools and a higher energy limit. One purchase improves them for everyone on the farm. The marked tiles show what Space works on or, on a ripe crop, what E harvests.',
      'Hoe: level 2 is 3 tiles wide, at most 8 energy, for 300 gold. Level 3 is 5 tiles wide, at most 10 energy, for 1500 gold.',
      'Watering can: level 2 is 3 tiles wide, at most 4 energy, for 500 gold. Level 3 is 5 tiles wide, at most 5 energy, for 2500 gold.',
      'Harvest basket: level 2 is 3 tiles wide, at most 2 energy, for 400 gold. Level 3 is 5 tiles wide, at most 3 energy, for 2000 gold.',
      'Tanglehook: level 2 is 3 tiles wide and clears stumps, at most 4 energy, for 250 gold, 10 wood and 10 fibre. Level 3 is 5 tiles wide, at most 5 energy, for 1200 gold, 40 wood and 30 fibre.',
      'Rubblemaul: level 2 is 3 tiles wide and clears boulders, at most 4 energy, for 250 gold, 10 wood and 10 stone. Level 3 is 5 tiles wide, at most 5 energy, for 1200 gold, 40 wood and 60 stone.',
      'Energy limit: each level adds 50 to the energy you wake with, up to 200 before skills. Level 2 costs 1000 gold and level 3 costs 4000.',
    ])
    expect(section('Time and sleep')?.text[0]).toContain('from 06:00 to 02:00 and lasts 8 real minutes')
    expect(section('Time and sleep')?.text[0]).toContain('start the next day with 50 energy instead of 100')
    expect(section('Seasons')?.text[0]).toContain('lasts 7 days: spring, summer, autumn, then winter.')
  })

  it('shows the rare crop odds of the farm, and no rarity text when the farm has none (almanac.md rule 15.13)', () => {
    const titles = (rarity: 'off' | 'normal' | 'lucky') => guideSections({ ...DEFAULT_SETTINGS, rarity }).map((s) => s.title)
    expect(titles('normal')).toContain('Rare crops')
    expect(titles('lucky')).toContain('Rare crops')
    expect(titles('off')).not.toContain('Rare crops')
    const lucky = guideSections({ ...DEFAULT_SETTINGS, rarity: 'lucky' }).find((s) => s.title === 'Rare crops')?.text.join(' ')
    expect(lucky).toContain('Lucky')
    expect(section('Rare crops')?.text.join(' ')).not.toContain('Lucky')
  })

  it("takes day length, season length and energy from the farm's settings", () => {
    const text = guideSections({ ...DEFAULT_SETTINGS, dayMinutes: 12, seasonDays: 14, energy: 150 }).flatMap((s) => s.text).join(' ')
    expect(text).toContain('You wake with 150 energy.')
    expect(text).toContain('lasts 12 real minutes')
    expect(text).toContain('with 75 energy instead of 150')
    expect(text).toContain('lasts 14 days')
  })

  it('explains the orders with the numbers of the constants', () => {
    const text = section('Season orders')?.text.join(' ') ?? ''
    expect(text).toContain('5 orders each season')
    expect(text).toContain('150 to 175 percent')
    expect(text).toContain('Finish all 5')
    expect(guideSections({ ...DEFAULT_SETTINGS, orders: 'off' }).map((s) => s.title)).not.toContain('Season orders')
  })

  it('explains the weather of the farm it is read on', () => {
    const weather = (kind: 'off' | 'gentle' | 'full') => guideSections({ ...DEFAULT_SETTINGS, weather: kind }).find((s) => s.title === 'Weather')?.text.join(' ')
    expect(section('Weather')?.text.join(' ')).toBe(weather('full'))
    expect(weather('full')).toContain('watered crops grow 2 days that night instead of 1')
    expect(weather('full')).toContain('a 30 % chance of one extra item instead of 10 %')
    expect(weather('full')).toContain('Frost')
    expect(weather('gentle')).not.toContain('Frost')
    expect(weather('off')).toBeUndefined()
  })

  it('explains pings and the recap in co-op, as the farm shows them', () => {
    const coop = (recap: 'off' | 'topOnly' | 'full') => guideSections({ ...DEFAULT_SETTINGS, recap }, true).find((s) => s.title === 'Playing together')?.text.join(' ') ?? ''
    expect(guideSections(DEFAULT_SETTINGS, true).map((s) => s.title).slice(-2)).toEqual(['Mystery seeds', 'Playing together'])
    expect(coop('full')).toContain('with F')
    expect(coop('full')).toContain('Cheer with C')
    expect(coop('full')).toContain('lightest purse')
    expect(coop('topOnly')).toContain('pennant')
    expect(coop('topOnly')).not.toContain('lightest')
    expect(coop('off')).toContain('with F')
    expect(coop('off')).not.toMatch(/recap|pennant|earned/i)
    expect(coop('full')).not.toMatch(/[!\u2014]/)
  })

  it('has one crop row per shop crop, in order', () => {
    const rows = guideCropRows()
    expect(rows.map((r) => r.item)).toEqual(SHOP_CROP_IDS)
    expect(rows[0]).toEqual({ item: 'dewbulb', name: 'Dewbulb', seasons: 'Spring', seedPrice: 20, ripeIn: '3 days', regrows: 'No', sellPrice: 50 })
    expect(rows.find((r) => r.item === 'sunpod')).toMatchObject({ seasons: 'Spring, summer', regrows: 'In 2 days' })
  })

  it('has no exclamation mark or em-dash', () => {
    expect(allText()).not.toMatch(/[!\u2014]/)
  })
})
