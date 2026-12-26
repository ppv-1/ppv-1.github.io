// Skills and perks with the switch on: ledger.md rules 1 and 2, LG-AC-1, 2, 4 to 8 and 10. The older switches that feed them are on too.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canHoldChannel } from './channels.ts'
import { farmMinute } from './clock.ts'
import { zeroTally } from './common.ts'
import type * as constants from './constants.ts'
import {
  CHARM_LUCK,
  COMPOST_LUCK,
  DEFAULT_SETTINGS,
  ENERGY_SLACK,
  HAPPY_LUCK,
  HIT_LUCK,
  MACHINES,
  MAP_H,
  MAP_W,
  MAX_LUCK,
  MOVE_SPEED_UNITS,
  MS_PER_DAY,
  RARITIES,
  RARITY_PER_MILLE,
  RUN_SPEED_UNITS,
  SETTING_VALUES,
  SKILL_LEVELS,
  SKILL_LINES,
  TICK_MS,
} from './constants.ts'
import { growCrop } from './crops.ts'
import { endDay } from './day-end.ts'
import { advance, createFarm } from './farm.ts'
import { hashState } from './hash.ts'
import { tileAt } from './map.ts'
import { rarityAt, rarityOf, rollRarity, settingsLuck } from './rarity.ts'
import { replay } from './replay.ts'
import { moveSpeedUnits } from './settings.ts'
import { addDayXp, machineMinutes, maxEnergy, perkCount, rareExtra, skillLevel } from './skills.ts'
import { addAbsent, addPlayer, centreOf, cloneState, eventsOfType, joinIntent, makeState, setCrop, slotsWith } from './test-helpers.ts'
import type { StateOptions } from './test-helpers.ts'
import { dayIndexOf } from './weather.ts'
import type { CropState, FarmState, GameEvent, Intent, MachineId, Rarity, SkillLevel, SkillUp, WorldSettings } from './types.ts'

const on = vi.hoisted(() => ({ skills: true }))
vi.mock('./constants.ts', async (original) => ({
  ...(await original<typeof constants>()),
  MACHINES_ON: true,
  COMPOST_ON: true,
  get SKILLS_ON() {
    return on.skills
  },
}))
afterEach(() => {
  on.skills = true
})

const CAP = 4500
const NONE: FarmState['skills'] = { field: 0, stock: 0, water: 0, workshop: 0 }
const FULL: FarmState['skills'] = { field: CAP, stock: CAP, water: CAP, workshop: CAP }
const LEVELS: readonly SkillLevel[] = [0, 1, 2, 3, 4, 5]
/** The least XP of a level. */
const xpOf = (level: SkillLevel) => [0, ...SKILL_LEVELS][level] ?? 0
/** Every mix of levels over the four lines, 6^4 of them. */
const ALL_SKILLS = LEVELS.flatMap((field) =>
  LEVELS.flatMap((stock) => LEVELS.flatMap((water) => LEVELS.map((workshop) => ({ field: xpOf(field), stock: xpOf(stock), water: xpOf(water), workshop: xpOf(workshop) })))),
)

function farm(skills: Partial<FarmState['skills']> = {}, options: StateOptions = {}): FarmState {
  return Object.assign(makeState(options), { skills: { ...NONE, ...skills } })
}

const lastTick = { clockMs: MS_PER_DAY - TICK_MS }
const upsOf = (events: GameEvent[]) => eventsOfType(events, 'dayEnded').map((e) => e.skillUps)

