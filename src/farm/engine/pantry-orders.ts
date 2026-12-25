// The `catch` and `make` orders of a season's board (specs/farm/pantry.md rules 8.1 to 8.5). Owner: PP3. board.ts and orders.ts import this file, so it
// must not import them; the counting is `countFished` and `countMade` in orders.ts. Both functions are called only while PANTRY_ORDERS_ON.
import {
  ORDER_CATCH,
  ORDER_CATCH_SPREAD,
  ORDER_MAKE,
  ORDER_MAKE_MACHINES,
  ORDER_MAKE_SPREAD,
  REWARD_PER_CATCH,
  REWARD_PER_MADE,
} from './constants.ts'
import { nextInt } from './rng.ts'
import type { RngHolder } from './rng.ts'
import type { FarmState, Order, OrdersState } from './types.ts'

/**
 * Rules 8.3 and 8.4: the orders that are on, `catch` first. Must always make both draws, `catch` then `make`, also for an order that is off.
 * `scaled(base, size)` is almanac.md rule 14.3 for this board; `catch` passes the board's `size`, `make` always 1. MUTATES `rng`.
 */
export function pantryOrders(rng: RngHolder, extras: OrdersState['extras'], size: number, scaled: (base: number, size: number) => number): Order[] {
  const fish = scaled(ORDER_CATCH + nextInt(rng, ORDER_CATCH_SPREAD), size)
  const goods = scaled(ORDER_MAKE + nextInt(rng, ORDER_MAKE_SPREAD), 1)
  return [
    ...(extras.catch ? [{ kind: 'catch' as const, amount: fish, reward: fish * REWARD_PER_CATCH }] : []),
    ...(extras.make ? [{ kind: 'make' as const, amount: goods, reward: goods * REWARD_PER_MADE }] : []),
  ]
}

/** Rule 8.2, at a season change before the tallies are reset: fish landed this season by anyone, absent records too; machines that stand. Reads only. */
export function pantryExtras(state: FarmState): OrdersState['extras'] {
  const records = [...Object.values(state.players), ...Object.values(state.absent)]
  return {
    catch: records.some((record) => record.thisSeason.fished > 0),
    make: Object.keys(state.machines).length >= ORDER_MAKE_MACHINES,
  }
}
