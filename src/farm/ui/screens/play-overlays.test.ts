// Which sheet each overlay of the play screen mounts, with the storage switch off and on (specs/farm/clearing.md rules 9 and 10).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Constants from '../../engine/constants.ts'
import { CHEST_SLOTS, createFarm, tileIndex, toSave } from '../../engine/index.ts'
import type { OverlayId } from '../nav.ts'
import { createSoloSession } from '../session/solo.ts'
import { memoryStore } from '../session/test-store.ts'
import { loadTips } from '../storage.ts'
import { PlayOverlays } from './PlayOverlays.tsx'

const flags = vi.hoisted(() => ({ storage: false }))
vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<typeof Constants>()),
  get STORAGE_ON() {
    return flags.storage
  },
}))

const ME = '0123456789abcdef0123456789abcdef'
const TILE = { x: 60, y: 50 }
const noop = (): void => undefined

function markup(overlay: OverlayId, chestTile: { x: number; y: number } | null = null): string {
  const farm = createFarm(1)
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
      shopResult: null,
      pack: null,
      reducedMotion: true,
      shipResult: null,
      boardResult: null,
      chestTile,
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
})
