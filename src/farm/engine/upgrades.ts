// Farm-wide upgrades bought at the shop counter (specs/farm/almanac.md rule 4.2), and the width and cost their levels give (rules 4.3, 4.4). check<X>/apply<X> contract: see the
// header of economy.ts. Depends on: constants, common, clock (isShopOpen), map (COUNTER_TILE), materials, skills.
import { isShopOpen } from './clock.ts'
import { checkAwakeActor, getPlayer, playerInReach } from './common.ts'
import {
  CLEARING_TOOLS_ON,
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_RUBBLEMAUL,
  ENERGY_TANGLEHOOK,
  ENERGY_WATER,
  FISHING_ON,
  SWATH_MAX_ENERGY,
  SWATH_WIDTH,
  UPGRADE_ENERGY_CAP,
  UPGRADE_PRICES,
} from './constants.ts'
import { COUNTER_TILE } from './map.ts'
import { copyBag, takeMaterials, upgradeMaterials } from './materials.ts'
import { baseEnergy } from './skills.ts'
import type { FarmState, GameEvent, Player, RejectReason, TileXY, UpgradeIntent, UpgradeLevel, UpgradeLine } from './types.ts'

export type SwathLine = keyof typeof SWATH_MAX_ENERGY
const BASE_ENERGY: Readonly<Record<SwathLine, number>> = {
  hoe: ENERGY_HOE,
  wateringCan: ENERGY_WATER,
  basket: ENERGY_HARVEST,
  tanglehook: ENERGY_TANGLEHOOK,
  rubblemaul: ENERGY_RUBBLEMAUL,
}

/** almanac.md rule 4.3: the target, then the tiles beside it across the facing, lower coordinate first. Not clipped to the map. */
export function swath(state: FarmState, player: Player, line: SwathLine, tx: number, ty: number): TileXY[] {
  const tiles: TileXY[] = [{ x: tx, y: ty }]
  const alongX = player.facing === 'up' || player.facing === 'down'
  for (let d = 1; 2 * d < (SWATH_WIDTH[state.upgrades[line] - 1] ?? 1); d++) {
    for (const side of [-d, d]) tiles.push(alongX ? { x: tx + side, y: ty } : { x: tx, y: ty + side })
  }
  return tiles
}

/** almanac.md rule 4.4: energy for `n` tiles, the lowest among the owned levels that reach that many. */
export function swathCost(state: FarmState, line: SwathLine, n: number): number {
  const base = BASE_ENERGY[line]
  const owned = SWATH_MAX_ENERGY[line].slice(0, state.upgrades[line])
  return Math.min(n * base, ...owned.filter((_, i) => (SWATH_WIDTH[i] ?? 0) >= n))
}

/** Gold for the next level of a line, or null at the highest level, at the energy cap, or while the line is switched off. Reads only. */
export function upgradePrice(state: FarmState, line: UpgradeLine): number | null {
  if (!CLEARING_TOOLS_ON && (line === 'tanglehook' || line === 'rubblemaul')) return null
  if (!FISHING_ON && line === 'withyRod') return null
  if (line === 'energy' && baseEnergy(state) >= UPGRADE_ENERGY_CAP) return null
  return UPGRADE_PRICES[line][state.upgrades[line] - 1] ?? null
}

/** Rule 10.1 `upgrade` row: `unknownPlayer`, `asleep`, `notAtShop`, `shopClosed`, `maxLevel`, `alreadyUpgraded`, `notEnoughGold`, `notEnoughItems` (clearing.md rule 5.4). */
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
  if (price > state.gold) return 'notEnoughGold'
  return takeMaterials(copyBag(player.inventory), upgradeMaterials(state, intent.line)) ? null : 'notEnoughItems'
}

/** Takes the gold, and the materials from the buyer's bag, raises the farm's level by one and appends `upgraded`. */
export function applyUpgrade(state: FarmState, intent: UpgradeIntent, events: GameEvent[]): void {
  const { line, playerId } = intent
  const player = getPlayer(state, playerId)
  const cost = upgradePrice(state, line)
  if (player === null || cost === null || !takeMaterials(player.inventory, upgradeMaterials(state, line))) return
  const level = (state.upgrades[line] + 1) as UpgradeLevel
  state.gold -= cost
  state.upgrades[line] = level
  events.push({ type: 'upgraded', t: state.time, playerId, line, level, cost })
}
