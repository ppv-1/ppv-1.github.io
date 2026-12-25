// Season orders (specs/farm/almanac.md rules 3 and 14.3): a pure function of seed, date, size and settings.
import {
  CROPS,
  ORDER_BIG_DAY,
  ORDER_HARVEST,
  ORDER_HARVEST_SPREAD,
  ORDER_LARGE,
  ORDER_LARGE_SPREAD,
  ORDER_PERCENT,
  ORDER_SALT,
  ORDER_SMALL,
  ORDER_SMALL_SPREAD,
  ORDER_YEAR_CAP,
  REWARD_BIG_DAY_PERCENT,
  REWARD_LARGE_PERCENT,
  REWARD_PER_HARVEST,
  REWARD_SMALL_PERCENT,
  SEASONS,
  STOCK_ORDERS_ON,
} from './constants.ts'
import { nextInt } from './rng.ts'
import { stockOrder } from './stock-orders.ts'
import { stream } from './stream.ts'
import type { Order, Season, ShopCropId, WorldSettings } from './types.ts'

/** The amount formula's divisor: 4 from rule 3.3 and 100 from the percent. */
const AMOUNT_DIVISOR = 400
const LONG_SEASON_DAYS = 14

/** Rule 14.3, integer maths: ceil(base * (size + 1) * (min(year, cap) + 1) * percent * k / 400). */
function scale(base: number, year: number, size: number, percent: number, k: number): number {
  const n = base * (size + 1) * (Math.min(year, ORDER_YEAR_CAP) + 1) * percent * k
  return Math.ceil(n / AMOUNT_DIVISOR)
}

/** Rule 3.2: five orders in order, or [] when orders are off. stock.md rule 10.1: a sixth when `animals` (`orders.animals`) is above 0. */
export function boardOf(seed: number, year: number, season: Season, size: number, settings: Pick<WorldSettings, 'orders' | 'seasonDays'>, animals = 0): Order[] {
  const percent = ORDER_PERCENT[settings.orders]
  if (percent === null) return []
  const k = settings.seasonDays === LONG_SEASON_DAYS ? 2 : 1
  const seasonIndex = (year - 1) * SEASONS.length + SEASONS.indexOf(season)
  const rng = stream(seed, seasonIndex, ORDER_SALT)

  const inSeason = (Object.keys(CROPS) as ShopCropId[]).filter((c) => CROPS[c].seedPrice !== null && CROPS[c].seasons.includes(season))
  const pick = (list: ShopCropId[]): ShopCropId => list[nextInt(rng, list.length)] as ShopCropId
  const a = pick(inSeason)
  const b = pick(inSeason.filter((c) => c !== a))
  const c = pick(inSeason.filter((x) => CROPS[x].regrowDays === null))

  const deliver = (crop: ShopCropId, base: number, rewardPercent: number): Order => {
    const amount = scale(base, year, size, percent, k)
    return { kind: 'deliver', crop, amount, reward: Math.floor((amount * CROPS[crop].sellPrice * rewardPercent) / 100) }
  }
  const bigAmount = scale(ORDER_BIG_DAY[season], year, size, percent, 1)
  const o0 = deliver(a, ORDER_SMALL[a] + nextInt(rng, ORDER_SMALL_SPREAD), REWARD_SMALL_PERCENT)
  const o1 = deliver(b, ORDER_SMALL[b] + nextInt(rng, ORDER_SMALL_SPREAD), REWARD_SMALL_PERCENT)
  const o2 = deliver(c, (ORDER_LARGE[c] ?? 0) + nextInt(rng, ORDER_LARGE_SPREAD), REWARD_LARGE_PERCENT)
  const o3Amount = scale(ORDER_HARVEST + nextInt(rng, ORDER_HARVEST_SPREAD), year, size, percent, k)
  // Last, so the first five stay as they were. It draws on every farm.
  const stock = STOCK_ORDERS_ON ? stockOrder(rng, animals, settings) : null
  return [
    o0,
    o1,
    o2,
    { kind: 'harvest', amount: o3Amount, reward: o3Amount * REWARD_PER_HARVEST },
    { kind: 'bigDay', amount: bigAmount, reward: Math.floor((bigAmount * REWARD_BIG_DAY_PERCENT) / 100) },
    ...(stock === null ? [] : [stock]),
  ]
}
