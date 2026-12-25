// The sixth order of a season's board (specs/farm/stock.md rules 10.1 to 10.5). Owner: SK5. board.ts and orders.ts import this file, so it must not
// import them; the counting is `countTend` and `countCollected` in orders.ts.
import { REWARD_PER_COLLECT, REWARD_PER_TEND, STOCK_ORDER_PERCENT } from './constants.ts'
import { nextInt } from './rng.ts'
import type { RngHolder } from './rng.ts'
import type { FarmState, Order, WorldSettings } from './types.ts'

/** Rules 10.1 to 10.3: always makes its one draw from the board's stream, also when it gives null (no animals, or orders off). MUTATES `rng`. */
export function stockOrder(rng: RngHolder, animals: number, settings: Pick<WorldSettings, 'orders' | 'seasonDays'>): Order | null {
  const kind = nextInt(rng, 2) === 0 ? 'tend' : 'collect'
  if (animals <= 0 || settings.orders === 'off') return null
  const amount = Math.ceil((animals * settings.seasonDays * STOCK_ORDER_PERCENT[settings.orders]) / 100)
  return { kind, amount, reward: amount * (kind === 'tend' ? REWARD_PER_TEND : REWARD_PER_COLLECT) }
}

/** Rule 9.6: the animals in pens now, 0..12. Reads only. */
export function animalsInPens(state: Pick<FarmState, 'pens'>): number {
  return Object.values(state.pens).reduce((sum, pen) => sum + pen.animals.length, 0)
}
