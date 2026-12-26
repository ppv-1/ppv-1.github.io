import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../engine/index.ts'
import { PacketReveal } from './MysterySection.tsx'
import { packets } from './packs.ts'

// Going to another tab and back mounts the packets again (almanac.md rule 17.8).
it('packets that were turned over once are open from the start', () => {
  const first = (turned: boolean): string =>
    renderToStaticMarkup(createElement(PacketReveal, { packets: packets(['mistcupSeed', 'zestrootSeed'], DEFAULT_SETTINGS), turned, reducedMotion: false, onOpened: () => undefined }))
  expect(first(false).match(/Closed packet/g)).toHaveLength(2)
  expect(first(true)).not.toContain('Closed packet')
})
