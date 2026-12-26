import { describe, expect, it } from 'vitest'
import { claimedTile, isStepping } from './common.ts'
import { advance as engineAdvance, validateIntent } from './farm.ts'
import { facingFor, movePlayers, stepBack, stepPlayer } from './movement.ts'
import { MOVE_SPEED_UNITS, RUN_SPEED_UNITS, SETTING_VALUES, TICK_MS, UNITS_PER_TILE } from './constants.ts'
import { tileIndex } from './map.ts'
import { addPlayer, makeState, playerOf, setCrop } from './test-helpers.ts'
import type { Axis, Facing, FarmState, Intent, TileXY, WorldSettings } from './types.ts'

const SPEEDS = SETTING_VALUES.moveSpeed
/** Time per tile at normal speed; the times in these tests are written for it. */
const NORMAL_STEP_MS = 250

function move(t: number, playerId: string, dx: Axis, dy: Axis, run = false): Intent {
  return { type: 'move', t, playerId, dx, dy, run }
}

/** Fixtures at one move speed. `advance` stretches all times by the speed's time per tile (AL-AC-44). */
function world(moveSpeed: WorldSettings['moveSpeed']) {
  const speed = MOVE_SPEED_UNITS[moveSpeed]
  const stepTicks = Math.ceil(UNITS_PER_TILE / speed)
  const ticks = (t: number): number => (t * stepTicks) / NORMAL_STEP_MS
  const farm = () => makeState({ settings: { moveSpeed } })
  return {
    speed,
    stepTicks,
    farm,
    /** A farm with p1 on an open soil tile. */
    at(tile: TileXY = { x: 10, y: 10 }, facing: Facing = 'down') {
      const state = farm()
      return { state, p: addPlayer(state, 'p1', { tile, facing }) }
    },
    advance: (state: FarmState, log: readonly Intent[], untilMs: number) =>
      engineAdvance(state, log.map((i) => ({ ...i, t: Math.floor(ticks(i.t)) * TICK_MS })), Math.ceil(ticks(untilMs)) * TICK_MS),
  }
}

function centre(tile: TileXY): [number, number] {
  return [tile.x * 1000 + 500, tile.y * 1000 + 500]
}

function pos(state: FarmState, id: string): [number, number] {
  const p = playerOf(state, id)
  return [p.x, p.y]
}

describe('time per tile (almanac.md rule 14.13)', () => {
  it('AL-AC-44 a step takes 40, 25, 20 or 13 ticks and ends exactly on the centre', () => {
    const ticks = SPEEDS.map((moveSpeed) => {
      const state = makeState({ settings: { moveSpeed } })
      const p = addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'right' })
      p.moveX = 1
      let n = 0
      do {
        stepPlayer(state, p)
        n++
      } while (isStepping(p))
      expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
      return n
    })
    expect(ticks).toEqual([40, 25, 20, 13])
  })
})

