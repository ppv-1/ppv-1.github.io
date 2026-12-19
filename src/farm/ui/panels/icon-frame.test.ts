import { describe, expect, it } from 'vitest'
import { iconStyle } from './icon-frame.ts'

describe('iconStyle', () => {
  it('draws one layer for a plain icon and two for an icon with its rarity marker, marker on top', () => {
    const plain = iconStyle('item.dewbulb', 32)
    const marked = iconStyle('item.dewbulb', 32, 'rarity.epic')
    expect(plain.backgroundImage?.split('), url(')).toHaveLength(1)
    expect(marked.backgroundImage?.split('), url(')).toHaveLength(2)
    const [top, bottom] = (marked.backgroundPosition ?? '').split(', ')
    expect(bottom).toBe(plain.backgroundPosition)
    expect(top).not.toBe(bottom)
  })

  it('ignores an unknown marker and gives the box alone for an unknown icon', () => {
    expect(iconStyle('item.dewbulb', 32, 'rarity.nope')).toEqual(iconStyle('item.dewbulb', 32))
    expect(iconStyle('item.nope', 32, 'rarity.epic')).toEqual({ width: '32px', height: '32px' })
  })
})
