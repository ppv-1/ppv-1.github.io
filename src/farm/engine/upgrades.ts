// Farm-wide upgrades bought at the shop counter (specs/farm/almanac.md rule 4.2). check<X>/apply<X> contract: see the
// header of economy.ts. Depends on: constants, common, clock (isShopOpen), map (COUNTER_TILE).
import { isShopOpen } from './clock.ts'
import { checkAwakeActor, getPlayer, playerInReach } from './common.ts'
import { UPGRADE_PRICES } from './constants.ts'
import { COUNTER_TILE } from './map.ts'
import type { FarmState, GameEvent, RejectReason, UpgradeIntent, UpgradeLevel, UpgradeLine } from './types.ts'

/** Gold for the next level of a line, or null at the highest level. Reads only. */
export function upgradePrice(state: FarmState, line: UpgradeLine): number | null {
  return UPGRADE_PRICES[line][state.upgrades[line] - 1] ?? null
}

/** Rule 10.1 `upgrade` row: `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `maxLevel`, `alreadyUpgraded`, `notEnoughGold`. */
export function checkUpgrade(state: FarmState, intent: UpgradeIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  const player = getPlayer(state, intent.playerId)
  if (player === null) return 'unknownPlayer'
  if (!playerInReach(player, COUNTER_TILE.x, COUNTER_TILE.y)) return 'notAtShop'
  if (!isShopOpen(state)) return 'shopClosed'
  const price = upgradePrice(state, intent.line)
  if (price === null) return 'maxLevel'
  if (intent.level !== state.upgrades[intent.line] + 1) return 'alreadyUpgraded'
  return price > state.gold ? 'notEnoughGold' : null
}

/** Takes the gold, raises the farm's level by one and appends `upgraded`. */
export function applyUpgrade(state: FarmState, intent: UpgradeIntent, events: GameEvent[]): void {
  const { line, playerId } = intent
  const cost = upgradePrice(state, line)
  if (cost === null) return
  const level = (state.upgrades[line] + 1) as UpgradeLevel
  state.gold -= cost
  state.upgrades[line] = level
  events.push({ type: 'upgraded', t: state.time, playerId, line, level, cost })
}