describe.each(SPEEDS)('steps (rules 6.5 to 6.8), %s speed', (moveSpeed) => {
  const { at, advance, speed } = world(moveSpeed)

  it('G-AC-26 a held key covers one tile per step time in each direction, with no pause at centres', () => {
    const cases: [Facing, Axis, Axis][] = [
      ['right', 1, 0],
      ['left', -1, 0],
      ['down', 0, 1],
      ['up', 0, -1],
    ]
    for (const [facing, dx, dy] of cases) {
      const { state, p } = at({ x: 10, y: 10 }, facing)
      advance(state, [move(0, 'p1', dx, dy)], NORMAL_STEP_MS * 4)
      // Four tiles plus the units moved when the intent applied.
      expect([p.x, p.y]).toEqual([10500 + dx * (4000 + speed), 10500 + dy * (4000 + speed)])
    }
  })

  it('G-AC-26 letting go mid-step finishes the step and stops on the centre', () => {
    const { state, p } = at(undefined, 'right')
    advance(state, [move(0, 'p1', 1, 0), move(50, 'p1', 0, 0)], 60)
    expect(isStepping(p)).toBe(true)
    advance(state, [], 2000)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
    expect(isStepping(p)).toBe(false)
  })

  it('G-AC-26 a tap is exactly one tile, even when the stop applies in the same tick', () => {
    const { state, p } = at(undefined, 'right')
    advance(state, [move(0, 'p1', 1, 0), move(0, 'p1', 0, 0)], 1000)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
  })

  it('G-AC-27 from standing a new direction only turns; asking again walks', () => {
    const { state, p } = at(undefined, 'down')
    advance(state, [move(0, 'p1', 1, 0)], 1000)
    expect(p).toMatchObject({ x: 10500, y: 10500, facing: 'right', moveX: 0, moveY: 0 })
    advance(state, [move(1000, 'p1', 1, 0), move(1010, 'p1', 0, 0)], 2000)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
  })

  it('G-AC-27 a new direction while walking turns at the next centre, with no pause', () => {
    const { state, p } = at(undefined, 'right')
    advance(state, [move(0, 'p1', 1, 0), move(100, 'p1', 0, 1)], 110)
    expect(p.facing).toBe('right')
    advance(state, [], 260)
    expect(p.facing).toBe('down')
    expect(p.x).toBe(11500)
    expect(p.y).toBeGreaterThan(10500)
  })

  it('a reversal mid-step finishes the step first', () => {
    const { state, p } = at(undefined, 'right')
    advance(state, [move(0, 'p1', 1, 0), move(50, 'p1', -1, 0), move(300, 'p1', 0, 0)], 2000)
    expect([p.x, p.y]).toEqual(centre({ x: 10, y: 10 }))
    expect(p.facing).toBe('left')
  })

  it('G-AC-27 a turn tapped while a step finishes is kept and made at its end, for every facing', () => {
    const dirs: Record<Facing, [Axis, Axis]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
    for (const from of Object.keys(dirs) as Facing[]) {
      for (const to of Object.keys(dirs) as Facing[]) {
        const { state, p } = at(undefined, from)
        const tap = (t: number, d: Facing): Intent[] => [move(t, 'p1', ...dirs[d]), move(t + 40, 'p1', 0, 0)]
        advance(state, [...tap(0, from), ...tap(100, to), move(200, 'p1', 0, 0)], 220)
        expect(p.facing).toBe(from)
        advance(state, [], 2000)
        const [dx, dy] = dirs[from]
        expect([p.x, p.y]).toEqual(centre({ x: 10 + dx, y: 10 + dy }))
        expect(p).toMatchObject({ facing: to, moveX: 0, moveY: 0 })
      }
    }
  })

  it('a kept turn gives way to a new press', () => {
    const { state, p } = at(undefined, 'right')
    const log = [move(0, 'p1', 1, 0), move(50, 'p1', 0, -1), move(90, 'p1', 0, 0), move(120, 'p1', 1, 0), move(300, 'p1', 0, 0)]
    advance(state, log, 2000)
    expect([p.x, p.y]).toEqual(centre({ x: 12, y: 10 }))
    expect(p.facing).toBe('right')
  })

  it('rule 6.9 falling asleep mid-step and waking on a tile now in use: both can walk off', () => {
    const { state, p } = at({ x: 4, y: 5 }, 'right')
    advance(state, [move(0, 'p1', 1, 0), { type: 'sleep', t: 50, playerId: 'p1' }], 60)
    expect(p.asleep).toBe(false) // alone, the day ended at once
    const two = at({ x: 4, y: 5 }, 'right')
    const b = addPlayer(two.state, 'p2', { tile: { x: 6, y: 5 }, facing: 'left' })
    const log: Intent[] = [
      move(0, 'p1', 1, 0),
      { type: 'sleep', t: 50, playerId: 'p1' },
      move(60, 'p2', -1, 0),
      move(70, 'p2', 0, 0),
      { type: 'wake', t: 1000, playerId: 'p1' },
    ]
    advance(two.state, log, 1500)
    expect([two.p.x, b.x]).toEqual([5500, 5500])
    advance(two.state, [move(1500, 'p1', 1, 0), move(1510, 'p1', 0, 0)], 2500)
    expect([two.p.x, b.x]).toEqual([6500, 5500])
  })

  it('an asleep player does not move and its move is rejected asleep', () => {
    const { state, p } = at(undefined, 'right')
    p.moveX = 1
    p.asleep = true
    stepPlayer(state, p)
    movePlayers(state)
    expect(p.x).toBe(10500)
    expect(validateIntent(state, move(0, 'p1', 1, 0))).toBe('asleep')
    expect(validateIntent(state, move(0, 'nobody', 1, 0))).toBe('unknownPlayer')
  })
})

