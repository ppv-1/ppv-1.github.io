import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SHOP_CROP_IDS } from '../../engine/index.ts'
import { guideCropRows, guideSections } from './guide.ts'

const allText = (): string => guideSections(DEFAULT_SETTINGS).flatMap((s) => [s.title, ...s.text, ...s.steps]).join('\n')
const section = (title: string) => guideSections(DEFAULT_SETTINGS).find((s) => s.title === title)

describe('guide (FU-AC-56)', () => {
  it('has the six sections in order, Crops last', () => {
    expect(guideSections(DEFAULT_SETTINGS).map((s) => s.title)).toEqual(['Goal', 'The daily loop', 'Energy', 'Time and sleep', 'Seasons', 'Crops'])
  })

  it('builds its numbers and key names from the constants and bindings', () => {
    expect(section('The daily loop')?.text[0]).toBe('Use the item in hand: Space or left click. Harvest, open the shop or the bin, or sleep: E or right click. Bag: I.')
    expect(section('The daily loop')?.text[1]).toBe('Hold Space or E while you walk to keep working along a row.')
    expect(section('The daily loop')?.steps[1]).toContain('from 09:00 to 18:00')
    expect(section('Energy')?.text[0]).toContain('You wake with 100 energy. Tilling costs 4, watering 2, planting 1 and harvesting 1.')
    expect(section('Time and sleep')?.text[0]).toContain('from 06:00 to 02:00 and lasts 8 real minutes')
    expect(section('Time and sleep')?.text[0]).toContain('start the next day with 50 energy instead of 100')
    expect(section('Seasons')?.text[0]).toContain('lasts 7 days: spring, summer, autumn, then winter.')
  })

  it("takes day length, season length and energy from the farm's settings", () => {
    const text = guideSections({ ...DEFAULT_SETTINGS, dayMinutes: 12, seasonDays: 14, energy: 150 }).flatMap((s) => s.text).join(' ')
    expect(text).toContain('You wake with 150 energy.')
    expect(text).toContain('lasts 12 real minutes')
    expect(text).toContain('with 75 energy instead of 150')
    expect(text).toContain('lasts 14 days')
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
