import { describe, expect, it, vi } from 'vitest'
import { advance, createFarm, DEFAULT_SETTINGS, MAP_W, SETTING_VALUES, tileAt, UNITS_PER_TILE, zeroTally } from '../engine/index.ts'
import type { FarmState, Player } from '../engine/index.ts'
import {
  correctionOffset,
  decayOffset,
  displayedPosition,
  predictLocal,
  prunePending,
  withinStep,
} from './predict.ts'

/** A tile in the new land, past 65535 units, and the one the seed test puts a cache on. */
const TX = 90
const TY = 30
const TILE = TY * MAP_W + TX
const SEEDED = 4242

vi.mock('../engine/constants.ts', async (original) => ({ ...(await original<object>()), OVERGROWTH_ON: true, WILD_SEEDS_ON: true, PENS_ON: true, ORCHARD_ON: true, DECOR_ON: true, MACHINES_ON: true, SKILLS_ON: true }))
// Stands in for the seed's draw, so the test sees whether the prediction passes the farm's seed on.
vi.mock('../engine/caches.ts', async (original) => ({
  ...(await original<object>()),
  cacheObject: (state: { seed: number }, tile: number) => (state.seed === SEEDED && tile === TILE ? { kind: 'cache', hp: 3 } : null),
}))

function player(over: Partial<Player> = {}): Player {
  return {
    id: 'p1',
    name: 'Ada',
    inventory: Array.from({ length: 24 }, () => null),
    selectedSlot: 0,
    energy: 100,
    today: zeroTally(),
    thisSeason: zeroTally(),
    thisYear: zeroTally(),
    coat: 'own',
    casts: 0,
    line: null,
    x: 4500,
    y: 5500,
    facing: 'right',
    moveX: 0,
    moveY: 0,
    run: false,
    asleep: false,
    spawnIndex: 0,
    ...over,
  }
}

/** Walks and runs a player on `farm` through the engine and expects the prediction to match at every moment. */
function expectEngineSteps(farm: FarmState, label: string): void {
  advance(farm, [{ type: 'join', t: 0, playerId: 'p1', name: 'Ada', record: null }], 1000)
  const base = structuredClone(farm.players['p1'] as Player)
  const moves = [{ seq: 1, dx: 1 as const, dy: 0 as const, run: false, ct: 1000 }, { seq: 2, dx: 1 as const, dy: 0 as const, run: true, ct: 1100 }, { seq: 3, dx: 0 as const, dy: 1 as const, run: false, ct: 1570 }, { seq: 4, dx: 0 as const, dy: 0 as const, run: false, ct: 1900 }]
  const positions = new Set<number>()
  for (let t = 1010; t <= 2500; t += 90) {
    const truth = structuredClone(farm)
    const sent = moves.filter((m) => m.ct < t)
    advance(truth, sent.map((m) => ({ type: 'move' as const, t: m.ct, playerId: 'p1', dx: m.dx, dy: m.dy, run: m.run })), t)
    expect(predictLocal(base, sent, 1000, t, [], farm), `${label} at ${t}`).toEqual(truth.players['p1'])
    positions.add(truth.players['p1']?.x ?? 0)
  }
  expect(positions.size).toBeGreaterThan(2)
}