describe('XP and levels (rule 1)', () => {
  it('LG-AC-1 the level comes from the XP', () => {
    expect([0, 99, 100, 349, 350, 999, 1000, 2199, 2200, 4499, 4500].map(skillLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5])
  })

  it('LG-AC-1 XP stops at 4500 and then gives no more levels', () => {
    const state = farm({ field: 4499 })
    const player = addPlayer(state, 'p1', { today: { tilled: 50 } })
    expect(addDayXp(state)).toEqual([{ line: 'field', level: 5 }])
    player.today.harvested = 999_999_999
    expect(addDayXp(state)).toEqual([])
    expect(state.skills).toEqual({ ...NONE, field: CAP })
  })

  it.each([
    ['tilled', 'field', 2],
    ['planted', 'field', 1],
    ['harvested', 'field', 2],
    ['tended', 'stock', 5],
    ['collected', 'stock', 3],
    ['watered', 'water', 1],
    ['fished', 'water', 6],
    ['cleared', 'workshop', 2],
    ['made', 'workshop', 3],
  ] as const)('rule 1.2: one %s gives %s %i XP and no other line anything', (field, line, xp) => {
    const state = farm()
    addPlayer(state, 'p1', { today: { [field]: 7 } })
    addDayXp(state)
    expect(state.skills).toEqual({ ...NONE, [line]: 7 * xp })
  })

  it('LG-AC-2 the example day; players add up, one who left counts, gold and older days do not', () => {
    const work = { tilled: 3, planted: 10, watered: 10, harvested: 4 }
    const state = farm()
    addPlayer(state, 'p1', { today: { ...work, earned: 5000 }, thisSeason: { tilled: 80 }, thisYear: { tilled: 90 } })
    addDayXp(state)
    expect(state.skills).toEqual({ ...NONE, field: 24, water: 10 })

    const three = farm()
    addPlayer(three, 'p1', { today: work })
    addPlayer(three, 'p2', { today: work })
    addAbsent(three, 'p3', { today: { ...zeroTally(), ...work } })
    addDayXp(three)
    expect(three.skills).toEqual({ ...NONE, field: 72, water: 30 })
  })

  it('LG-AC-2 rain and channels water a plot and give nothing (rule 1.3)', () => {
    const shore = Array.from({ length: MAP_W * MAP_H }, (_, i) => i).find((i) => canHoldChannel(i) && canHoldChannel(i - 1) && tileAt((i % MAP_W) + 1, Math.floor(i / MAP_W)) === 'water') ?? -1
    const wetBy = (channels: number[], seed: number, weather: WorldSettings['weather']) => {
      const state = Object.assign(farm({}, { seed, settings: { weather } }), { channels })
      addPlayer(state, 'p1')
      state.plots[String(shore - 1)] = { watered: false, crop: null }
      advance(state, [], MS_PER_DAY)
      const wet = state.plots[String(shore - 1)]?.watered
      expect(upsOf(advance(state, [], 2 * MS_PER_DAY))).toEqual([[]])
      expect(state.skills).toEqual(NONE)
      return wet
    }
    expect([wetBy([], 1, 'off'), wetBy([shore], 1, 'off')]).toEqual([false, true])
    expect(Array.from({ length: 50 }, (_, seed) => wetBy([], seed, 'full'))).toContain(true)
  })

  it('rule 1.7 lists levels in line order, then rising, and a jump lists both', () => {
    const state = farm({ stock: 349 })
    addPlayer(state, 'p1', { today: { cleared: 50, tended: 131, tilled: 175 } })
    expect(addDayXp(state)).toEqual<SkillUp[]>([
      { line: 'field', level: 1 },
      { line: 'field', level: 2 },
      { line: 'stock', level: 2 },
      { line: 'stock', level: 3 },
      { line: 'workshop', level: 1 },
    ])
  })

  it('LG-AC-4 the night that reaches 100 XP gives 104 energy at once, 52 after passing out, and starts the tallies again', () => {
    const state = farm({ field: 98 }, lastTick)
    addPlayer(state, 'p1', { asleep: true, today: { tilled: 1 }, energy: 3 })
    addPlayer(state, 'p2')
    addAbsent(state, 'p3', { energy: 3 })
    expect(upsOf(advance(state, [], TICK_MS))).toEqual([[{ line: 'field', level: 1 }]])
    expect([state.players.p1?.energy, state.players.p2?.energy, state.absent.p3?.energy]).toEqual([104, 52, 104])
    expect(upsOf(advance(state, [], TICK_MS + MS_PER_DAY))).toEqual([[]])
    expect(state.skills.field).toBe(100)
  })

  it('off: work gives no XP and no level', () => {
    on.skills = false
    const state = farm({ field: 99 }, lastTick)
    addPlayer(state, 'p1', { asleep: true, today: { tilled: 500 } })
    expect(upsOf(advance(state, [], TICK_MS))).toEqual([[]])
    expect([state.skills.field, state.players.p1?.energy]).toEqual([99, 100])
  })
})

