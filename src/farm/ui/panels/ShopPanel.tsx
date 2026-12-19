// The shop sheet (specs/farm/ui.md rule 8, shop row; rule 15.8). Presentational: rows come from `shopRows`.
import type { ReactNode } from 'react'
import type { ShopItemId } from '../../engine/index.ts'
import { MAX_QUANTITY, sharedReason } from './rows.ts'
import type { ShopRow } from './rows.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { QuantityField } from './QuantityField.tsx'
import { Sheet } from './Sheet.tsx'

export interface ShopPanelProps {
  /** `shopRows(state, me, quantities)`, where `quantities` is what `onQuantity` reported. */ rows: readonly ShopRow[]
  /** `shopHoursText(state)`. */ hoursText: string
  /** `state.gold`. */ gold: number
  /** One result line: `boughtText(event)` or a reject message; null for none. */ result: string | null
  /** The typed quantity of a row changed (already clamped to 1..99). */ onQuantity(item: ShopItemId, quantity: number): void
  /** Buy pressed: the caller sends `buy { item, count }`. */ onBuy(item: ShopItemId, count: number): void
  /** `channelRow(state, me, quantities)`: shown under the heading "Channels"; null hides the section. */ channelRow?: ShopRow | null
  /** The mystery packs, between the seeds and the channels (almanac.md rule 9.2). */ mystery?: ReactNode
  /** The other parts of the shop, under the channels. */ children?: ReactNode
  onClose(): void
}

export function ShopPanel({ rows, hoursText, gold, result, onQuantity, onBuy, channelRow = null, mystery, children, onClose }: ShopPanelProps) {
  // A closed shop refuses every row for the same reason: the hours line says it once, the rows stay quiet (rule 8,
  // shop row). Row-specific reasons (gold, a full bag) stay on their rows.
  const closed = sharedReason(rows) !== null && rows[0]?.disabledReason === 'shopClosed'
  return (
    <Sheet title="Seed shop" onClose={onClose} className="pnl-shop">
      <p className="pnl-meta">
        <span className={closed ? 'tw-warn pnl-hours' : 'pnl-hours'}>{hoursText}</span>
        <span>
          You have <span className="tw-num pnl-strong">{gold}</span> gold
        </span>
      </p>
      {rows.length === 0 ? (
        <p className="pnl-empty">Nothing is on sale this season.</p>
      ) : (
        <ul className="pnl-list">
          {rows.map((row) => (
            <ShopRowItem key={row.item} row={row} closed={closed} onQuantity={onQuantity} onBuy={onBuy} />
          ))}
        </ul>
      )}
      {mystery}
      {channelRow !== null && (
        <section>
          <h3 className="pnl-sub">Channels</h3>
          <ul className="pnl-list">
            <ShopRowItem row={channelRow} closed={closed} onQuantity={onQuantity} onBuy={onBuy} />
          </ul>
        </section>
      )}
      {children}
      <p className="pnl-result" aria-live="polite">
        {result ?? ''}
      </p>
    </Sheet>
  )
}

interface ShopRowItemProps {
  row: ShopRow
  closed: boolean
  onQuantity(item: ShopItemId, quantity: number): void
  onBuy(item: ShopItemId, count: number): void
}

function ShopRowItem({ row, closed, onQuantity, onBuy }: ShopRowItemProps) {
  return (
    <li className="pnl-row pnl-shop-row">
      <ItemIcon frame={`item.${row.item}`} size={32} />
      <span className="pnl-name">
        <span className="pnl-strong">{row.name}</span>
        <span className="tw-label">
          <span className="tw-num">{row.price}</span> gold each
        </span>
        <span className="tw-label">{row.facts}</span>
      </span>
      <QuantityField value={row.quantity} max={MAX_QUANTITY} itemName={row.name} onChange={(n) => onQuantity(row.item, n)} />
      {/* Always present, on its own line above the controls, so a refused row keeps its height (rule 15.8). */}
      <span className={row.disabledText === null || closed ? 'pnl-reason pnl-row-reason' : 'tw-warn pnl-reason pnl-row-reason'}>
        {closed ? '' : (row.disabledText ?? '')}
      </span>
      <span className="pnl-act">
        <button
          type="button"
          className="tw-btn"
          aria-disabled={row.disabledReason !== null}
          onClick={() => {
            if (row.disabledReason === null) onBuy(row.item, row.quantity)
          }}
        >
          <span>
            Buy for <span className="tw-num">{row.total}</span>
          </span>
        </button>
      </span>
    </li>
  )
}