describe('predictLocal (N-AC-24)', () => {
  it('AL-AC-45 equals the engine at every move speed', () => {
    for (const moveSpeed of SETTING_VALUES.moveSpeed) {
      expectEngineSteps(createFarm(0, { ...DEFAULT_SETTINGS, moveSpeed }), moveSpeed)
    }
  })

  it('LG-AC-9 equals the engine with 1, 2 and 3 speed perks, walking and running', () => {
    const speed = 1000 // XP of level 3, the speed perk of these lines
    const owned = [{ water: speed }, { field: speed, water: speed }, { field: speed, stock: speed, water: speed }]
    const ends = owned.map((skills) => {
      const farm = createFarm(0)
      Object.assign(farm.skills, skills)
      expectEngineSteps(farm, JSON.stringify(skills))
      return predictLocal(player({ moveX: 1 }), [], 1000, 1100, [], farm).x
    })
    // 10 ticks at 40, and 3 more units a tick for each perk.
    expect(ends).toEqual([4500 + 10 * 43, 4500 + 10 * 46, 4500 + 10 * 49])
  })

  it('applies a pending move at its stamp: ticks 1000 and 1010 idle, then the start and 8 ticks of 40', () => {
    const base = player()
    const out = predictLocal(base, [{ seq: 7, dx: 1, dy: 0, run: false, ct: 1020 }], 1000, 1100)
    expect(out.x).toBe(4860)
    expect(out.facing).toBe('right')
    expect(base.x).toBe(4500)
    expect(base.moveX).toBe(0)
  })

  it('an acked held move keeps going: 10 ticks to x 4900', () => {
    expect(predictLocal(player({ moveX: 1, facing: 'right' }), [], 1000, 1100).x).toBe(4900)
  })

  it('a pending run is predicted at RUN_SPEED, and an acked one keeps running', () => {
    // The start and 8 ticks of 72; then 10 ticks of 72.
    expect(predictLocal(player(), [{ seq: 7, dx: 1, dy: 0, run: true, ct: 1020 }], 1000, 1100).x).toBe(4500 + 9 * 72)
    expect(predictLocal(player({ moveX: 1, run: true }), [], 1000, 1100).x).toBe(4500 + 10 * 72)
  })

  it('raises until for a future move: the start and 1 tick to x 4580', () => {
    expect(predictLocal(player(), [{ seq: 1, dx: 1, dy: 0, run: false, ct: 1100 }], 1000, 1100).x).toBe(4580)
  })

  it('a move stamped before fromTime runs at fromTime', () => {
    expect(predictLocal(player(), [{ seq: 1, dx: 1, dy: 0, run: false, ct: 900 }], 1000, 1100).x).toBe(4940)
  })

  it('later pending moves replace earlier ones; stamps never go backwards', () => {
    const out = predictLocal(
      player(),
      [
        { seq: 2, dx: 0, dy: 0, run: false, ct: 1040 },
        { seq: 1, dx: 1, dy: 0, run: false, ct: 1000 },
      ],
      1000,
      1100,
    )
    expect(out.x).toBe(4500 + 11 * 40) // the step goes on after the stop
    expect(out.moveX).toBe(0)
  })

  it('returns an unchanged copy for a sleeping base', () => {
    const base = player({ asleep: true, moveX: 1 })
    const out = predictLocal(base, [{ seq: 1, dx: 1, dy: 0, run: false, ct: 1000 }], 1000, 1100)
    expect(out).toEqual(base)
    expect(out).not.toBe(base)
  })

  it('PP-AC-3 an own move with a direction brings the line in at once, a stop does not, and the base keeps its line', () => {
    const line = { tx: 5, ty: 5, biteAt: 9000 }
    const base = player({ line })
    expect(predictLocal(base, [{ seq: 1, dx: 1, dy: 0, run: false, ct: 1000 }], 1000, 1100).line).toBeNull()
    expect(predictLocal(base, [{ seq: 1, dx: 0, dy: 0, run: false, ct: 1000 }], 1000, 1100).line).toEqual(line)
    expect(base.line).toEqual(line)
  })

  it('returns the base position when there is nothing to run', () => {
    expect(predictLocal(player(), [], 1000, 1000).x).toBe(4500)
  })
})

