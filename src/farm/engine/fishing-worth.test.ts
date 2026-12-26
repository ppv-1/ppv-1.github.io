// What a cast is worth over many draws: the averages of the balance model in specs/farm/pantry.md, and the price by rarity.
// Apart from fishing-catch.test.ts because both are slow, and a file runs on one core.
import { describe, expect, it } from 'vitest'
import { FISH, RARITIES, RARITY_PRICE_PERCENT, SEASONS } from './constants.ts'
import { sellPrice } from './crops.ts'
import { catchOf } from './fishing.ts'
import { addPlayer, clockMsAt, makeState } from './test-helpers.ts'

const HOME = { tx: 29, ty: 2 }
const FAR = { tx: 40, ty: 35 }
const DAY = clockMsAt(17, 59)
const NIGHT = clockMsAt(18, 0)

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