describe('running (rule 6.11, G-AC-55)', () => {
  const { at } = world('normal')
  const advance = engineAdvance
  const RUN_SPEED = RUN_SPEED_UNITS.normal
  const RUN_TILE_MS = Math.ceil(UNITS_PER_TILE / RUN_SPEED) * TICK_MS

  it('almanac.md 14.13 at every move speed running is never slower than walking, and a tile never takes 125 ms or less', () => {
    for (const speed of SPEEDS) {
      const { state, p } = world(speed).at(undefined, 'right')
      const x = p.x
      engineAdvance(state, [move(0, 'p1', 1, 0, true)], 10)
      // The intent and the tick each move the player once.
      expect(p.x - x).toBe(2 * RUN_SPEED_UNITS[speed])
      expect(RUN_SPEED_UNITS[speed]).toBeGreaterThanOrEqual(MOVE_SPEED_UNITS[speed])
      expect(Math.ceil(UNITS_PER_TILE / RUN_SPEED_UNITS[speed]) * TICK_MS).toBeGreaterThan(125)
    }
  })

  it('a tile takes 14 ticks, with every step ending exactly on a centre', () => {
    expect(RUN_TILE_MS).toBe(140)
    for (const [facing, dx, dy] of [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]] as [Facing, Axis, Axis][]) {
      const { state, p } = at(undefined, facing)
      // The first tile is one tick shorter: the intent itself moves the player once.
      advance(state, [move(0, 'p1', dx, dy, true)], RUN_TILE_MS - TICK_MS)
      expect([p.x, p.y]).toEqual(centre({ x: 10 + dx, y: 10 + dy }))
      advance(state, [], state.time + 3 * RUN_TILE_MS)
      expect([p.x, p.y]).toEqual(centre({ x: 10 + 4 * dx, y: 10 + 4 * dy }))
    }
  })

  it('switching run on or off mid-step changes the speed at once and still ends on a centre', () => {
    const { state, p } = at(undefined, 'right')
    advance(state, [move(0, 'p1', 1, 0)], 50)
    let x = p.x
    advance(state, [move(50, 'p1', 1, 0, true)], 60)
    expect(p.x - x).toBe(RUN_SPEED)
    x = p.x
    advance(state, [move(60, 'p1', 1, 0, false)], 70)
    expect(p.x - x).toBe(MOVE_SPEED_UNITS.normal)
    advance(state, [move(70, 'p1', 0, 0)], 1000)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
  })

  it('letting go finishes the step at the running pace; it costs no energy', () => {
    const { state, p } = at(undefined, 'right')
    const { energy } = p
    advance(state, [move(0, 'p1', 1, 0, true), move(10, 'p1', 0, 0)], RUN_TILE_MS - TICK_MS)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
    expect(p.energy).toBe(energy)
  })

  it('a runner stops behind an awake player and at a wall', () => {
    const { state, p } = at(undefined, 'right')
    addPlayer(state, 'p2', { tile: { x: 13, y: 10 } })
    advance(state, [move(0, 'p1', 1, 0, true)], 2000)
    expect([p.x, p.y]).toEqual(centre({ x: 12, y: 10 }))
    const wall = at({ x: 4, y: 5 }, 'left')
    advance(wall.state, [move(0, 'p1', -1, 0, true)], 2000)
    expect([wall.p.x, wall.p.y]).toEqual(centre({ x: 1, y: 5 }))
  })

  it('sleep and a day end clear run', () => {
    const { state, p } = at({ x: 4, y: 5 }, 'right')
    const b = addPlayer(state, 'p2', { tile: { x: 12, y: 10 }, facing: 'right' })
    advance(state, [move(0, 'p1', 1, 0, true), move(0, 'p2', 1, 0, true), { type: 'sleep', t: 50, playerId: 'p1' }], 60)
    expect([p.asleep, p.run, b.run]).toEqual([true, false, true])
    advance(state, [{ type: 'leave', t: 60, playerId: 'p1' }], 70)
    advance(state, [], 480000)
    expect(b).toMatchObject({ run: false, moveX: 0 })
  })
})