describe('perks (rule 2)', () => {
  it('rule 2.1 counts the owned perks over all lines or in one', () => {
    const state = farm({ field: xpOf(4), stock: xpOf(2), workshop: xpOf(3) })
    expect((['energy', 'rare', 'speed', 'machines'] as const).map((perk) => perkCount(state, perk))).toEqual([4, 2, 1, 2])
    expect([perkCount(state, 'energy', 'field'), perkCount(state, 'rare', 'water'), perkCount(state, 'machines', 'workshop')]).toEqual([2, 0, 2])
    on.skills = false
    expect(perkCount(farm(FULL), 'energy')).toBe(0)
  })

  it('every mix of levels under every value of every setting stays inside every cap', () => {
    const settings = (Object.entries(SETTING_VALUES) as [keyof WorldSettings, readonly unknown[]][]).flatMap(([key, values]) =>
      values.map((value) => ({ ...DEFAULT_SETTINGS, [key]: value }) as WorldSettings),
    )
    const broken: unknown[] = []
    for (const setting of settings) {
      for (const skills of ALL_SKILLS) {
        const state = { settings: setting, skills, upgrades: farm({}).upgrades }
        const added = maxEnergy(state) - setting.energy
        const speeds = [false, true].map((run) => [(run ? RUN_SPEED_UNITS : MOVE_SPEED_UNITS)[setting.moveSpeed], moveSpeedUnits(setting, run, skills)] as const)
        const ok =
          added === 4 * SKILL_LINES.reduce((n, line) => n + Number(skills[line] >= xpOf(1)) + Number(skills[line] >= xpOf(4)), 0) &&
          added <= 32 &&
          added <= ENERGY_SLACK &&
          maxEnergy(state) <= 0xff &&
          Number.isInteger(maxEnergy(state) / 2) &&
          speeds.every(([base, now]) => now >= base && now <= base + 9 && now <= MOVE_SPEED_UNITS.fast) &&
          SKILL_LINES.every((line) => rareExtra(state, line) <= (line === 'workshop' ? 0 : 20)) &&
          (Object.keys(MACHINES) as MachineId[]).every((kind) => {
            const minutes = machineMinutes(state, kind)
            return Number.isInteger(minutes) && minutes <= MACHINES[kind].minutes && minutes >= MACHINES[kind].minutes * 0.85
          })
        if (!ok) broken.push({ setting, skills })
      }
    }
    expect(broken).toEqual([])
  })

  it.each(SETTING_VALUES.energy)('LG-AC-5 %i energy: 32 more at level 5, in the morning and as the limit of a zestroot', (energy) => {
    const state = farm(FULL, { settings: { energy }, ...lastTick })
    addPlayer(state, 'p1', { asleep: true })
    addPlayer(state, 'p2', { tile: { x: 10, y: 10 } })
    advance(state, [], TICK_MS)
    expect([state.players.p1?.energy, state.players.p2?.energy]).toEqual([energy + 32, (energy + 32) / 2])

    const eaten = farm(FULL, { settings: { energy } })
    const player = addPlayer(eaten, 'p1', { tile: { x: 10, y: 10 }, energy: energy + 32 - 5 })
    setCrop(eaten, 11, 10, { kind: 'zestroot', days: 3 })
    advance(eaten, [{ type: 'harvest', t: 0, playerId: 'p1', tx: 11, ty: 10 }], TICK_MS)
    expect(player.energy).toBe(energy + 32)
  })

  it('rule 2.2d the upgraded tools cost what they did', () => {
    const spent = (skills: FarmState['skills']) => {
      const state = farm(skills)
      Object.assign(state.upgrades, { hoe: 3, wateringCan: 3, basket: 3 })
      const player = addPlayer(state, 'p1', { energy: 100 })
      const at = { playerId: 'p1', tx: 4, ty: 6, t: 0 }
      advance(state, [{ type: 'useItem', ...at }, { type: 'selectSlot', t: 0, playerId: 'p1', slot: 1 }, { type: 'useItem', ...at }], TICK_MS)
      return [player.energy, player.today.tilled, player.today.watered]
    }
    expect(spent(FULL)).toEqual(spent(NONE))
    expect(spent(FULL)[0]).toBeLessThan(100)
  })
})