describe('grid steps in the prediction (N-AC-24)', () => {
  it('a move in a new direction only turns', () => {
    const out = predictLocal(player({ facing: 'down' }), [{ seq: 1, dx: 1, dy: 0, run: false, ct: 1000 }], 1000, 1100)
    expect([out.x, out.facing, out.moveX]).toEqual([4500, 'right', 0])
  })

  it('another awake player blocks, an asleep one does not, and neither input is changed', () => {
    const base = player({ moveX: 1 })
    const other = player({ id: 'p2', x: 5500 })
    expect(predictLocal(base, [], 1000, 1200, [other]).x).toBe(4500)
    expect(predictLocal(base, [], 1000, 1200, [{ ...other, asleep: true }]).x).toBe(5300)
    expect([base.x, other.x]).toEqual([4500, 5500])
  })

  it('another player who is walking on frees the tile behind them', () => {
    const other = player({ id: 'p2', x: 5540, moveX: 1 })
    expect(predictLocal(player({ moveX: 1 }), [], 1000, 1200, [other]).x).toBe(5300)
  })

  it('withinStep keeps the display from passing the predicted centre, in all four directions', () => {
    const p = { x: 4500, y: 5500 }
    expect(withinStep(player({ facing: 'right' }), { x: 4560, y: 5500 })).toEqual(p)
    expect(withinStep(player({ facing: 'left' }), { x: 4440, y: 5500 })).toEqual(p)
    expect(withinStep(player({ facing: 'down' }), { x: 4500, y: 5560 })).toEqual(p)
    expect(withinStep(player({ facing: 'up' }), { x: 4500, y: 5440 })).toEqual(p)
    expect(withinStep(player({ facing: 'right' }), { x: 4440, y: 5500 })).toEqual({ x: 4440, y: 5500 })
    expect(withinStep(player({ facing: 'right', x: 4600 }), { x: 4900, y: 5500 })).toEqual({ x: 4900, y: 5500 })
  })
})

describe('prunePending (N-AC-24)', () => {
  const p = [
    { seq: 5, dx: 1 as const, dy: 0 as const, run: false, ct: 1000 },
    { seq: 6, dx: 0 as const, dy: 0 as const, run: false, ct: 2500 },
    { seq: 7, dx: -1 as const, dy: 0 as const, run: false, ct: 3000 },
  ]
  it('removes acked moves', () => {
    expect(prunePending(p, 6, 3000).map((m) => m.seq)).toEqual([7])
  })
  it('removes moves older than 2000 ms', () => {
    expect(prunePending(p, 0, 3001).map((m) => m.seq)).toEqual([6, 7])
    expect(prunePending(p, 0, 3001, 10).map((m) => m.seq)).toEqual([5, 6, 7])
  })
})

