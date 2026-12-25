// CL-AC-16 and SK-AC-3: objects, chests, pens, trees and rail fences block a step like walls (specs/farm/clearing.md rule 3.8, stock.md
// rule 1.7). Apart from movement.test.ts because the switches are on for the whole file.
import { describe, expect, it, vi } from 'vitest'
import { isStepping } from './common.ts'
import { MAP_W, SETTING_VALUES, UNITS_PER_TILE } from './constants.ts'
import { advance } from './farm.ts'
import { tileIndex } from './map.ts'
import { generatedObject } from './objects.ts'
import { penTiles } from './stock.ts'
import { addPlayer, centreOf, cloneState, emptySlots, makeState, playerOf, setPlot } from './test-helpers.ts'
import type { Axis, Facing, FarmState, Intent, TileXY, WorldSettings } from './types.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), OVERGROWTH_ON: true, PENS_ON: true, ORCHARD_ON: true, DECOR_ON: true }))

const DIRECTIONS: [Facing, Axis, Axis][] = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]]
const START: TileXY = { x: 10, y: 10 }
/** Longer than a step at the slowest speed. */
const LONG = 1000

function move(dx: Axis, dy: Axis, run = false, t = 0): Intent {
  return { type: 'move', t, playerId: 'p1', dx, dy, run }
}
function putPen(state: FarmState, corner: TileXY | undefined): void {
  if (corner !== undefined) state.pens[String(tileIndex(corner.x, corner.y))] = { species: null, trough: 0, animals: [] }
}
/** The top-left tile of a pen ahead of the player, moved one tile along its near side, so tile `key` is a corner. */
function penCorner(key: string, facing: Facing, side: -1 | 1): TileXY | undefined {
  const along = facing === 'up' || facing === 'down' ? { x: side, y: 0 } : { x: 0, y: side }
  return penTiles(facing, (Number(key) % MAP_W) + along.x, Math.floor(Number(key) / MAP_W) + along.y)[0]
}
function farm(tile: TileXY, facing: Facing, settings: Partial<WorldSettings> = { overgrowth: 'off' }) {
  const state = makeState({ settings })
  return { state, p: addPlayer(state, 'p1', { tile, facing }) }
}

describe.each(SETTING_VALUES.moveSpeed)('objects, chests and fixtures at %s speed', (moveSpeed) => {
  const blockers: [string, (state: FarmState, key: string, facing: Facing) => void][] = [
    ['an object', (state, key) => (state.objects[key] = { kind: 'weed', hp: 1 })],
    ['a chest', (state, key) => (state.chests[key] = emptySlots())],
    ['a sapling', (state, key) => (state.trees[key] = { kind: 'veilpear', days: 0 })],
    ['a ripe tree', (state, key) => (state.trees[key] = { kind: 'frostmedlar', days: 10 })],
    ['a rail fence', (state, key) => (state.decor[key] = 'railFence')],
    // Away from the player, so the step meets the middle of its near side; the sides below meet its corners.
    ['a pen', (state, key, facing) => putPen(state, penTiles(facing, Number(key) % MAP_W, Math.floor(Number(key) / MAP_W))[0])],
    ['the first corner of a pen', (state, key, facing) => putPen(state, penCorner(key, facing, -1))],
    ['the last corner of a pen', (state, key, facing) => putPen(state, penCorner(key, facing, 1))],
  ]
  for (const [name, put] of blockers) {
    it(`CL-AC-16 SK-AC-3 a step into ${name} does not start, in any direction, walking or running, in one call or in chunks`, () => {
      for (const [facing, dx, dy] of DIRECTIONS) {
        for (const run of [false, true]) {
          // Two tiles off, so the first step is free and the held key meets it at a centre.
          const { state, p } = farm(START, facing, { overgrowth: 'off', moveSpeed })
          put(state, String(tileIndex(START.x + 2 * dx, START.y + 2 * dy)), facing)
          const chunked = cloneState(state)
          const log = [move(dx, dy, run)]
          advance(state, log, LONG)
          expect(p).toMatchObject({ ...centreOf({ x: START.x + dx, y: START.y + dy }), facing })
          expect(isStepping(p)).toBe(false)
          for (let end = 10; end <= LONG; end += 10) advance(chunked, end === 10 ? log : [], end)
          expect(chunked).toEqual(state)
        }
      }
    })
  }

  it.each(['fieldGate', 'paver'] as const)('SK-AC-3 %s changes no step, in any direction, walking or running', (decor) => {
    for (const [facing, dx, dy] of DIRECTIONS) {
      for (const run of [false, true]) {
        const bare = farm(START, facing, { overgrowth: 'off', moveSpeed }).state
        const state = cloneState(bare)
        for (const steps of [1, 2]) state.decor[String(tileIndex(START.x + steps * dx, START.y + steps * dy))] = decor
        for (let end = 10; end <= LONG; end += 10) {
          for (const s of [state, bare]) advance(s, end === 10 ? [move(dx, dy, run)] : [], end)
          expect(state.players).toEqual(bare.players)
        }
        const { x, y } = playerOf(state, 'p1')
        const from = centreOf(START)
        expect(Math.abs(x - from.x) + Math.abs(y - from.y)).toBeGreaterThan(2 * UNITS_PER_TILE) // past both
      }
    }
  })
})

describe('what does not block', () => {
  const next = String(tileIndex(START.x + 1, START.y))
  const walkRight = (state: FarmState): void => void advance(state, [move(1, 0), move(0, 0, false, 10)], LONG)

  it('a cleared tile, a plot over an object, and a tile whose object goes away while the key is held', () => {
    const cleared = farm(START, 'right')
    cleared.state.objects[next] = null
    walkRight(cleared.state)
    const plot = farm(START, 'right')
    plot.state.objects[next] = { kind: 'rock', hp: 2 }
    setPlot(plot.state, START.x + 1, START.y)
    walkRight(plot.state)
    const held = farm(START, 'right')
    held.state.objects[next] = { kind: 'rock', hp: 2 }
    advance(held.state, [move(1, 0)], LONG)
    expect(held.p.x).toBe(centreOf(START).x)
    held.state.objects[next] = null
    advance(held.state, [move(0, 0, false, LONG + 10)], 2 * LONG)
    for (const { p } of [cleared, plot, held]) expect(p).toMatchObject(centreOf({ x: START.x + 1, y: START.y }))
  })

  it('a step that has started ends on its tile although something stands there by then', () => {
    const { state, p } = farm(START, 'right')
    advance(state, [move(1, 0), move(0, 0, false, 10)], 50)
    state.objects[next] = { kind: 'rock', hp: 2 }
    advance(state, [], LONG)
    expect(p).toMatchObject(centreOf({ x: START.x + 1, y: START.y }))
  })
})

it('an object that only the seed puts there blocks until its mark is null', () => {
  // Rule 3.13a: on `light` with seed 1, (41,11) is free and (42,11) is a rock.
  const { state, p } = farm({ x: 41, y: 11 }, 'right', { overgrowth: 'light' })
  expect(generatedObject(state, tileIndex(42, 11))?.kind).toBe('rock')
  advance(state, [move(1, 0)], LONG)
  expect(p).toMatchObject(centreOf({ x: 41, y: 11 }))
  state.objects[String(tileIndex(42, 11))] = null
  advance(state, [move(0, 0, false, LONG + 10)], 2 * LONG)
  expect(p).toMatchObject(centreOf({ x: 42, y: 11 }))
})
