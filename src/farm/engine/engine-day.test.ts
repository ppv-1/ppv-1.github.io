// The engine budget of specs/farm/clearing.md rule 2: a day costs what is in use, never what the map covers.
//
// No clock is read in this folder, and a time would depend on what else the machine is doing. So this counts the work instead: every read
// of the map, of the farm's plots, objects, chests, channels and fixtures, of a player's fishing line and of the skill tables during one day.
// The count is the same on every machine under every load. The real time against the recorded baseline is CL-AC-8, in playtest/farm/perf.mjs.
import { afterAll, describe, expect, it, vi } from 'vitest'
import * as constants from './constants.ts'
import type { Axis, FarmState, Intent } from './types.ts'

const PLOTS = 500
const STEP_MS = 250
/** Row 5 from x = 2 to x = 38 and back. */
const LEG_MS = 36 * STEP_MS
const STEPS = constants.MS_PER_DAY / STEP_MS

const SWITCHES_ON = { OVERGROWTH_ON: true, CLEARING_TOOLS_ON: true, WILD_SEEDS_ON: true, STORAGE_ON: true }
const OLD_MAP = {
  MAP_W: constants.HOME_W,
  MAP_H: constants.HOME_H,
  MAP_ROWS: constants.MAP_ROWS.slice(0, constants.HOME_H).map((row) => row.slice(0, constants.HOME_W)),
}

let reads = 0
/** Adds one to `reads` for every key looked up, and for every key listed. */
function counted<T extends object>(target: T): T {
  return new Proxy(target, {
    get: (t, key, self) => (reads++, Reflect.get(t, key, self) as unknown),
    has: (t, key) => (reads++, Reflect.has(t, key)),
    getOwnPropertyDescriptor: (t, key) => (reads++, Reflect.getOwnPropertyDescriptor(t, key)),
    ownKeys: (t) => {
      const keys = Reflect.ownKeys(t)
      reads += keys.length
      return keys
    },
  })
}

/** The reads of one day with 500 growing plots in the home field and one player who walks up and down row 5, or stands still, on an engine with other constants. */
async function dayOn(edit: object, walks = true): Promise<{ reads: number; state: FarmState }> {
  vi.resetModules()
  const used = { ...constants, ...edit }
  vi.doMock('./constants.ts', () => ({
    ...used,
    MAP_ROWS: counted(used.MAP_ROWS as string[]),
    SKILL_LEVELS: counted(used.SKILL_LEVELS),
    SKILL_PERKS: Object.fromEntries(Object.entries(used.SKILL_PERKS).map(([line, perks]) => [line, counted(perks)])),
  }))
  const { advance } = await import('./farm.ts')
  const { tileAt } = await import('./map.ts')
  const { addPlayer, makeState, setCrop } = await import('./test-helpers.ts')
  const state = makeState()
  const player = addPlayer(state, 'p1', { tile: { x: 2, y: 5 }, facing: 'right' })
  Object.defineProperty(player, 'line', { get: () => (reads++, null), set: () => undefined, enumerable: true, configurable: true })
  // Level 2: perks to count, but not yet the speed perk, which would walk past the end of the lane.
  state.skills.field = constants.SKILL_LEVELS[1] as number
  let left = PLOTS
  for (let y = 6; y < constants.HOME_H; y++) {
    for (let x = 0; x < constants.HOME_W; x++) {
      if (left === 0 || tileAt(x, y) !== 'soil') continue
      setCrop(state, x, y, { kind: 'sunpod', days: 1 }, true)
      left--
    }
  }
  for (const key of ['plots', 'objects', 'chests', 'pens', 'trees', 'decor', 'machines'] as const) Object.assign(state, { [key]: counted(state[key]) })
  state.channels = counted(state.channels)
  const log: Intent[] = []
  for (let t = 0, dx: Axis = 1; walks && t < constants.MS_PER_DAY; t += LEG_MS, dx = dx === 1 ? -1 : 1) log.push({ type: 'move', t, playerId: 'p1', dx, dy: 0, run: false })
  reads = 0
  advance(state, log, constants.MS_PER_DAY)
  const result = reads
  // The whole day's work was done: the night came and 500 crops are a day older.
  expect([state.day, Object.values(state.plots).filter((p) => p.crop?.days === 2).length]).toEqual([2, PLOTS])
  return { reads: result, state }
}

describe('one day with 500 plots (rule 2, first budget)', () => {
  afterAll(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('takes exactly as many reads on the big map as on the old one', async () => {
    const off = { OVERGROWTH_ON: false, CLEARING_TOOLS_ON: false, WILD_SEEDS_ON: false, STORAGE_ON: false }
    const old = await dayOn({ ...OLD_MAP, ...off })
    expect(old.reads).toBeGreaterThan(STEPS + PLOTS)
    expect((await dayOn(off)).reads).toBe(old.reads)
  })

  it('rule 2.6 with every clearing feature on, only started steps and the regrowth draws add reads', async () => {
    const off = await dayOn({ OVERGROWTH_ON: false, CLEARING_TOOLS_ON: false, WILD_SEEDS_ON: false, STORAGE_ON: false })
    const on = await dayOn(SWITCHES_ON)
    // A step on a lane only looks at the terrain again. A draw looks at one tile, and for used land around it.
    const perStep = 2
    const perDraw = 6 + 2 * (2 * constants.REGROW_GAP + 1) ** 2
    const draws = constants.REGROW_TRIES[on.state.settings.overgrowth]
    expect(draws).toBeGreaterThan(0)
    expect(on.reads - off.reads).toBeGreaterThan(0)
    expect(on.reads - off.reads).toBeLessThanOrEqual(STEPS * perStep + draws * perDraw)
  })

  it('with everything on, a tick reads nothing: only started steps and the night do', async () => {
    const still = await dayOn({}, false)
    const walking = await dayOn({})
    // The night looks at each plot a few times. A started step looks once at the map, the chests, the objects, the trees, the decor and the machines.
    const perPlot = 20
    const perStep = 7
    // One read on every tick would break both bounds.
    expect(constants.MS_PER_DAY / constants.TICK_MS).toBeGreaterThan(Math.max(perPlot * PLOTS, perStep * STEPS))
    expect(still.reads).toBeLessThanOrEqual(perPlot * PLOTS)
    expect(walking.reads - still.reads).toBeLessThanOrEqual(STEPS * perStep)
  })
})