describe('correction (N-AC-24)', () => {
  it('worked example: offset 120, 60 at +75 ms, 0 at +150 ms', () => {
    const offset = correctionOffset({ x: 4820, y: 5500 }, { x: 4700, y: 5500 })
    expect(offset).toEqual({ x: 120, y: 0 })
    expect(displayedPosition({ x: 4980, y: 5500 }, offset, 75)).toEqual({ x: 5040, y: 5500 })
    expect(displayedPosition({ x: 4980, y: 5500 }, offset, 150)).toEqual({ x: 4980, y: 5500 })
    expect(displayedPosition({ x: 4980, y: 5500 }, offset, 400).x).toBe(4980)
  })

  it('snaps when either axis is beyond 1000 units', () => {
    expect(correctionOffset({ x: 4820, y: 0 }, { x: 3300, y: 0 })).toEqual({ x: 0, y: 0 })
    expect(correctionOffset({ x: 0, y: 1001 }, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
    expect(correctionOffset({ x: 1000, y: 0 }, { x: 0, y: 0 })).toEqual({ x: 1000, y: 0 })
  })

  it('decays toward zero from both signs and never returns -0', () => {
    expect(decayOffset(-120, 75)).toBe(-60)
    expect(decayOffset(-1, 100)).toBe(0)
    expect(Object.is(decayOffset(-1, 100), 0)).toBe(true)
    expect(decayOffset(100, 0)).toBe(100)
    expect(decayOffset(100, 200)).toBe(0)
  })
})

describe('objects and chests in the prediction (clearing.md rule 12.6)', () => {
  const start = (TX - 1) * UNITS_PER_TILE + UNITS_PER_TILE / 2
  const walker = () => player({ x: start, y: TY * UNITS_PER_TILE + UNITS_PER_TILE / 2, moveX: 1 })
  const move = [{ seq: 1, dx: 1 as const, dy: 0 as const, run: false, ct: 1000 }]
  const walk = (farm: FarmState) => predictLocal(walker(), move, 1000, 1200, [], farm)
  const rock = { kind: 'rock' as const, hp: 2 }

  it('a step into a marked object or a chest does not start; cleared or lifted, it does', () => {
    expect(tileAt(TX, TY)).toBe('soil')
    const farm = createFarm(1)
    farm.objects[TILE] = rock
    expect(walk(farm).x).toBe(start)
    farm.objects[TILE] = null
    expect(walk(farm).x).toBeGreaterThan(start)
    farm.chests[TILE] = []
    expect(walk(farm).x).toBe(start)
    delete farm.chests[TILE]
    expect(walk(farm).x).toBeGreaterThan(start)
  })

  it("uses the farm's seed for an unmarked tile, and a plot or channel there hides what the seed says", () => {
    const farm = createFarm(SEEDED)
    expect(walk(farm).x).toBe(start)
    farm.plots[TILE] = { watered: false, crop: null }
    expect(walk(farm).x).toBeGreaterThan(start)
    delete farm.plots[TILE]
    farm.channels.push(TILE)
    expect(walk(farm).x).toBeGreaterThan(start)
  })

  it('SK-AC-3, PP-AC-11 a pen, a tree, a rail fence and a machine stop a step, a gate and a slab do not, as in the engine, walking and running', () => {
    const fixtures: [string, boolean, (farm: FarmState) => void][] = [
      ['a corner tile of a pen', true, (farm) => { farm.pens[TILE - 2 * MAP_W] = { species: null, trough: 0, animals: [] } }],
      ['a pen beside the way', false, (farm) => { farm.pens[TILE + MAP_W] = { species: null, trough: 0, animals: [] } }],
      ['a tree', true, (farm) => { farm.trees[TILE] = { kind: 'veilpear', days: 0 } }],
      ['a rail fence', true, (farm) => { farm.decor[TILE] = 'railFence' }],
      ['an empty machine', true, (farm) => { farm.machines[TILE] = { kind: 'sunRack', load: null } }],
      ['a busy machine', true, (farm) => { farm.machines[TILE] = { kind: 'emberBox', load: { item: 'siltwink', readyAt: 480 } } }],
      ['a gate', false, (farm) => { farm.decor[TILE] = 'fieldGate' }],
      ['a slab', false, (farm) => { farm.decor[TILE] = 'paver' }],
    ]
    for (const [name, stops, place] of fixtures) {
      for (const run of [false, true]) {
        const farm = createFarm(1)
        farm.time = 1000
        // No object from the seed, so only the fixture can stop the step.
        farm.objects[TILE] = null
        place(farm)
        const base = { ...walker(), moveX: 0 as const }
        const predicted = predictLocal(base, [{ seq: 1, dx: 1, dy: 0, run, ct: 1000 }], 1000, 1200, [], farm)
        expect(predicted.x === start, `${name}, run ${run}`).toBe(stops)
        farm.players['p1'] = structuredClone(base)
        advance(farm, [{ type: 'move', t: 1000, playerId: 'p1', dx: 1, dy: 0, run }], 1200)
        expect(predicted, `${name}, run ${run}`).toEqual(farm.players['p1'])
      }
    }
  })

  it('writes nothing to the farm it reads', () => {
    const farm = createFarm(SEEDED)
    farm.objects[TILE + 1] = rock
    farm.trees[TILE] = { kind: 'veilpear', days: 0 }
    farm.machines[TILE + 2] = { kind: 'pulpPress', load: null }
    const before = structuredClone(farm)
    walk(farm)
    expect(farm).toEqual(before)
  })

  it('a step the server blocked snaps the display back to the tile', () => {
    const farm = createFarm(1)
    const guessed = walk(farm)
    farm.objects[TILE] = rock
    const predicted = walk(farm)
    const offset = correctionOffset(guessed, predicted)
    const shown = withinStep(predicted, displayedPosition(predicted, offset, 0))
    expect(shown).toEqual({ x: start, y: predicted.y })
    // Further off than SNAP_UNITS there is no offset to decay at all.
    expect(correctionOffset({ x: start + 1500, y: predicted.y }, predicted)).toEqual({ x: 0, y: 0 })
  })
})
