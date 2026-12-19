import { describe, expect, it } from 'vitest'
import { addPlayer, makeState, setCrop, setEnergy } from '../engine/test-helpers.ts'
import { createHoverTracker } from './input/mouse.ts'
import { createInputRouter } from './input/router.ts'
import { computeCamera, TILE_PX } from './camera.ts'
import { chooseTarget, contextAction, interactResult, reachTiles, ringTiles } from './target.ts'
import { BIN_TILE, BOARD_TILE } from '../engine/index.ts'
import type { Facing, TileXY } from '../engine/index.ts'

function stateWith(tile: TileXY, facing: Facing, asleep = false) {
  const state = makeState()
  addPlayer(state, 'p', { tile, facing, asleep })
  return state
}

describe('chooseTarget (FU-AC-7)', () => {
  it('returns the hovered tile in reach', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(chooseTarget(s, 'p', { x: 21, y: 14 })).toEqual({ x: 21, y: 14 })
    expect(chooseTarget(s, 'p', { x: 20, y: 15 })).toEqual({ x: 20, y: 15 })
  })

  it('falls back to the faced tile with no hover, and ignores a hover at distance 2', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(chooseTarget(s, 'p', null)).toEqual({ x: 20, y: 16 })
    expect(chooseTarget(s, 'p', { x: 22, y: 15 })).toEqual({ x: 20, y: 16 })
    expect(chooseTarget(s, 'p', { x: 20, y: 13 })).toEqual({ x: 20, y: 16 })
  })

  it('gives null for an absent player', () => {
    expect(chooseTarget(makeState(), 'p', { x: 1, y: 1 })).toBeNull()
  })

  it('a movement key clears hover, so the target goes back to the faced tile', () => {
    const s = stateWith({ x: 20, y: 15 }, 'left')
    const cam = computeCamera(1440, 900, null)
    const hover = createHoverTracker()
    const size = cam.zoom * TILE_PX
    hover.move(cam, 21 * size + 1 - cam.offsetX, 15 * size + 1 - cam.offsetY)
    expect(chooseTarget(s, 'p', hover.get())).toEqual({ x: 21, y: 15 })
    const router = createInputRouter({ enabled: true })
    const res = router.key({ type: 'down', code: 'KeyD', repeat: false, ctrlKey: false, metaKey: false, altKey: false, inTextField: false })
    if (res.movementDown) hover.clear()
    expect(hover.get()).toBeNull()
    expect(chooseTarget(s, 'p', hover.get())).toEqual({ x: 19, y: 15 })
  })
})

describe('contextAction (FU-AC-8)', () => {
  it('ripe crop on the target gives harvest; an unripe one does not', () => {
    const s = stateWith({ x: 20, y: 15 }, 'right')
    setCrop(s, 21, 15, { kind: 'dewbulb', days: 3 })
    expect(contextAction(s, 'p', { x: 21, y: 15 })).toBe('harvest')
    setCrop(s, 21, 15, { kind: 'dewbulb', days: 2 })
    expect(contextAction(s, 'p', { x: 21, y: 15 })).toBe('none')
    setCrop(s, 21, 15, { kind: 'dewbulb', days: 3, withered: true })
    expect(contextAction(s, 'p', { x: 21, y: 15 })).toBe('none')
  })

  it('door, counter and bin targets give sleep, shop and ship', () => {
    expect(contextAction(stateWith({ x: 5, y: 5 }, 'up'), 'p', { x: 5, y: 4 })).toBe('sleep')
    expect(contextAction(stateWith({ x: 14, y: 4 }, 'up'), 'p', { x: 14, y: 3 })).toBe('shop')
    expect(contextAction(stateWith({ x: BIN_TILE.x, y: BIN_TILE.y + 1 }, 'up'), 'p', BIN_TILE)).toBe('ship')
  })

  it('facing soil next to the bin gives ship; nothing near gives none', () => {
    expect(contextAction(stateWith({ x: BIN_TILE.x, y: BIN_TILE.y + 1 }, 'down'), 'p', { x: BIN_TILE.x, y: BIN_TILE.y + 2 })).toBe('ship')
    expect(contextAction(stateWith({ x: 20, y: 15 }, 'down'), 'p', { x: 20, y: 16 })).toBe('none')
    expect(contextAction(stateWith({ x: 20, y: 15 }, 'down'), 'p', null)).toBe('none')
  })

  it('the board gives orders when faced or near; beside the counter the shop still comes first', () => {
    expect(contextAction(stateWith({ x: 16, y: 5 }, 'up'), 'p', BOARD_TILE)).toBe('orders')
    expect(contextAction(stateWith({ x: 16, y: 5 }, 'down'), 'p', { x: 16, y: 6 })).toBe('orders')
    expect(contextAction(stateWith({ x: 15, y: 4 }, 'right'), 'p', BOARD_TILE)).toBe('orders')
    expect(contextAction(stateWith({ x: 15, y: 4 }, 'down'), 'p', { x: 15, y: 5 })).toBe('shop')
    expect(interactResult(stateWith({ x: 16, y: 5 }, 'up'), 'p', BOARD_TILE)).toEqual({ kind: 'open', overlay: 'board' })
  })

  it('falls back in the order door, counter, bin', () => {
    // (4,5) and (6,5) reach the door only; nothing reaches both a station pair, so check each alone.
    expect(contextAction(stateWith({ x: 6, y: 5 }, 'down'), 'p', { x: 6, y: 6 })).toBe('sleep')
    expect(contextAction(stateWith({ x: 13, y: 4 }, 'down'), 'p', { x: 13, y: 5 })).toBe('shop')
  })
})