describe('the rare perk (rule 2.3)', () => {
  const DRAWS = Array.from({ length: 1000 }, (_, r) => r)
  const countOf = (luck: number, extra: number) => {
    const counts: Record<Rarity, number> = { common: 0, rare: 0, epic: 0, legendary: 0, mythic: 0 }
    for (const r of DRAWS) counts[rarityAt(r, luck, extra)]++
    return counts
  }
  const products = (...factors: readonly (readonly number[])[]) => factors.reduce((all, next) => all.flatMap((a) => next.map((b) => a * b)), [1])
  const settingLucks = SETTING_VALUES.rarity.map((rarity) => settingsLuck({ rarity }))
  /** Every luck that a crop, a fruit, an animal product or a fish can have. */
  const LUCKS = [
    ...new Set([
      ...products(settingLucks, [1, CHARM_LUCK], [1, COMPOST_LUCK]),
      ...products(settingLucks, HAPPY_LUCK.map(({ luck }) => luck)),
      ...products(settingLucks, HIT_LUCK),
    ]),
  ].sort((a, b) => a - b)

  it('LG-AC-6 with every luck there is, each level lifts only `rare`, by 10 or 20, and `common` keeps its 12 %', () => {
    expect(LUCKS).toEqual([0, 1, 2, 3, 4, 6, 8])
    for (const luck of LUCKS) {
      const plain = countOf(luck, 0)
      for (const level of LEVELS) {
        const extra = rareExtra(farm({ field: xpOf(level) }), 'field')
        expect(extra).toBe(level >= 5 ? 20 : level >= 2 ? 10 : 0)
        const more = luck === 0 || luck >= MAX_LUCK ? 0 : extra
        expect(countOf(luck, extra), `luck ${luck}, level ${level}`).toEqual({ ...plain, rare: plain.rare + more, common: plain.common - more })
      }
      expect(plain.common).toBeGreaterThanOrEqual(120)
    }
    expect(countOf(1, 0)).toEqual(RARITY_PER_MILLE)
  })

  it('LG-AC-6 the draws of rule 2.3e, and a perk never makes a product worse', () => {
    const at = (r: number) => [0, 10, 20].map((extra) => rarityAt(r, 1, extra))
    expect([59, 219, 220, 229, 230, 239, 240].map(at)).toEqual([
      ['epic', 'epic', 'epic'],
      ['rare', 'rare', 'rare'],
      ['common', 'rare', 'rare'],
      ['common', 'rare', 'rare'],
      ['common', 'common', 'rare'],
      ['common', 'common', 'rare'],
      ['common', 'common', 'common'],
    ])
    for (const luck of LUCKS) for (const r of DRAWS) expect(RARITIES.indexOf(rarityAt(r, luck, 20))).toBeGreaterThanOrEqual(RARITIES.indexOf(rarityAt(r, luck)))
  })

  it('a crop with a charmwort beside it, rich compost and the lucky setting gets nothing from the perk; without them it does; on `off` never', () => {
    const TILES = Array.from({ length: 600 }, (_, i) => i)
    const grown = (skills: FarmState['skills'], rarity: WorldSettings['rarity'], helped: boolean) =>
      TILES.map((tile) => {
        const state = farm(skills, { settings: { rarity } })
        const crop: CropState = { kind: 'dewbulb', days: 2, withered: false }
        state.plots[String(tile)] = { watered: true, crop, ...(helped ? { compost: 'rich' as const } : {}) }
        growCrop(state, tile, crop, 1, helped ? CHARM_LUCK : 1)
        return rarityOf(crop)
      })
    expect(grown(FULL, 'lucky', true)).toEqual(grown(NONE, 'lucky', true))
    expect(grown(FULL, 'normal', true)).toEqual(grown(NONE, 'normal', true))
    expect(grown(FULL, 'normal', false)).not.toEqual(grown(NONE, 'normal', false))
    expect(grown(FULL, 'off', true).every((rarity) => rarity === 'common')).toBe(true)
  })

  it('LG-AC-7 a crop that ripens in the night of the level rolls with the old one, and keeps its rarity; the next night uses the new', () => {
    const state = farm({ field: 348 }, { settings: { weather: 'off' } })
    const today = dayIndexOf(state, state.settings)
    const lifted = (day: number, but = -1) =>
      Array.from({ length: 2000 }, (_, i) => i).find((tile) => tile !== but && rollRarity(1, day, tile, 1) === 'common' && rollRarity(1, day, tile, 1, 10) === 'rare') ?? -1
    const first = lifted(today)
    const second = lifted(today + 1, first)
    addPlayer(state, 'p1', { today: { tilled: 1 } })
    state.plots = {
      [first]: { watered: true, crop: { kind: 'dewbulb', days: 2, withered: false } },
      [second]: { watered: true, crop: { kind: 'dewbulb', days: 1, withered: false } },
    }
    const events: GameEvent[] = []
    endDay(state, false, events)
    expect(upsOf(events)).toEqual([[{ line: 'field', level: 2 }]])
    const plot = state.plots[String(second)]
    if (plot === undefined) throw new Error('the plot is there')
    plot.watered = true
    endDay(state, false, events)
    const ripe = [first, second].map((tile) => state.plots[String(tile)]?.crop)
    expect(ripe.map((crop) => crop?.days)).toEqual([3, 3])
    expect(ripe.map((crop) => rarityOf(crop ?? {}))).toEqual(['common', 'rare'])
  })
})

