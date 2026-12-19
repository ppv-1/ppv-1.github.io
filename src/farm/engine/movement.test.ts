import { describe, expect, it } from 'vitest'
import { advance, validateIntent } from './farm.ts'
import { boxCollides, facingFor, movePlayers, stepPlayer } from './movement.ts'
import { DIAGONAL_SPEED, PLAYER_SPEED } from './constants.ts'
import { addPlayer, makeState, playerOf, setCrop } from './test-helpers.ts'
import type { Axis, Facing, FarmState, Intent } from './types.ts'

function move(t: number, playerId: string, dx: Axis, dy: Axis): Intent {
  return { type: 'move', t, playerId, dx, dy }
}

/** Holds a direction from spawn 0 for `ticks` ticks and returns the player. */
function hold(dx: Axis, dy: Axis, ticks: number, state: FarmState = makeState()) {
  if (!state.players.p1) addPlayer(state, 'p1', { spawnIndex: 0 })
  advance(state, [move(state.time, 'p1', dx, dy)], state.time + ticks * 10)
  return playerOf(state, 'p1')
}

describe('speed (rule 6.2)', () => {
  it('G-AC-26 straight movement is 40 units per tick on each of the 4 axes', () => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
    ] as const) {
      const p = hold(dx, dy, 3)
      expect([p.x - 4500, p.y - 5500]).toEqual([dx * PLAYER_SPEED * 3, dy * PLAYER_SPEED * 3])
    }
    const state = makeState()
    const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    advance(state, [move(0, 'p1', 0, -1)], 30)
    expect(p.y).toBe(10500 - 3 * PLAYER_SPEED)
  })

  it('G-AC-26 diagonal movement is 28 units per axis per tick', () => {
    const state = makeState()
    const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    advance(state, [move(0, 'p1', -1, 1)], 40)
    expect([p.x, p.y]).toEqual([10500 - 4 * DIAGONAL_SPEED, 10500 + 4 * DIAGONAL_SPEED])
  })

  it('move (0,0) stops the player', () => {
    const state = makeState()
    const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    advance(state, [move(0, 'p1', 1, 0), move(20, 'p1', 0, 0)], 100)
    expect(p.x).toBe(10500 + 2 * PLAYER_SPEED)
  })

  it('an asleep player does not move and its move is rejected asleep', () => {
    const state = makeState()
    const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    p.moveX = 1
    p.asleep = true
    stepPlayer(p)
    movePlayers(state)
    expect(p.x).toBe(10500)
    expect(validateIntent(state, move(0, 'p1', 1, 0))).toBe('asleep')
    expect(validateIntent(state, move(0, 'nobody', 1, 0))).toBe('unknownPlayer')
  })
})

