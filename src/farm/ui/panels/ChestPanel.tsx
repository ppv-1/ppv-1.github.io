// The storage chest (specs/farm/clearing.md rule 10.4): the chest's tray over the bag's, with one move bar between them. What a press does and
// where the focus goes comes from `chestReduce`; this file draws it and moves the focus.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { FarmState, RejectReason, TileXY } from '../../engine/index.ts'
import { BAG_NOTE, CHEST_START, chestReduce, chestView, openingFocus, stepTray } from './chest-sheet.ts'
import type { ChestAction, ChestStep, TrayPos, TraySide, TraySlot } from './chest-sheet.ts'
import { ARROWS } from './InventoryPanel.tsx'
import { ItemIcon } from './ItemIcon.tsx'
import { stopHeldEnter } from './press-guard.ts'
import { QuantityField } from './QuantityField.tsx'
import { Sheet } from './Sheet.tsx'
import { describeSlot, Slot } from './Slot.tsx'

export interface ChestPanelProps {
  /** Read again on every draw: the caller draws the open sheet several times a second. */ state: FarmState
  me: string
  /** The tile of the open chest. */ tile: TileXY
  /** What became of the local player's last `store`: a new object for each `stored` event (null) and each refusal (its reason). */
  answer: { refused: RejectReason | null } | null
  /** False while the session cannot send: a move on its way is lost. */ running: boolean
  onSend(action: NonNullable<ChestStep['send']>): void
  onClose(): void
}

export function ChestPanel({ state, me, tile, answer, running, onSend, onClose }: ChestPanelProps) {
  const [ui, setUi] = useState(CHEST_START)
  const [opening] = useState(() => openingFocus(state, me, tile))
  // The one tab stop of each tray: the slot that last had the focus.
  const [stops, setStops] = useState<Record<TraySide, number>>({ chest: 0, bag: 0, [opening.side]: opening.slot })
  // Where the focus is or was last: the bar names that stack while nothing is picked.
  const [at, setAt] = useState<TrayPos>(opening)
  const slots = useRef<Record<TraySide, (HTMLButtonElement | null)[]>>({ chest: [], bag: [] })
  const button = useRef<HTMLButtonElement>(null)
  const wish = useRef<ChestStep['focus']>(null)
  const answered = useRef(answer)

  const moveFocus = (): void => {
    const to = wish.current
    wish.current = null
    if (to === 'button') button.current?.focus()
    else if (to !== null) slots.current[to.side][to.slot]?.focus()
  }

  const dispatch = (action: ChestAction): void => {
    const step = chestReduce(ui, action, state, me, tile)
    if (step.focus !== null) wish.current = step.focus
    // A `sync` left over from the last draw can run before the draw that brings the button: it must leave the waiting move alone.
    if (step.ui !== ui) setUi(step.ui)
    else if (step.focus !== null) moveFocus()
    if (step.send !== null) onSend(step.send)
    if (step.close) onClose()
  }

  // The button of the bar is there only after the draw that follows a pick.
  useLayoutEffect(moveFocus, [ui])

  // On every draw: an answer to the last move, else whatever somebody else changed.
  useEffect(() => {
    if (answer === null || answer === answered.current) return dispatch({ type: 'sync', nowMs: performance.now(), running })
    answered.current = answer
    dispatch(answer.refused === null ? { type: 'stored' } : { type: 'refused', reason: answer.refused })
  })

  // Escape with a pick puts it back, wherever the focus is; the shell's Escape (close) must not also run.
  useEffect(() => {
    if (ui.pick === null) return undefined
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.repeat) return
      event.preventDefault()
      event.stopPropagation()
      dispatch({ type: 'escape' })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const view = chestView(state, me, tile, ui)
  if (view === null) return null
  const { text, picked } = view.bar
  const focused = picked === null ? view[at.side][at.slot] : undefined

  const onArrow = (side: TraySide) => (event: KeyboardEvent) => {
    stopHeldEnter(event)
    const direction = ARROWS[event.key]
    if (direction === undefined) return
    event.preventDefault()
    const next = stepTray({ side, slot: stops[side] }, direction)
    slots.current[next.side][next.slot]?.focus()
  }

  const tray = (side: TraySide, label: string, views: readonly TraySlot[]) => (
    <div className="pnl-inv-slots" role="group" aria-label={label} onKeyDown={onArrow(side)}>
      {views.map((slot) => (
        <Slot
          key={slot.slot}
          view={slot}
          picked={slot.picked}
          locked={slot.locked}
          ref={(el) => {
            slots.current[side][slot.slot] = el
          }}
          tabIndex={slot.slot === stops[side] ? 0 : -1}
          data-autofocus={isAt(opening, slot) || undefined}
          onFocus={() => {
            setStops((old) => (old[side] === slot.slot ? old : { ...old, [side]: slot.slot }))
            setAt({ side, slot: slot.slot })
          }}
          onClick={() => dispatch({ type: 'pick', side, slot: slot.slot })}
        />
      ))}
    </div>
  )

  return (
    <Sheet title="Storage chest" onClose={onClose} className="pnl-chest">
      <div className="pnl-tray-head">
        <h3>Chest</h3>
        <span className="tw-label">{view.usedText}</span>
      </div>
      {tray('chest', 'Chest slots', view.chest)}
      <div className="pnl-move">
        {picked === null ? null : (
          <>
            <span className="pnl-move-lg">
              <ItemIcon frame={picked.frame} size={48} rarity={picked.rarity} />
            </span>
            <span className="pnl-move-sm">
              <ItemIcon frame={picked.frame} size={32} rarity={picked.rarity} />
            </span>
            <span className="pnl-name">
              <span className="pnl-strong">{picked.name}</span>
              <span className="tw-label">{picked.where}</span>
            </span>
          </>
        )}
        {focused === undefined || focused.item === null ? null : <span className="pnl-move-at pnl-strong">{describeSlot(focused)}</span>}
        <p className={picked === null ? 'pnl-move-text' : text === null ? 'pnl-reason' : 'pnl-reason tw-warn'} aria-live="polite">
          {text ?? ''}
        </p>
        {picked === null ? null : (
          <span className="pnl-btns">
            <QuantityField value={picked.quantity} max={picked.max} itemName={picked.name} onChange={(value) => dispatch({ type: 'quantity', value })} />
            <button ref={button} type="button" className="tw-btn tw-btn-primary" aria-disabled={ui.sentAt !== null} onKeyDown={stopHeldEnter} onClick={() => dispatch({ type: 'press', nowMs: performance.now() })}>
              {picked.button}
            </button>
          </span>
        )}
      </div>
      <div className="pnl-tray-head">
        <h3>Bag</h3>
        <span className="tw-label">{BAG_NOTE}</span>
      </div>
      {tray('bag', 'Bag slots', view.bag)}
      <p className="tw-label pnl-key-line">
        <kbd className="tw-kbd">Arrows</kbd> move <kbd className="tw-kbd">Enter</kbd> pick, then move <kbd className="tw-kbd">Esc</kbd> put back
      </p>
    </Sheet>
  )
}

function isAt(pos: TrayPos, slot: TraySlot): boolean {
  return pos.side === slot.side && pos.slot === slot.slot
}
