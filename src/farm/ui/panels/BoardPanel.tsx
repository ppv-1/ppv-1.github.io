// The order board sheet (specs/farm/almanac.md rule 9.1). Presentational: cards come from `orderCards`.
import { useLayoutEffect, useRef } from 'react'
import { SEASONS } from '../../engine/index.ts'
import type { FarmState, OrderIndex } from '../../engine/index.ts'
import type { OrderCard } from './orders.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { Sheet } from './Sheet.tsx'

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

export function BoardPanel({ cards, daysLeft, ribbons, result, onDeliver, onClose }: BoardPanelProps) {
  if (cards.length === 0) {
    return (
      <Sheet title="Season orders" onClose={onClose}>
        <p className="pnl-empty">No orders on this farm.</p>
      </Sheet>
    )
  }
  return (
    <Sheet title="Season orders" onClose={onClose} className="pnl-board">
      {/* The result shares the first line, so nothing below it moves when it appears. */}
      <p className="pnl-meta">
        <span>{daysLeft}</span>
        <span className="pnl-strong" aria-live="polite">
          {result ?? ''}
        </span>
      </p>
      <ul className="pnl-orders">
        {cards.map((card) => (
          <Card key={card.index} card={card} onDeliver={onDeliver} />
        ))}
      </ul>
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