describe('interactResult', () => {
  it('asleep sends wake', () => {
    const s = stateWith({ x: 5, y: 5 }, 'up', true)
    expect(interactResult(s, 'p', { x: 5, y: 4 })).toEqual({ kind: 'send', action: { type: 'wake' } })
  })

  it('harvest sends harvest at the target; stations open their overlay; none does nothing', () => {
    const s = stateWith({ x: 20, y: 15 }, 'right')
    setCrop(s, 21, 15, { kind: 'sunpod', days: 4 })
    expect(interactResult(s, 'p', { x: 21, y: 15 })).toEqual({ kind: 'send', action: { type: 'harvest', tx: 21, ty: 15 } })
    expect(interactResult(s, 'p', { x: 20, y: 16 })).toEqual({ kind: 'none' })
    expect(interactResult(stateWith({ x: 5, y: 5 }, 'up'), 'p', { x: 5, y: 4 })).toEqual({ kind: 'open', overlay: 'sleep' })
    expect(interactResult(stateWith({ x: 14, y: 4 }, 'up'), 'p', { x: 14, y: 3 })).toEqual({ kind: 'open', overlay: 'shop' })
    expect(interactResult(stateWith({ x: BIN_TILE.x, y: BIN_TILE.y + 1 }, 'down'), 'p', { x: BIN_TILE.x, y: BIN_TILE.y + 2 })).toEqual({ kind: 'open', overlay: 'shipping' })
    expect(interactResult(makeState(), 'p', null)).toEqual({ kind: 'none' })
  })
})

describe('ringTiles (almanac.md rule 17.11)', () => {
  it('rings the soil a growing mistcup waters, and nothing once it is ripe', () => {
    const s = stateWith({ x: 10, y: 9 }, 'down')
    setCrop(s, 10, 10, { kind: 'mistcup', days: 1 })
    expect(ringTiles(s, { x: 10, y: 10 })).toHaveLength(9)
    // Row 5 is the path, which needs no water.
    setCrop(s, 10, 6, { kind: 'mistcup', days: 1 })
    expect(ringTiles(s, { x: 10, y: 6 }).map((t) => t.y).sort()).toEqual([6, 6, 6, 7, 7, 7])
    setCrop(s, 10, 10, { kind: 'mistcup', days: 5 })
    expect(ringTiles(s, { x: 10, y: 10 })).toEqual([])
    expect(ringTiles(s, null)).toEqual([])
  })
})

describe('reachTiles (almanac.md rule 9.4)', () => {
  it('is every tile a wide tool would change, and the target alone when the action is refused', () => {
    const s = stateWith({ x: 10, y: 9 }, 'down')
    const target = { x: 10, y: 10 }
    expect(reachTiles(s, 'p', target)).toEqual([target])
    s.upgrades.hoe = 2
    expect(reachTiles(s, 'p', target)).toEqual([target, { x: 9, y: 10 }, { x: 11, y: 10 }])
    setEnergy(s, 'p', 0)
    expect(reachTiles(s, 'p', target)).toEqual([target])
    expect(reachTiles(s, 'p', null)).toEqual([])
  })
})