describe.each(SPEEDS)('what blocks a step (rule 6.3), %s speed', (moveSpeed) => {
  const { at, advance, speed, farm } = world(moveSpeed)

  it('G-AC-27 walls, the door and the fence stop a step before it starts', () => {
    const up = at({ x: 4, y: 5 }, 'up')
    advance(up.state, [move(0, 'p1', 0, -1)], 1000)
    expect([up.p.x, up.p.y]).toEqual(centre({ x: 4, y: 5 }))
    const door = at({ x: 5, y: 5 }, 'up')
    advance(door.state, [move(0, 'p1', 0, -1)], 1000)
    expect([door.p.x, door.p.y]).toEqual(centre({ x: 5, y: 5 }))
    const left = at({ x: 4, y: 5 }, 'left')
    advance(left.state, [move(0, 'p1', -1, 0)], 5000)
    expect([left.p.x, left.p.y]).toEqual(centre({ x: 1, y: 5 }))
  })

  it('walking into a wall and then along it needs no second press', () => {
    const { state, p } = at({ x: 4, y: 5 }, 'up')
    advance(state, [move(0, 'p1', 0, -1), move(100, 'p1', 1, 0), move(150, 'p1', 0, 0)], 1000)
    expect([p.x, p.y]).toEqual(centre({ x: 5, y: 5 }))
  })

  it('G-AC-28 a player walks across a plot with a crop', () => {
    const { state, p } = at(undefined, 'right')
    setCrop(state, 11, 10, { kind: 'dewbulb', days: 3 })
    setCrop(state, 12, 10, { kind: 'dewbulb', days: 1, withered: true })
    advance(state, [move(0, 'p1', 1, 0), move(600, 'p1', 0, 0)], 1000)
    expect([p.x, p.y]).toEqual(centre({ x: 13, y: 10 }))
  })

  it('G-AC-28 an awake player blocks; an asleep one does not', () => {
    const { state, p } = at(undefined, 'right')
    const b = addPlayer(state, 'p2', { tile: { x: 12, y: 10 } })
    advance(state, [move(0, 'p1', 1, 0)], 1000)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
    b.asleep = true
    advance(state, [move(1000, 'p1', 0, 0), move(1000, 'p1', 1, 0), move(1010, 'p1', 0, 0)], 2000)
    expect([p.x, p.y]).toEqual(centre({ x: 12, y: 10 }))
  })

  it('G-AC-28 head-on players both stop, on neighbouring tiles', () => {
    const { state } = at({ x: 10, y: 10 }, 'right')
    addPlayer(state, 'p2', { tile: { x: 13, y: 10 }, facing: 'left' })
    advance(state, [move(0, 'p1', 1, 0), move(0, 'p2', -1, 0)], 3000)
    expect([pos(state, 'p1'), pos(state, 'p2')]).toEqual([centre({ x: 11, y: 10 }), centre({ x: 12, y: 10 })])
  })

  it('G-AC-28 two players going for one tile: the earlier intent gets it', () => {
    for (const order of [['p1', 'p2'], ['p2', 'p1']] as const) {
      const { state } = at({ x: 10, y: 10 }, 'right')
      addPlayer(state, 'p2', { tile: { x: 12, y: 10 }, facing: 'left' })
      const dx = { p1: 1, p2: -1 } as const
      advance(state, order.map((id) => move(0, id, dx[id], 0)), 1000)
      expect(pos(state, order[0])).toEqual(centre({ x: 11, y: 10 }))
      expect(pos(state, order[1])).toEqual(centre({ x: order[1] === 'p1' ? 10 : 12, y: 10 }))
    }
  })

  it('G-AC-28 a follower walks in line right behind a leader, whichever id comes first', () => {
    for (const [leader, follower] of [['a', 'b'], ['b', 'a']] as const) {
      const state = farm()
      addPlayer(state, leader, { tile: { x: 11, y: 10 }, facing: 'right' })
      addPlayer(state, follower, { tile: { x: 10, y: 10 }, facing: 'right' })
      advance(state, [move(0, leader, 1, 0), move(0, follower, 1, 0)], 2000)
      const gap = playerOf(state, leader).x - playerOf(state, follower).x
      expect(gap).toBeGreaterThanOrEqual(1000)
      expect(gap).toBeLessThanOrEqual(1000 + 2 * speed)
    }
  })

  it('players sharing a tile after a wake can both walk off it', () => {
    const { state, p } = at(undefined, 'right')
    const b = addPlayer(state, 'p2', { tile: { x: 10, y: 10 }, facing: 'left' })
    advance(state, [move(0, 'p1', 1, 0), move(0, 'p2', -1, 0), move(10, 'p1', 0, 0), move(10, 'p2', 0, 0)], 1000)
    expect([p.x, b.x]).toEqual([11500, 9500])
  })

  it('four players walking at random never share a claimed tile or leave the walkable tiles', () => {
    const state = farm()
    const ids = ['a', 'b', 'c', 'd']
    ids.forEach((id, i) => addPlayer(state, id, { tile: { x: 9 + (i % 2), y: 1 + (i >> 1) } }))
    const dirs: [Axis, Axis][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]
    let seed = 7
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
    for (let i = 0; i < 3000; i++) {
      const id = ids[next(4)] as string
      // The low bits of this generator repeat quickly, so use the high ones for the direction.
      const [dx, dy] = dirs[Math.floor(next(5000) / 1000)] as [Axis, Axis]
      engineAdvance(state, [move(state.time, id, dx, dy)], state.time + 10 * (1 + next(12)))
      const claimed = ids.map((k) => claimedTile(playerOf(state, k))).map((t) => `${t.x},${t.y}`)
      expect(new Set(claimed).size).toBe(4)
      for (const k of ids) {
        const q = playerOf(state, k)
        const crossAxis = q.facing === 'left' || q.facing === 'right' ? q.y : q.x
        expect(crossAxis % 1000).toBe(500)
      }
    }
  })
})

