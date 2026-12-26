// A crop that the specs do not know (specs/farm/ledger.md rules 3.2 and 8.1, LG-AC-38).
import { describe, expect, it, vi } from 'vitest'
import type * as Constants from '../../engine/constants.ts'
import { logItems } from '../../engine/index.ts'
import { makeState } from '../../engine/test-helpers.ts'
import { bookPages } from './book.ts'
import { logPage } from './log-model.ts'

vi.mock('../../engine/constants.ts', async (original) => {
  const real = await original<typeof Constants>()
  const extra = { ...real.CROPS.dewbulb, id: 'testroot', name: 'Testroot' }
  return { ...real, CROPS: { ...real.CROPS, testroot: extra }, ITEM_NAMES: { ...real.ITEM_NAMES, testroot: 'Testroot' } }
})

describe('a crop that the specs do not know', () => {
  it('is taken into the log by itself', () => {
    const page = bookPages().find((p) => (p.log?.items as readonly string[] | undefined)?.includes('testroot'))
    if (page === undefined) throw new Error('no page')
    const state = makeState()
    Object.assign(state, { log: [{ item: 'testroot', count: 3 }] })
    expect(logPage(state, page)).toMatchObject({ foundText: `1 of ${logItems('crops').length} found` })
    expect(logPage(state, page)?.rows.at(-1)?.name).toBe('Testroot')
  })
})
