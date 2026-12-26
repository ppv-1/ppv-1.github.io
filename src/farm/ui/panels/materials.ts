// Material prices as text for the shop (specs/farm/clearing.md rules 5 and 10.6d). Pure.
import { ITEM_NAMES, MATERIAL_IDS } from '../../engine/index.ts'
import type { FarmState, MaterialCost, MaterialId } from '../../engine/index.ts'

export interface MaterialLine {
  material: MaterialId
  need: number
  /** What the buyer's own bag holds; chests do not count (rule 5.3). */ have: number
  short: boolean
  /** "10 wood (you have 4)". */ text: string
}

/** One line for each material of `cost`; [] when it asks for none, as on a farm with Overgrowth off (rule 5.4). */
export function materialLines(state: FarmState, me: string, cost: MaterialCost): MaterialLine[] {
  const bag = state.players[me]?.inventory ?? []
  return MATERIAL_IDS.flatMap((material) => {
    const need = cost[material] ?? 0
    if (need === 0) return []
    const have = bag.reduce((n, stack) => (stack?.item === material ? n + stack.count : n), 0)
    return [{ material, need, have, short: have < need, text: `${need} ${ITEM_NAMES[material].toLowerCase()} (you have ${have})` }]
  })
}

/** "250 gold, 10 wood and 10 fibre". */
export function costText(gold: number, cost: MaterialCost): string {
  const parts = [`${gold} gold`, ...MATERIAL_IDS.flatMap((m) => (cost[m] === undefined ? [] : [`${cost[m]} ${ITEM_NAMES[m].toLowerCase()}`]))]
  return parts.join(', ').replace(/, ([^,]*)$/, ' and $1')
}
