// Materials at the shop counter (specs/farm/clearing.md rule 5). economy.ts and upgrades.ts call these.
import { copyStack, isMachineId } from './common.ts'
import { CHEST_MATERIALS, MACHINES, UPGRADE_MATERIALS } from './constants.ts'
import type { MaterialCost } from './constants.ts'
import { removeFromSlot } from './inventory.ts'
import { stockMaterials } from './stock-shop.ts'
import type { FarmState, InventorySlot, MaterialId, ShopItemId, UpgradeLine } from './types.ts'

/** Rules 4.9 and 5.4: materials for the next level of a line; {} at the last level and with `overgrowth` off. Reads only. */
export function upgradeMaterials(state: Pick<FarmState, 'settings' | 'upgrades'>, line: UpgradeLine): MaterialCost {
  if (state.settings.overgrowth === 'off') return {}
  return UPGRADE_MATERIALS[line][state.upgrades[line] - 1] ?? {}
}

/** Rules 5.4 and 6.1, stock.md rule 1.1, pantry.md rule 6.2: materials for `count` of a shop item; {} for what costs gold only and with `overgrowth` off. Reads only. */
export function shopMaterials(state: Pick<FarmState, 'settings'>, item: ShopItemId, count: number): MaterialCost {
  if (state.settings.overgrowth === 'off') return {}
  const each = item === 'chest' ? CHEST_MATERIALS : isMachineId(item) ? MACHINES[item].materials : stockMaterials(item)
  return Object.fromEntries(entriesOf(each).map(([material, amount]) => [material, amount * count]))
}

function entriesOf(cost: MaterialCost): [MaterialId, number][] {
  return Object.entries(cost) as [MaterialId, number][]
}

/** A bag to try things on. Pure. */
export function copyBag(bag: readonly InventorySlot[]): InventorySlot[] {
  return bag.map((slot) => (slot === null ? null : copyStack(slot)))
}

/**
 * Rules 5.3 and 5.4: takes the cost out of the bag, lowest slot first. All or nothing: false, and no change, when something is short. To check only,
 * pass a copy. MUTATES `bag`.
 */
export function takeMaterials(bag: InventorySlot[], cost: MaterialCost): boolean {
  const needs = entriesOf(cost)
  const held = (item: MaterialId): number => bag.reduce((sum, slot) => sum + (slot?.item === item ? slot.count : 0), 0)
  if (needs.some(([item, count]) => held(item) < count)) return false
  for (const [item, count] of needs) {
    let left = count
    for (const [i, slot] of bag.entries()) {
      if (slot?.item !== item || left === 0) continue
      const taken = Math.min(left, slot.count)
      removeFromSlot(bag, i, taken)
      left -= taken
    }
  }
  return true
}
