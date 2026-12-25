// Which sheet each overlay of the play screen mounts, with the storage switch off and on (specs/farm/clearing.md rules 9 and 10).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Constants from '../../engine/constants.ts'
import { CHEST_SLOTS, createFarm, DEFAULT_SETTINGS, tileIndex, toSave } from '../../engine/index.ts'
import type { OverlayId } from '../nav.ts'
import { LEDGER_START } from '../panels/book.ts'
import { createSoloSession } from '../session/solo.ts'
import { memoryStore } from '../session/test-store.ts'
import { loadTips } from '../storage.ts'
import { PlayOverlays } from './PlayOverlays.tsx'

// The other goods of Farm supplies are off, so `storage` and `orchard` alone choose between it and the old shop.
const flags = vi.hoisted(() => ({ storage: false, orchard: false }))
vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof Constants>()),
  PENS_ON: false,
  COMPOST_ON: false,
  DECOR_ON: false,
  FISHING_ON: false,
  MACHINES_ON: false,
  get STORAGE_ON() {
    return flags.storage
  },
  // Read once when the book is loaded, so it is on for the whole file.
  LOG_ON: true,
  YEAR_GOALS_ON: true,
  get ORCHARD_ON() {
    return flags.orchard
  },
}))

const ME = '0123456789abcdef0123456789abcdef'
const TILE = { x: 60, y: 50 }
/** Below the first farmer, who starts with the hoe in hand. */
const TREE = { x: 4, y: 6 }
const noop = (): void => undefined

function markup(overlay: OverlayId, chestTile: { x: number; y: number } | null = null, liftTile: { x: number; y: number } | null = null): string {
  const farm = createFarm(1, { ...DEFAULT_SETTINGS, overgrowth: 'off' })
  if (flags.orchard) farm.trees[String(tileIndex(TREE.x, TREE.y))] = { kind: 'veilpear', days: 2 }
  farm.chests[String(tileIndex(TILE.x, TILE.y))] = Array.from({ length: CHEST_SLOTS }, (_, i) => (i === 0 ? { item: 'wood', count: 9 } : null))
  const session = createSoloSession({ playerId: ME, name: 'Ada', save: toSave(farm), store: memoryStore(), nowMs: 0 })
  session.frame(0)
  session.frame(100)
  return renderToStaticMarkup(
    createElement(PlayOverlays, {
      session,
      nav: { screen: 'play', overlay, returnTo: null },
      dispatch: noop,
      saveFailed: () => false,
      summary: null,
      ledger: LEDGER_START,
      onLedger: noop,
      yearEnd: { year: 1, size: 1, progress: [0, 0, 0, 0, 0], tallies: [] },
      shopResult: null,
      pack: null,
      reducedMotion: true,
      shipResult: null,
      boardResult: null,
      chestTile,
      liftTile,
      chestAnswer: null,
      quantities: {},
      players: null,
      endedReason: null,
      conflictSheet: null,
      tips: loadTips(null),
      onTips: noop,
      onQuantity: noop,
      onPackOpened: noop,
      onShopAction: noop,
      onQuit: noop,
      onSummaryClosed: noop,
    }),
  )
}

describe('PlayOverlays', () => {
  beforeEach(() => {
    flags.storage = false
    flags.orchard = false
  })

  it('sells the Stock update in Farm supplies, also without storage, and asks before a tree is dug up (stock.md rule 15.5)', () => {
    flags.orchard = true
    expect(markup('shop')).toContain('Farm supplies')
    expect(markup('lift', null, TREE)).toContain('Dig up Veilpear?')
    expect(markup('lift', null, TILE)).toBe('')
  })

  it('shows the farm map whatever the switches say', () => {
    expect(markup('map')).toContain('Farm map')
  })

  it('keeps the old shop and hides Sort and Ship all while storage is off', () => {
    expect(markup('shop')).toContain('Seed shop')
    expect(markup('inventory')).not.toContain('>Sort<')
    expect(markup('shipping')).not.toContain('Ship all produce')
  })

  it('shows Farm supplies, Sort and Ship all with storage on', () => {
    flags.storage = true
    expect(markup('shop')).toContain('Farm supplies')
    expect(markup('shop')).not.toContain('Seed shop')
    expect(markup('inventory')).toContain('>Sort<')
    expect(markup('shipping')).toContain('Ship all produce')
  })

  it('shows the chest that was opened, and nothing without one', () => {
    flags.storage = true
    expect(markup('chest', TILE)).toContain('1 of 24 slots used')
    expect(markup('chest')).toBe('')
  })

  it('opens the book, and its button in the pause sheet, and the year recap (ledger.md rules 8.1 and 8.7)', () => {
    expect(markup('ledger')).toContain('Farm ledger')
    expect(markup('pause')).toContain('>Farm ledger<')
    expect(markup('yearEnd')).toContain('Year 1 is over')
    expect(markup('yearEnd')).toContain('Start Spring 1')
  })
})
