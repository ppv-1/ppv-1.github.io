// The order board sheet: an index beside one open order (specs/farm/pantry.md rule 7.13). Presentational: cards come from `orderCards`.
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { SEASONS } from '../../engine/index.ts'
import type { FarmState, OrderIndex } from '../../engine/index.ts'
import { openOrder } from './orders.ts'
import type { OrderCard } from './orders.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { stopHeldEnter } from './press-guard.ts'
import { Sheet } from './Sheet.tsx'
import { stepRow } from './shop-tabs.ts'

export interface BoardPanelProps {
  /** `orderCards(state, me)`; empty when orders are off. */ cards: readonly OrderCard[]
  /** `daysLeftText(state)`. */ daysLeft: string
  ribbons: FarmState['ribbons']
  /** One result line, or null. */ result: string | null
  /** Deliver pressed: the caller sends `deliverActions`. */ onDeliver(order: OrderIndex): void
  onClose(): void
}

/** Every order in a row, and one of them open beside it. */
function OrderIndexView({ cards, onDeliver }: Pick<BoardPanelProps, 'cards' | 'onDeliver'>) {
  const [open, setOpen] = useState(() => openOrder(cards))
  const rows = useRef<(HTMLButtonElement | null)[]>([])
  const at = Math.min(open, cards.length - 1)
  const card = cards[at]
  const done = card?.done === true

  // Finishing an order takes its button away: the focus goes to the row.
  useLayoutEffect(() => {
    if (done && document.activeElement === document.body) rows.current[at]?.focus()
  }, [done, at])

  if (card === undefined) return null
  const { button } = card
  const onKey = (event: KeyboardEvent): void => {
    const next = stepRow(cards.length, at, event.key)
    if (next === null) return
    event.preventDefault()
    setOpen(next)
    rows.current[next]?.focus()
  }

  return (
    <div className="pnl-order-split">
      <div role="group" aria-label="Orders" onKeyDown={onKey}>
        {cards.map((row, i) => (
          <button
            key={row.index}
            ref={(el) => {
              rows.current[i] = el
            }}
            type="button"
            className={i === at ? 'pnl-index-row tw-selected' : 'pnl-index-row'}
            aria-pressed={i === at}
            tabIndex={i === at ? 0 : -1}
            data-autofocus={i === at || undefined}
            onClick={() => setOpen(i)}
          >
            <ItemIcon frame={row.icon} size={32} />
            <span className="pnl-name">{row.goal}</span>
            <span className={row.done ? 'pnl-order-done' : 'tw-num'}>{row.countText}</span>
          </button>
        ))}
      </div>
      <div className="pnl-order-open">
        <div className="pnl-order-head">
          <ItemIcon frame={card.icon} size={48} />
          <h3 className="pnl-ticket-name">{card.goal}</h3>
        </div>
        <div className="pnl-order-progress">
          <span className="tw-num pnl-strong">{card.progressText}</span>
          <span className="pnl-order-bar" aria-hidden="true">
            <span style={{ width: `${card.percent}%` }} />
          </span>
        </div>
        <dl className="pnl-points">
          {card.facts.map((fact) => (
            <Fragment key={fact.word}>
              <dt>{fact.word}</dt>
              <dd className="tw-num">{fact.text}</dd>
            </Fragment>
          ))}
        </dl>
        {done ? <span className="pnl-stamp">Done</span> : null}
        {button === null ? null : (
          <button
            type="button"
            className="tw-btn tw-btn-primary pnl-order-deliver"
            aria-disabled={button.disabled}
            onKeyDown={stopHeldEnter}
            onClick={() => {
              if (!button.disabled) onDeliver(card.index)
            }}
          >
            {button.text}
            {card.deliverNote === '' ? null : `, ${card.deliverNote}`}
          </button>
        )}
      </div>
    </div>
  )
}

export function BoardPanel({ cards, daysLeft, ribbons, result, onDeliver, onClose }: BoardPanelProps) {
  if (cards.length === 0) {
    return (
      <Sheet title="Season orders" onClose={onClose}>
        <p className="pnl-empty">No orders on this farm.</p>
      </Sheet>
    )
  }
  return (
    <Sheet title="Season orders" onClose={onClose} className="pnl-board-index">
      {/* The result shares the first line, so nothing below it moves when it appears. */}
      <p className="pnl-meta">
        <span>{daysLeft}</span>
        <span className="pnl-strong" aria-live="polite">
          {result ?? ''}
        </span>
      </p>
      <OrderIndexView cards={cards} onDeliver={onDeliver} />
      <div className="pnl-ribbons">
        <h3 className="pnl-sub">Ribbons</h3>
        {SEASONS.map((season) => (
          <span key={season}>
            <span className="pnl-season">{season}</span> <span className="tw-num pnl-strong">{ribbons[season]}</span>
          </span>
        ))}
      </div>
    </Sheet>
  )
}
