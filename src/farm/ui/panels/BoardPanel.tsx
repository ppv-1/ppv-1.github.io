// The order board sheet: notes (specs/farm/almanac.md rule 9.1), or from the Pantry orders on an index beside one open order
// (specs/farm/pantry.md rule 7.13). Presentational: cards come from `orderCards`.
import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { PANTRY_ORDERS_ON, SEASONS } from '../../engine/index.ts'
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

function Card({ card, onDeliver }: { card: OrderCard; onDeliver(order: OrderIndex): void }) {
  const ref = useRef<HTMLLIElement>(null)
  // Finishing an order removes its button: focus stays on the card, so Tab goes on from here inside the sheet.
  useLayoutEffect(() => {
    if (card.done && document.activeElement === document.body) ref.current?.focus()
  }, [card.done])
  return (
    <li ref={ref} tabIndex={-1} className="tw-card pnl-order">
      <div className="pnl-order-head">
        <ItemIcon frame={card.icon} size={32} />
        <span>
          <span className="pnl-strong pnl-order-goal">{card.goal}</span>
          <span className="tw-label">
            Pays <span className="tw-num">{card.reward}</span> gold
          </span>
        </span>
      </div>
      <div className="pnl-order-progress">
        <span className="pnl-order-bar" aria-hidden="true">
          <span style={{ width: `${card.percent}%` }} />
        </span>
        <span className="tw-num pnl-strong">{card.progressText}</span>
      </div>
      {card.done ? <span className="pnl-stamp">Done</span> : null}
      {card.deliverable === null ? null : (
        <div className="pnl-order-act">
          <span className="tw-label">{card.deliverable === 0 ? 'None in your bag' : ''}</span>
          <button
            type="button"
            className="tw-btn"
            aria-label={card.deliverable === 0 ? `${card.goal}: none in your bag` : undefined}
            aria-disabled={card.deliverable === 0}
            onClick={() => {
              if (card.deliverable !== 0) onDeliver(card.index)
            }}
          >
            <span>
              Deliver{card.deliverable === 0 ? '' : <span className="tw-num"> {card.deliverable}</span>}
              {card.deliverNote === '' ? null : `, ${card.deliverNote}`}
            </span>
          </button>
        </div>
      )}
    </li>
  )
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
    <Sheet title="Season orders" onClose={onClose} className={PANTRY_ORDERS_ON ? 'pnl-board pnl-board-index' : 'pnl-board'}>
      {/* The result shares the first line, so nothing below it moves when it appears. */}
      <p className="pnl-meta">
        <span>{daysLeft}</span>
        <span className="pnl-strong" aria-live="polite">
          {result ?? ''}
        </span>
      </p>
      {PANTRY_ORDERS_ON ? (
        <OrderIndexView cards={cards} onDeliver={onDeliver} />
      ) : (
        <ul className="pnl-orders">
          {cards.map((card) => (
            <Card key={card.index} card={card} onDeliver={onDeliver} />
          ))}
        </ul>
      )}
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