describe('the speed perk (rule 2.4)', () => {
  const PERKS = [NONE, { ...NONE, field: 1000 }, { ...NONE, field: 1000, water: 1000 }, FULL]
  const TABLE = {
    slow: [[40, 36, 33, 30], [23, 21, 20, 19]],
    normal: [[25, 24, 22, 21], [14, 14, 13, 13]],
    brisk: [[20, 19, 18, 17], [13, 13, 13, 13]],
    fast: [[13, 13, 13, 13], [13, 13, 13, 13]],
  } as const

  it.each(SETTING_VALUES.moveSpeed)('LG-AC-8 %s: a step takes the ticks of the table and ends on the tile centre', (moveSpeed) => {
    /** Ticks from one tile centre to the next in the middle of a walk. */
    const ticksOf = (skills: FarmState['skills'], run: boolean) => {
      const state = farm(skills, { settings: { moveSpeed } })
      const player = addPlayer(state, 'p1', { tile: { x: 10, y: 10 }, facing: 'right' })
      const [from, to] = [centreOf({ x: 11, y: 10 }), centreOf({ x: 12, y: 10 })]
      advance(state, [{ type: 'move', t: 0, playerId: 'p1', dx: 1, dy: 0, run }], TICK_MS)
      while (player.x < from.x) advance(state, [], state.time + TICK_MS)
      expect(player).toMatchObject(from)
      const start = state.time
      while (player.x < to.x) advance(state, [], state.time + TICK_MS)
      expect(player).toMatchObject(to)
      return (state.time - start) / TICK_MS
    }
    expect([false, true].map((run) => PERKS.map((skills) => ticksOf(skills, run)))).toEqual(TABLE[moveSpeed])
  })
})

