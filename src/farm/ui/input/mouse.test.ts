import { describe, expect, it } from 'vitest'
import { addPlayer, makeState, setCrop } from '../../engine/test-helpers.ts'
import { BIN_TILE } from '../../engine/index.ts'
import type { Facing, TileXY } from '../../engine/index.ts'
import { computeCamera, TILE_PX } from '../camera.ts'
import { resolveCommand } from './dispatch.ts'
import { createHoverTracker, createWheelGate, cycleSlot, mouseClick, WHEEL_STEP_MS } from './mouse.ts'

function stateWith(tile: TileXY, facing: Facing, options: { asleep?: boolean; selectedSlot?: number } = {}) {
  const state = makeState()
  addPlayer(state, 'p', { tile, facing, ...options })
  return state
}

describe('mouse clicks (FU-AC-9)', () => {
  it('left click in reach sends useItem at that tile', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(mouseClick(s, 'p', { x: 21, y: 14 }, 0)).toEqual({ kind: 'send', action: { type: 'useItem', tx: 21, ty: 14 } })
  })

  it('right click runs the context action on that tile', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    setCrop(s, 19, 16, { kind: 'dewbulb', days: 3 })
    expect(mouseClick(s, 'p', { x: 19, y: 16 }, 2)).toEqual({ kind: 'send', action: { type: 'harvest', tx: 19, ty: 16 } })
    expect(mouseClick(stateWith({ x: BIN_TILE.x, y: BIN_TILE.y + 1 }, 'down'), 'p', BIN_TILE, 2)).toEqual({ kind: 'open', overlay: 'shipping' })
  })

  it('a tile out of reach sends nothing and asks for the outOfReach message', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(mouseClick(s, 'p', { x: 22, y: 15 }, 0)).toEqual({ kind: 'outOfReach' })
    expect(mouseClick(s, 'p', { x: 22, y: 15 }, 2)).toEqual({ kind: 'outOfReach' })
  })

  it('off the map, other buttons, an absent player give none; asleep: right wakes, left does nothing', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(mouseClick(s, 'p', null, 0)).toEqual({ kind: 'none' })
    expect(mouseClick(s, 'p', { x: 20, y: 16 }, 1)).toEqual({ kind: 'none' })
    expect(mouseClick(makeState(), 'p', { x: 1, y: 1 }, 0)).toEqual({ kind: 'none' })
    const asleep = stateWith({ x: 5, y: 5 }, 'up', { asleep: true })
    expect(mouseClick(asleep, 'p', { x: 5, y: 4 }, 2)).toEqual({ kind: 'send', action: { type: 'wake' } })
    expect(mouseClick(asleep, 'p', { x: 5, y: 4 }, 0)).toEqual({ kind: 'none' })
  })
})

describe('wheel and cycling (FU-AC-9)', () => {
  it('two wheel events 50 ms apart cycle once; a third after the gap cycles again', () => {
    const gate = createWheelGate()
    expect(WHEEL_STEP_MS).toBe(80)
    expect(gate.wheel(100, 1000)).toBe(1)
    expect(gate.wheel(100, 1050)).toBeNull()
    expect(gate.wheel(-3, 1080)).toBe(-1)
    expect(gate.wheel(0, 2000)).toBeNull()
  })

  it('cycle wraps 7 -> 0 and 0 -> 7', () => {
    expect(cycleSlot(7, 1)).toBe(0)
    expect(cycleSlot(0, -1)).toBe(7)
    expect(cycleSlot(3, 1)).toBe(4)
    expect(resolveCommand(stateWith({ x: 20, y: 15 }, 'down', { selectedSlot: 7 }), 'p', { kind: 'cycle', dir: 1 }, null)).toEqual({
      kind: 'send',
      action: { type: 'selectSlot', slot: 0 },
    })
    expect(resolveCommand(stateWith({ x: 20, y: 15 }, 'down'), 'p', { kind: 'cycle', dir: -1 }, null)).toEqual({
      kind: 'send',
      action: { type: 'selectSlot', slot: 7 },
    })
  })
})

describe('hover tracker', () => {
  it('follows screenToTile and clears', () => {
    const cam = computeCamera(1440, 900, null)
    const size = cam.zoom * TILE_PX
    const hover = createHoverTracker()
    expect(hover.move(cam, 3 * size - cam.offsetX, 7 * size - cam.offsetY)).toEqual({ x: 3, y: 7 })
    expect(hover.get()).toEqual({ x: 3, y: 7 })
    hover.clear()
    expect(hover.get()).toBeNull()
  })
})

describe('resolveCommand', () => {
  it('maps each command', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down')
    expect(resolveCommand(s, 'p', { kind: 'move', dx: 1, dy: -1 }, null)).toEqual({ kind: 'send', action: { type: 'move', dx: 1, dy: -1 } })
    expect(resolveCommand(s, 'p', { kind: 'slot', slot: 4 }, null)).toEqual({ kind: 'send', action: { type: 'selectSlot', slot: 4 } })
    expect(resolveCommand(s, 'p', { kind: 'use' }, null)).toEqual({ kind: 'send', action: { type: 'useItem', tx: 20, ty: 16 } })
    expect(resolveCommand(s, 'p', { kind: 'use' }, { x: 21, y: 15 })).toEqual({ kind: 'send', action: { type: 'useItem', tx: 21, ty: 15 } })
    expect(resolveCommand(s, 'p', { kind: 'use' }, { x: 23, y: 15 })).toEqual({ kind: 'send', action: { type: 'useItem', tx: 20, ty: 16 } })
    expect(resolveCommand(s, 'p', { kind: 'interact' }, null)).toEqual({ kind: 'none' })
    expect(resolveCommand(s, 'p', { kind: 'inventory' }, null)).toEqual({ kind: 'ui', command: 'inventory' })
    expect(resolveCommand(s, 'p', { kind: 'pause' }, null)).toEqual({ kind: 'ui', command: 'pause' })
    expect(resolveCommand(makeState(), 'p', { kind: 'use' }, null)).toEqual({ kind: 'none' })
  })

  it('interact while asleep sends wake (FU-AC-8)', () => {
    const s = stateWith({ x: 20, y: 15 }, 'down', { asleep: true })
    expect(resolveCommand(s, 'p', { kind: 'interact' }, null)).toEqual({ kind: 'send', action: { type: 'wake' } })
  })
})