describe('collision (rules 6.1, 6.3, 6.6)', () => {
  it('boxCollides follows the half-open box', () => {
    expect(boxCollides(4500, 5500)).toBe(false)
    expect(boxCollides(4500, 5300)).toBe(false)
    expect(boxCollides(4500, 5299)).toBe(true)
    expect(boxCollides(1300, 5500)).toBe(false)
    expect(boxCollides(1299, 5500)).toBe(true)
    expect(boxCollides(-5000, -5000)).toBe(true)
  })

  it('G-AC-27 holding up from spawn 0 stops at y 5300 after 5 ticks', () => {
    const state = makeState()
    addPlayer(state, 'p1', { spawnIndex: 0 })
    advance(state, [move(0, 'p1', 0, -1)], 50)
    expect(playerOf(state, 'p1').y).toBe(5300)
    advance(state, [], 500)
    expect(playerOf(state, 'p1')).toMatchObject({ x: 4500, y: 5300 })
  })

  it('G-AC-27 holding left from spawn 0 stops at x 1300', () => {
    const p = hold(-1, 0, 200)
    expect([p.x, p.y]).toEqual([1300, 5500])
  })

  it('G-AC-27 holding up-right slides: y stops at 5300 while x keeps growing by 28 per tick', () => {
    const state = makeState()
    const p = addPlayer(state, 'p1', { spawnIndex: 0 })
    advance(state, [move(0, 'p1', 1, -1)], 80)
    expect(p.y).toBe(5300)
    expect(p.x).toBe(4500 + 8 * DIAGONAL_SPEED)
    advance(state, [], 120)
    expect(p.y).toBe(5300)
    expect(p.x).toBe(4500 + 12 * DIAGONAL_SPEED)
  })

  it('contact stops at the exact boundary even when the step overshoots it', () => {
    const state = makeState()
    const p = addPlayer(state, 'p1', { spawnIndex: 0 })
    p.y = 5310
    advance(state, [move(0, 'p1', 0, -1)], 10)
    expect(p.y).toBe(5300)
  })

  it('G-AC-28 two players at the same spot both move freely', () => {
    const state = makeState()
    const a = addPlayer(state, 'a', { tile: { x: 10, y: 10 } })
    const b = addPlayer(state, 'b', { tile: { x: 10, y: 10 } })
    advance(state, [move(0, 'a', 1, 0), move(0, 'b', -1, 0)], 50)
    expect(a.x).toBe(10500 + 5 * PLAYER_SPEED)
    expect(b.x).toBe(10500 - 5 * PLAYER_SPEED)
    const c = addPlayer(state, 'c', { tile: { x: 12, y: 12 } })
    const d = addPlayer(state, 'd', { tile: { x: 12, y: 13 } })
    advance(state, [move(50, 'c', 0, 1), move(50, 'd', 0, -1)], 150)
    expect(c.y).toBe(12500 + 10 * PLAYER_SPEED)
    expect(d.y).toBe(13500 - 10 * PLAYER_SPEED)
  })

  it('G-AC-28 a player walks across a plot with a crop', () => {
    const state = makeState()
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    setCrop(state, 12, 10, { kind: 'dewbulb', days: 1, withered: true })
    const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 } })
    advance(state, [move(0, 'p1', 1, 0)], 1000)
    expect(p.x).toBe(10500 + 100 * PLAYER_SPEED)
  })
})

describe('facing (rule 6.5)', () => {
  it('G-AC-29 straight moves set the facing; (0,0) keeps it', () => {
    const all: Facing[] = ['up', 'down', 'left', 'right']
    for (const current of all) {
      expect(facingFor(current, 0, -1)).toBe('up')
      expect(facingFor(current, 0, 1)).toBe('down')
      expect(facingFor(current, -1, 0)).toBe('left')
      expect(facingFor(current, 1, 0)).toBe('right')
      expect(facingFor(current, 0, 0)).toBe(current)
    }
  })

  it('G-AC-29 diagonals keep a matching facing, else take the horizontal one', () => {
    const cases: [Facing, Axis, Axis, Facing][] = [
      ['up', 1, -1, 'up'],
      ['right', 1, -1, 'right'],
      ['down', 1, -1, 'right'],
      ['left', 1, -1, 'right'],
      ['up', -1, -1, 'up'],
      ['left', -1, -1, 'left'],
      ['down', -1, -1, 'left'],
      ['right', -1, -1, 'left'],
      ['down', 1, 1, 'down'],
      ['right', 1, 1, 'right'],
      ['up', 1, 1, 'right'],
      ['left', 1, 1, 'right'],
      ['down', -1, 1, 'down'],
      ['left', -1, 1, 'left'],
      ['up', -1, 1, 'left'],
      ['right', -1, 1, 'left'],
    ]
    for (const [current, dx, dy, expected] of cases) expect(facingFor(current, dx, dy)).toBe(expected)
  })

  it('G-AC-29 a move intent updates facing through the engine', () => {
    const state = makeState()
    const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'down' })
    advance(state, [move(0, 'p1', -1, 0)], 10)
    expect(p.facing).toBe('left')
    advance(state, [move(10, 'p1', 0, 0)], 20)
    expect(p.facing).toBe('left')
    advance(state, [move(20, 'p1', 1, -1)], 30)
    expect(p.facing).toBe('right')
    advance(state, [move(30, 'p1', -1, -1)], 40)
    expect(p.facing).toBe('left')
  })
})
