// One slot button of the bag and the chest trays (specs/farm/ui.md rule 15.8, clearing.md rule 10.4).
import type { ComponentProps } from 'react'
import type { InventorySlotView } from './inventory-pick.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { rarityFrame } from './rarity-text.ts'

export interface SlotProps extends Omit<ComponentProps<'button'>, 'slot'> {
  view: InventorySlotView
  picked: boolean
  /** It cannot be picked, but keeps the focus. */ locked?: boolean
}

export function describeSlot(view: InventorySlotView | undefined): string {
  if (view === undefined || view.item === null) return 'empty'
  return view.count > 1 ? `${view.name}, ${view.count}` : view.name
}

export function Slot({ view, picked, locked = false, ...button }: SlotProps) {
  const marker = view.item === null || view.rarity === undefined ? null : rarityFrame(view.rarity)
  return (
    <button
      type="button"
      className={`pnl-slot${picked ? ' tw-selected' : ''}${view.selected ? ' pnl-slot-hand' : ''}`}
      aria-label={`Slot ${view.slot + 1}: ${describeSlot(view)}${view.selected ? ', in hand' : ''}`}
      aria-pressed={picked}
      aria-disabled={locked || undefined}
      {...button}
    >
      {view.item === null ? null : <ItemIcon frame={view.frame} size={32} />}
      {/* In the slot's margin, so it leaves the label of a bottle free. */}
      {marker === null ? null : <span className="pnl-slot-marker"><ItemIcon frame={marker} size={32} /></span>}
      {view.countText === '' ? null : <span className="pnl-slot-count tw-num">{view.countText}</span>}
    </button>
  )
}
