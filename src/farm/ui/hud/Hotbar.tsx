// The hotbar strip with the in-hand card (specs/farm/ui.md rule 15.6). Slot buttons are not Tab stops and drop focus
// after a click, so Space never presses one and the focus ring never sits on a slot other than the selected one
// (rule 8.5). Keys 1 to 8 and the wheel select slots.
import type { MouseEvent } from 'react'
import { ItemIcon } from '../panels/ItemIcon.tsx'
import type { HotbarSlotView } from './snapshot.ts'

export interface HotbarProps {
  slots: readonly HotbarSlotView[]
  onSelectSlot(slot: number): void
}

function slotLabel(view: HotbarSlotView): string {
  if (view.item === null) return `Slot ${view.key}: empty`
  return view.count > 1 ? `Slot ${view.key}: ${view.name}, ${view.count}` : `Slot ${view.key}: ${view.name}`
}

export function Hotbar({ slots, onSelectSlot }: HotbarProps) {
  const selected = slots.find((s) => s.selected)
  const inHand = selected === undefined || selected.item === null ? 'Empty hand' : selected.name
  return (
    <div className="hud-strip">
      <div className="tw-card hud-hand">
        <span className="tw-label">In hand</span>
        <span className="hud-hand-name">{inHand}</span>
      </div>
      <div className="hud-slots" role="group" aria-label="Hotbar">
        {slots.map((view) => (
          <button
            key={view.slot}
            type="button"
            className={view.selected ? 'hud-slot hud-slot-on' : 'hud-slot'}
            aria-pressed={view.selected}
            aria-label={slotLabel(view)}
            tabIndex={-1}
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              onSelectSlot(view.slot)
              event.currentTarget.blur()
            }}
          >
            <span className="hud-slot-key tw-num" aria-hidden="true">
              {view.key}
            </span>
            {view.item === null ? null : (
              <>
                <span className="hud-icon-lg">
                  <ItemIcon frame={view.frame} size={48} rarity={view.rarity} />
                </span>
                <span className="hud-icon-sm">
                  <ItemIcon frame={view.frame} size={32} rarity={view.rarity} />
                </span>
              </>
            )}
            {view.countText === '' ? null : (
              <span className="hud-slot-count tw-num" aria-hidden="true">
                {view.countText}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
