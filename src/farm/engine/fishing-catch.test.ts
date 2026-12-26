// What bites, over many draws (specs/farm/pantry.md rule 4, PP-AC-4, and the averages of its balance model), and the switch when it is off.
// Apart from fishing.test.ts because constants under `vi.mock` read about ten times slower.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FISH, RARITIES, RARITY_PRICE_PERCENT, SCARCE_WEIGHT, SEASONS, WEATHERS } from './constants.ts'
import { sellPrice } from './crops.ts'
import { catchOf } from './fishing.ts'
import { addPlayer, clockMsAt, cloneState, eventsOfType, makeState, slotsWith } from './test-helpers.ts'
import type { FarmState, FishId, Intent, Season, Weather } from './types.ts'
import type * as weatherModule from './weather.ts'

const forced = vi.hoisted(() => ({ weather: null as string | null }))
vi.mock('./weather.ts', async (original) => {
  const real = await original<typeof weatherModule>()
  return { ...real, weatherToday: (state: FarmState) => (forced.weather as Weather | null) ?? real.weatherToday(state) }
})

const HOME = { tx: 29, ty: 2 }
const FAR = { tx: 40, ty: 35 }
const DAY = clockMsAt(17, 59)
const NIGHT = clockMsAt(18, 0)

/** The table of rule 4.3 written out once more: seasons, weather, time, pond, weight. */
const TABLE: Record<FishId, [Season[], Weather[], ('day' | 'night')[], ('home' | 'far')[], number]> = {
  siltwink: [[...SEASONS], [...WEATHERS], ['day', 'night'], ['home', 'far'], 40],
  reedmump: [['spring', 'summer'], [...WEATHERS], ['day', 'night'], ['home'], 30],
  dapplegill: [['summer', 'autumn'], [...WEATHERS], ['day'], ['home', 'far'], 30],
  rainskit: [['spring', 'summer', 'autumn'], ['rain', 'storm'], ['day', 'night'], ['home', 'far'], 25],
  sunflick: [[...SEASONS], ['bright'], ['day'], ['home', 'far'], 20],
  murkwhisk: [['autumn', 'winter'], [...WEATHERS], ['night'], ['home', 'far'], 25],
  frostnib: [['winter'], [...WEATHERS], ['day', 'night'], ['home', 'far'], 30],
  wickfin: [[...SEASONS], [...WEATHERS], ['night'], ['far'], 15],
  stormlug: [['spring', 'summer', 'autumn'], ['storm'], ['day', 'night'], ['far'], 10],
  moonladle: [['autumn', 'winter'], ['clear', 'frost'], ['night'], ['far'], 4],
}

describe('which fish bites (rule 4.3)', () => {
  it('PP-AC-4 exactly the rows that fit, each within 1 percentage point of its weight over 100,000 draws', () => {
    const measured = new Set<string>()
    for (const season of SEASONS) {
      for (const weather of WEATHERS) {
        for (const time of ['day', 'night'] as const) {
          for (const pond of ['home', 'far'] as const) {
            forced.weather = weather
            const state = makeState({ season })
            const player = addPlayer(state, 'p1')
            const line = { ...(pond === 'home' ? HOME : FAR), biteAt: time === 'day' ? DAY : NIGHT }
            const rows = Object.entries(TABLE).filter(([, [seasons, weathers, times, ponds]]) => seasons.includes(season) && weathers.includes(weather) && times.includes(time) && ponds.includes(pond))
            const ids = rows.map(([id]) => id).sort()
            // The shares depend on the rows only, so each set of rows is measured once; the rest only shows which fish come.
            const draws = measured.has(ids.join()) ? 2000 : 100_000
            measured.add(ids.join())
            const counts: Partial<Record<FishId, number>> = {}
            for (player.casts = 1; player.casts <= draws; player.casts++) {
              const { fish } = catchOf(state, player, line, 1)
              counts[fish] = (counts[fish] ?? 0) + 1
            }
            const where = `${season} ${weather} ${time} ${pond}`
            expect(Object.keys(counts).sort(), where).toEqual(ids)
            const sum = rows.reduce((total, [, row]) => total + row[4], 0)
            for (const [id, row] of rows) expect(Math.abs((counts[id as FishId] ?? 0) / draws - row[4] / sum), `${where} ${id}`).toBeLessThan(draws === 2000 ? 0.05 : 0.01)
          }
        }
      }
    }
    forced.weather = null
  }, 120_000)

  it('AL-AC-57 the rod line doubles, then triples, the weight of the scarce fish and of no other', () => {
    forced.weather = 'storm'
    const state = makeState({ season: 'summer' })
    const player = addPlayer(state, 'p1')
    // The far pond in a summer storm at night: siltwink 40, rainskit 25, wickfin 15, stormlug 10.
    for (const level of [1, 2, 3] as const) {
      state.upgrades.withyRod = level
      const weights = { siltwink: 40, rainskit: 25, wickfin: 15 * level, stormlug: 10 * level }
      const sum = Object.values(weights).reduce((a, b) => a + b, 0)
      const counts: Partial<Record<FishId, number>> = {}
      for (player.casts = 1; player.casts <= 50_000; player.casts++) {
        const { fish } = catchOf(state, player, { ...FAR, biteAt: NIGHT }, 1)
        counts[fish] = (counts[fish] ?? 0) + 1
      }
      expect(Object.keys(counts).sort()).toEqual(Object.keys(weights).sort())
      for (const [id, weight] of Object.entries(weights)) expect(Math.abs((counts[id as FishId] ?? 0) / 50_000 - weight / sum), `level ${level} ${id}`).toBeLessThan(0.01)
    }
    forced.weather = null
    expect(Object.values(FISH).filter((fish) => fish.weight <= SCARCE_WEIGHT).map((fish) => fish.name)).toEqual(['Sunflick', 'Wickfin', 'Stormlug', 'Moonladle'])
  })

  it('a pond is told by x < 40, and the time by the bite, not by the cast (rule 4.4)', () => {
    const state = makeState({ season: 'autumn', clockMs: clockMsAt(17, 58) })
    const player = addPlayer(state, 'p1')
    const seen = (tx: number, biteAt: number): Set<FishId> => {
      const fish = new Set<FishId>()
      for (player.casts = 1; player.casts <= 500; player.casts++) fish.add(catchOf(state, player, { tx, ty: 35, biteAt }, 1).fish)
      return fish
    }
    expect([seen(39, NIGHT).has('wickfin'), seen(40, NIGHT).has('wickfin')]).toEqual([false, true])
    expect([seen(39, DAY).has('murkwhisk'), seen(39, NIGHT).has('murkwhisk')]).toEqual([false, true])
  })
})

