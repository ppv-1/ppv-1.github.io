// The inventory sheet (specs/farm/ui.md rule 8, inventory row; rule 15.8): 24 slots, hotbar row first. Pick a
// slot, then a second slot moves it; the same slot or Escape cancels the pick. Arrow keys move focus (one tab stop).
import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { HOTBAR_SLOTS } from '../../engine/index.ts'
import { PICK_START, pickReduce, stepFocus } from './inventory-pick.ts'
import type { FocusDirection, InventorySlotView, PickAction, PickState } from './inventory-pick.ts'
import { Sheet } from './Sheet.tsx'
import { describeSlot, Slot } from './Slot.tsx'

export interface InventoryPanelProps {
  /** `inventorySlots(state, me)`; the panel keeps its own pick state (`pickReduce`). */
  slots: readonly InventorySlotView[]
  /** A pick then a second slot: the caller sends `moveItem { from, to }`. */ onMove(from: number, to: number): void
  /** `sortBag(state, me)`; without it there is no Sort button (clearing.md rule 7.1). */ sort?: { disabledText: string | null } | null
  /** Sort pressed: the caller sends `sortBag`. */ onSort?(): void
  onClose(): void
}

export const ARROWS: Readonly<Record<string, FocusDirection>> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

export function InventoryPanel({ slots, onMove, sort = null, onSort, onClose }: InventoryPanelProps) {
  const [pick, setPick] = useState<PickState>(PICK_START)
  const [focus, setFocus] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const dispatch = (action: PickAction): void => {
    const result = pickReduce(pick, action)
    setPick(result.state)
    if (result.move !== null) onMove(result.move.from, result.move.to)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const direction = ARROWS[event.key]
    if (direction !== undefined) {
      event.preventDefault()
      const next = stepFocus(focus, direction)
      setFocus(next)
      buttons.current[next]?.focus()
    } else if (event.key === 'Escape' && pick.picked !== null) {
      // Escape with a pick held cancels the pick only; the caller's Escape (close) must not also run.
      event.preventDefault()
      event.stopPropagation()
      event.nativeEvent.stopImmediatePropagation()
      dispatch({ type: 'cancel' })
    }
  }

  const facts = slots[focus]?.facts ?? null
  const picked = pick.picked === null ? undefined : slots[pick.picked]
  const status =
    pick.picked === null
      ? `Slot ${focus + 1}: ${describeSlot(slots[focus])}. ${facts === null ? '' : `${facts} `}Pick a slot, then pick where it goes.`
      : `Moving ${describeSlot(picked)} from slot ${pick.picked + 1}. Pick where it goes, or press Esc to cancel.`

  const rows: InventorySlotView[][] = []
  for (let i = 0; i < slots.length; i += HOTBAR_SLOTS) rows.push(slots.slice(i, i + HOTBAR_SLOTS))

  return (
    <Sheet title="Bag" onClose={onClose}>
      <div className="pnl-inv" role="group" aria-label="Bag slots" onKeyDown={onKeyDown}>
        {rows.map((row, r) => (
          <div key={r} className={r === 0 ? 'pnl-inv-row pnl-inv-hotbar' : 'pnl-inv-row'}>
            <span className="pnl-inv-head">
              <span className="tw-label pnl-inv-label">{r === 0 ? 'Hotbar' : `Row ${r + 1}`}</span>
              {r !== 1 || sort === null ? null : (
                <>
                  {sort.disabledText === null ? null : <span className="tw-warn pnl-reason">{sort.disabledText}</span>}
                  <button
                    type="button"
                    className="tw-btn pnl-sort"
                    aria-disabled={sort.disabledText !== null}
                    onClick={() => {
                      if (sort.disabledText !== null) return
                      // The picked slot will hold something else after the sort.
                      dispatch({ type: 'cancel' })
                      onSort?.()
                    }}
                  >
                    Sort
                  </button>
                </>
              )}
            </span>
            <span className="pnl-inv-slots">
              {row.map((view) => (
                <Slot
                  key={view.slot}
                  view={view}
                  picked={pick.picked === view.slot}
                  ref={(el) => {
                    buttons.current[view.slot] = el
                  }}
                  tabIndex={view.slot === focus ? 0 : -1}
                  onFocus={() => setFocus(view.slot)}
                  onClick={() => dispatch({ type: 'pick', slot: view.slot })}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
      <p className="pnl-result" aria-live="polite">
        {status}
      </p>
      <p className="tw-label pnl-legend">
        <span className="pnl-legend-hand" aria-hidden="true" /> In hand
      </p>
    </Sheet>
  )
}