describe('the machine perk (rule 2.5)', () => {
  it('LG-AC-10 every machine at every level', () => {
    const minutes = (kind: MachineId) => LEVELS.map((level) => machineMinutes(farm({ workshop: xpOf(level) }), kind))
    expect([minutes('pulpPress'), minutes('sunRack'), minutes('paddleChurn'), minutes('emberBox')]).toEqual([
      [360, 360, 342, 324, 324, 306],
      [720, 720, 684, 648, 648, 612],
      [360, 360, 342, 324, 324, 306],
      [480, 480, 456, 432, 432, 408],
    ])
  })

  it('LG-AC-10 a running load keeps its ready time when the level rises, and the next one is quicker', () => {
    const state = farm({ workshop: 349 }, lastTick)
    addPlayer(state, 'p1', { inventory: slotsWith({ 0: { item: 'dewbulb', count: 2 } }), today: { made: 1 } })
    const [first, second] = [5, 4].map((x) => ({ x, key: String(6 * MAP_W + x) }))
    if (first === undefined || second === undefined) throw new Error('two machines')
    for (const { key } of [first, second]) state.machines[key] = { kind: 'pulpPress', load: null }
    const load = ({ x }: { x: number }): Intent => ({ type: 'useItem', t: state.time, playerId: 'p1', tx: x, ty: 6 })

    const evening = farmMinute(state)
    expect(upsOf(advance(state, [load(first)], TICK_MS))).toEqual([[{ line: 'workshop', level: 2 }]])
    const morning = farmMinute(state)
    advance(state, [load(second)], state.time + TICK_MS)
    expect([state.machines[first.key]?.load?.readyAt, state.machines[second.key]?.load?.readyAt]).toEqual([evening + 360, morning + 342])
  })
})

describe('replay', () => {
  const NIGHT = 10_000
  const DAYS = 201
  /** Two players in reach of the bed, and the columns of their plots. */
  const FARMERS = { ana: [3, 4, 5], bo: [6, 7] } as const
  const settings: WorldSettings = { ...DEFAULT_SETTINGS, weather: 'off' }

  /** They till on day 1, water every day and sleep: 5 water XP a day, so 1000 and the speed perk after day 200. Then ana walks. */
  function yearsLog(): { log: Intent[]; until: number } {
    const log: Intent[] = Object.keys(FARMERS).map((id) => joinIntent(0, id))
    for (let day = 0; day < DAYS; day++) {
      const start = day * (NIGHT + TICK_MS)
      for (const slot of day === 0 ? [0, 1] : [1]) {
        for (const [playerId, columns] of Object.entries(FARMERS)) {
          log.push({ type: 'selectSlot', t: start + 10 + 10 * slot, playerId, slot })
          for (const tx of columns) log.push({ type: 'useItem', t: start + 10 + 10 * slot, playerId, tx, ty: 6 })
        }
      }
      if (day < DAYS - 1) for (const playerId of Object.keys(FARMERS)) log.push({ type: 'sleep', t: start + NIGHT, playerId })
      else for (const dt of [100, 110]) log.push({ type: 'move', t: start + dt, playerId: 'ana', dx: 0, dy: 1, run: false })
    }
    return { log, until: (DAYS - 1) * (NIGHT + TICK_MS) + 200 }
  }

  it('XP and level-ups are the same in one call, again, and in chunks through a JSON clone', () => {
    const { log, until } = yearsLog()
    const whole = replay(3, log, until, settings)
    expect(eventsOfType(whole.events, 'rejected')).toEqual([])
    expect(upsOf(whole.events).flatMap((ups, day) => ups.map(({ line, level }) => [day + 1, line, level]))).toEqual([
      [20, 'water', 1],
      [70, 'water', 2],
      [200, 'water', 3],
    ])
    expect(whole.state.skills).toEqual({ ...NONE, field: 10, water: 1000 })
    expect(replay(3, log, until, settings)).toEqual(whole)

    let state = createFarm(3, settings)
    const events: GameEvent[] = []
    const CHUNK = 7770
    for (let from = 0; from < until; from += CHUNK) {
      const to = Math.min(until, from + CHUNK)
      events.push(...advance(state, log.filter(({ t }) => t >= from && t < to), to))
      state = cloneState(state)
    }
    expect(events).toEqual(whole.events)
    expect(hashState(state)).toBe(hashState(whole.state))

    on.skills = false
    const off = replay(3, log, until, settings)
    expect(off.state.skills).toEqual(NONE)
    expect(upsOf(off.events).flat()).toEqual([])
    expect(whole.state.players.ana?.y).toBeGreaterThan(off.state.players.ana?.y ?? 0)
  })
})