describe('what a cast is worth (balance model)', () => {
  it('a common catch averages 20.2 gold, from 15.9 to 28.7; 2 hits give 1.17 and 3 hits 1.35 times that', () => {
    const means: Record<string, number> = {}
    const sums = [0, 0, 0]
    let casts = 0
    for (const season of SEASONS) {
      for (const [time, biteAt] of [['day', DAY], ['night', NIGHT]] as const) {
        for (const [pond, tile] of [['home', HOME], ['far', FAR]] as const) {
          let total = 0
          let n = 0
          for (let year = 2; year <= 1001; year++) {
            for (let day = 1; day <= 7; day++) {
              const state = makeState({ year, season, day })
              const player = addPlayer(state, 'p1')
              for (player.casts = 1; player.casts <= 5; player.casts++) {
                for (const hits of [1, 2, 3] as const) {
                  const { fish, rarity } = catchOf(state, player, { ...tile, biteAt }, hits)
                  sums[hits - 1] = (sums[hits - 1] ?? 0) + (sellPrice(fish, rarity) ?? 0)
                }
                total += FISH[catchOf(state, player, { ...tile, biteAt }, 1).fish].sellPrice
                n++
              }
            }
          }
          means[`${pond} ${season} ${time}`] = total / n
          casts += n
        }
      }
    }
    const [one = 0, two = 0, three = 0] = sums.map((sum) => sum / casts)
    expect(Math.abs(one - 20.2)).toBeLessThan(0.2)
    expect(Math.abs(two / one - 1.17)).toBeLessThan(0.02)
    expect(Math.abs(three / one - 1.35)).toBeLessThan(0.02)
    const order = Object.entries(means).sort((a, b) => a[1] - b[1])
    const [low, high] = [order[0], order.at(-1)]
    expect([low?.[0], high?.[0]]).toEqual(['home summer night', 'far autumn night'])
    expect(Math.abs((low?.[1] ?? 0) - 15.9)).toBeLessThan(0.3)
    expect(Math.abs((high?.[1] ?? 0) - 28.7)).toBeLessThan(0.6)
  }, 120_000)

  it('a fish sells by its rarity (rule 4.7)', () => {
    expect(RARITIES.map((rarity) => sellPrice('stormlug', rarity))).toEqual(RARITIES.map((rarity) => (90 * RARITY_PRICE_PERCENT[rarity]) / 100))
  })
})

describe('while FISHING_ON is off', () => {
  afterEach(() => {
    vi.doUnmock('./constants.ts')
    vi.resetModules()
  })

  it('cast and reel are notUsable and change nothing', async () => {
    vi.resetModules()
    vi.doMock('./constants.ts', async (original) => ({ ...(await original<object>()), FISHING_ON: false }))
    const { advance } = await import('./farm.ts')
    const state = makeState()
    addPlayer(state, 'p1', { tile: { x: 28, y: 2 }, inventory: slotsWith({ 0: { item: 'withyRod', count: 1 } }) })
    const before = cloneState(state)
    const log: Intent[] = [
      { type: 'cast', t: 0, playerId: 'p1', ...HOME },
      { type: 'reel', t: 0, playerId: 'p1', hits: 3 },
    ]
    expect(eventsOfType(advance(state, log, 10), 'rejected').map((e) => e.reason)).toEqual(['notUsable', 'notUsable'])
    expect(state).toEqual({ ...before, time: 10, clockMs: 10 })
  })
})
