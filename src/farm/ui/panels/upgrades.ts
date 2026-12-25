// Tool upgrades as plain data and text for the shop, hotbar, bag, guide and notices (specs/farm/almanac.md rules 4, 7.3, 9.2). Pure.
import {
  CLEARING_TOOLS_ON,
  isClearingTool,
  ITEM_NAMES,
  OBJECTS,
  SLUICE_REACH,
  SWATH_MAX_ENERGY,
  SWATH_WIDTH,
  UPGRADE_LINES,
  upgradeMaterials,
  upgradePrice,
  validateIntent,
} from '../../engine/index.ts'
import type { FarmState, ItemId, RejectReason, UpgradedEvent, UpgradeLevel, UpgradeLine } from '../../engine/index.ts'
import { counterText } from '../messages.ts'
import { materialLines } from './materials.ts'
import type { MaterialLine } from './materials.ts'

/** The lines the shop shows. */
export const TOOL_LINES: readonly UpgradeLine[] = UPGRADE_LINES.filter((line) => CLEARING_TOOLS_ON || !isClearingTool(line))

export const UPGRADE_NAMES: Readonly<Record<UpgradeLine, string>> = {
  hoe: ITEM_NAMES.hoe,
  wateringCan: ITEM_NAMES.wateringCan,
  basket: 'Harvest basket',
  sluice: 'Sluice',
  tanglehook: ITEM_NAMES.tanglehook,
  rubblemaul: ITEM_NAMES.rubblemaul,
}

/** What this level is the first to clear: " and clears stumps". */
function opensText(line: UpgradeLine, level: UpgradeLevel): string {
  const kinds = Object.values(OBJECTS).filter((o) => o.tool === line && o.level === level)
  return level === 1 || kinds.length === 0 ? '' : ` and clears ${kinds.map((o) => `${o.name.toLowerCase()}s`).join(', ')}`
}

/** "3 tiles wide, at most 8 energy". */
export function effectText(line: UpgradeLine, level: UpgradeLevel): string {
  if (line === 'sluice') return `water runs ${SLUICE_REACH[level - 1]} tiles`
  const width = SWATH_WIDTH[level - 1]
  const energy = SWATH_MAX_ENERGY[line][level - 1]
  return width === 1 ? `1 tile, ${energy} energy` : `${width} tiles wide${opensText(line, level)}, at most ${energy} energy`
}

/** The atlas frame of an item: tools show the farm's level, where level 1 has the plain id. */
export function itemFrame(item: ItemId, upgrades: FarmState['upgrades']): string {
  const level = item === 'hoe' || item === 'wateringCan' || isClearingTool(item) ? upgrades[item] : 1
  return level === 1 ? `item.${item}` : `item.${item}.${level}`
}

export interface UpgradeRow {
  line: UpgradeLine
  name: string
  /** Atlas frame of the level the farm has now. */ frame: string
  level: UpgradeLevel
  /** What the next level does, or at the highest level what the tool does now. */ effect: string
  /** Gold for the next level, or null at the highest level. */ price: number | null
  /** What the next level costs besides gold; [] for none. */ materials: MaterialLine[]
  disabledReason: RejectReason | null
  disabledText: string | null
}

export function upgradeRows(state: FarmState, playerId: string): UpgradeRow[] {
  return TOOL_LINES.map((line) => {
    const level = state.upgrades[line]
    const price = upgradePrice(state, line)
    const next = Math.min(level + 1, 3) as UpgradeLevel
    const reason = validateIntent(state, { type: 'upgrade', t: state.time, playerId, line, level: next })
    return {
      line,
      name: UPGRADE_NAMES[line],
      frame: line === 'basket' || line === 'sluice' ? `icon.${line}.${level}` : itemFrame(line, state.upgrades),
      level,
      effect: price === null ? `Now: ${effectText(line, level)}` : `Next: ${effectText(line, next)}`,
      price,
      materials: materialLines(state, playerId, upgradeMaterials(state, line)),
      disabledReason: reason,
      disabledText: reason === null ? null : counterText(reason),
    }
  })
}

type Upgraded = Pick<UpgradedEvent, 'line' | 'level' | 'cost'>

const whatText = (e: Upgraded): string => `upgraded the ${UPGRADE_NAMES[e.line].toLowerCase()} to level ${e.level} for ${e.cost} gold.`

/** The buyer's result line in the shop. */
export function upgradedText(event: Upgraded): string {
  return `U${whatText(event).slice(1)}`
}

/** The toast the other players see. */
export function upgradedToast(event: Upgraded, buyer: string): string {
  return `${buyer} ${whatText(event)}`
}