describe('direction of a move (rule 6.4)', () => {
  const { at, advance } = world('normal')

  it('one component gives that direction; (0,0) keeps the facing', () => {
    for (const current of ['up', 'down', 'left', 'right'] as const) {
      expect(facingFor(current, 0, -1)).toBe('up')
      expect(facingFor(current, 0, 1)).toBe('down')
      expect(facingFor(current, -1, 0)).toBe('left')
      expect(facingFor(current, 1, 0)).toBe('right')
      expect(facingFor(current, 0, 0)).toBe(current)
    }
  })

  it('G-AC-27 a hand-made diagonal walks one axis only', () => {
    expect(facingFor('up', 1, -1)).toBe('up')
    expect(facingFor('down', 1, -1)).toBe('right')
    const { state, p } = at(undefined, 'right')
    advance(state, [move(0, 'p1', 1, 1), move(10, 'p1', 0, 0)], 1000)
    expect([p.x, p.y]).toEqual(centre({ x: 11, y: 10 }))
  })
})

describe('taking back a step (rule 6.12)', () => {
  const { at } = world('normal')
  const FROM = tileIndex(10, 10)
  const stop = { playerId: 'p1', dx: 0, dy: 0 } as const
  /** p1 walks right and has been `ms` in the step from (10,10) to (11,10). */
  function walking(ms: number, run = false) {
    const { state, p } = at(undefined, 'right')
    Object.assign(p, { moveX: 1, run })
    engineAdvance(state, [], ms)
    return { state, p }
  }

  it('puts the player back on the centre it left and changes nothing else', () => {
    const { state, p } = walking(150)
    const before = structuredClone(state)
    expect(stepBack(state, stop, FROM, 200)).toBe(true)
    expect(pos(state, 'p1')).toEqual(centre({ x: 10, y: 10 }))
    p.x = before.players['p1']?.x ?? 0
    expect(state).toEqual(before)
  })

  it('only within the time given, walking and running', () => {
    expect(stepBack(walking(200).state, stop, FROM, 200)).toBe(true)
    expect(stepBack(walking(210).state, stop, FROM, 200)).toBe(false)
    expect(stepBack(walking(100, true).state, stop, FROM, 100)).toBe(true)
    expect(stepBack(walking(110, true).state, stop, FROM, 100)).toBe(false)
  })

  it('only to the tile the step left, and only during a step', () => {
    for (const from of [tileIndex(9, 10), tileIndex(11, 10), tileIndex(10, 9)]) expect(stepBack(walking(50).state, stop, from, 200)).toBe(false)
    expect(stepBack(walking(0).state, stop, FROM, 200)).toBe(false)
    expect(stepBack(walking(250).state, stop, FROM, 200)).toBe(false)
    expect(stepBack(walking(50).state, { ...stop, playerId: 'nobody' }, FROM, 200)).toBe(false)
  })

  it('for a turn, but not for the direction the step already has', () => {
    expect(stepBack(walking(50).state, { playerId: 'p1', dx: 0, dy: -1 }, FROM, 200)).toBe(true)
    expect(stepBack(walking(50).state, { playerId: 'p1', dx: -1, dy: 0 }, FROM, 200)).toBe(true)
    expect(stepBack(walking(50).state, { playerId: 'p1', dx: 1, dy: 0 }, FROM, 200)).toBe(false)
  })

  it('never onto a tile another player or an object has taken since', () => {
    const taken = walking(50)
    addPlayer(taken.state, 'p2', { tile: { x: 10, y: 10 }, facing: 'up' })
    expect(stepBack(taken.state, stop, FROM, 200)).toBe(false)
    const built = walking(50)
    built.state.chests[String(FROM)] = []
    expect(stepBack(built.state, stop, FROM, 200)).toBe(false)
  })

  it('never after the player did something else during the step', () => {
    const { state } = walking(100)
    expect(stepBack(state, stop, FROM, 200, 10)).toBe(false)
    expect(stepBack(state, stop, FROM, 200, 0)).toBe(true)
  })
})
