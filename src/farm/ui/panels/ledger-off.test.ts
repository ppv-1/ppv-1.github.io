// The ledger while older features are not released, and a crop that the specs do not know (specs/farm/ledger.md rules 3.2 and 8.1, LG-AC-38).
import { describe, expect, it, vi } from 'vitest'
import type * as Constants from '../../engine/constants.ts'
import { makeState } from '../../engine/test-helpers.ts'
import { bookPages, bookTabs } from './book.ts'
import { logPage } from './log-model.ts'
import { skillPage } from './skills-model.ts'

vi.mock('../../engine/constants.ts', async (original) => {
  const real = await original<typeof Constants>()
  const extra = { ...real.CROPS.dewbulb, id: 'testroot', name: 'Testroot' }
  const off = { CLEARING_TOOLS_ON: false, WILD_SEEDS_ON: false, PENS_ON: false, ORCHARD_ON: false, STOCK_ORDERS_ON: false, FISHING_ON: false, MACHINES_ON: false, YEAR_GOALS_ON: false }
  return { ...real, ...off, CROPS: { ...real.CROPS, testroot: extra }, ITEM_NAMES: { ...real.ITEM_NAMES, testroot: 'Testroot' }, SKILLS_ON: true, LOG_ON: true }
})

describe('a farm with only the skills and the log', () => {
  it('has no page and no tab for a feature that is off, nor its products in a chapter', () => {
    expect(bookPages().map((page) => page.title)).toEqual(['Skills', 'Crops'])
    expect(bookTabs(makeState(), 0).map((tab) => [tab.name, tab.count])).toEqual([['Skills', ''], ['Crops', '0/13']])
    expect(bookPages()[1]?.log?.items).not.toContain('larkspindle')
  })

  it('takes a new crop by itself', () => {
    const page = bookPages()[1]
    if (page === undefined) throw new Error('no page')
    expect(page.log?.items).toContain('testroot')
    const state = makeState()
    Object.assign(state, { log: [{ item: 'testroot', count: 3 }] })
    expect(logPage(state, page)).toMatchObject({ foundText: '1 of 13 found' })
    expect(logPage(state, page)?.rows.at(-1)?.name).toBe('Testroot')
  })

  it('names only the work that counts', () => {
    expect(skillPage(makeState(), 'water')).toMatchObject({ feedsText: 'Watering feeds this line.', xpText: 'XP each: water a crop 1.' })
    expect(skillPage(makeState(), 'stock')).toMatchObject({ feedsText: 'Nothing feeds this line yet.', xpText: '' })
  })
})
