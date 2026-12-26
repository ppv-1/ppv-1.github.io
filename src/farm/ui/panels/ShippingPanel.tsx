// The shipping bin sheet (specs/farm/ui.md rule 8, shipping row; rule 15.8). Rows come from `shipRows`.
import { useState } from 'react'
import { clampQuantity, sharedReason } from './rows.ts'
import type { ShipAll, ShipPanelData, ShipRow } from './rows.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { stopHeldEnter } from './press-guard.ts'
import { QuantityField } from './QuantityField.tsx'
import { Sheet } from './Sheet.tsx'

export interface ShippingPanelProps {
  /** `shipRows(state, me)`. */ data: ShipPanelData
  /** One result line (a reject message), or null. */ result: string | null
  /** Ship or Ship all pressed: the caller sends `ship { slot, count }`. */ onShip(slot: number, count: number): void
  /** `shipAll(state, me)`; without it there is no button (clearing.md rule 7.2). */ all?: ShipAll | null
  /** Ship all produce pressed: the caller sends every action of `all`, in order. */ onShipAll?(): void
  onClose(): void
}

interface ShipLineProps {
  row: ShipRow
  /** False when the reason is shown once under the sheet head instead (it applies to every row). */
  showReason: boolean
  onShip(slot: number, count: number): void
}

function ShipLine({ row, showReason, onShip }: ShipLineProps) {
  const [wanted, setWanted] = useState(1)
  const quantity = clampQuantity(wanted, row.count)
  const blocked = row.disabledReason !== null
  return (
    <li className="pnl-row pnl-ship-row">
      <ItemIcon frame={`item.${row.item}`} size={32} rarity={row.rarity} />
      <span className="pnl-name">
        <span className="pnl-strong">{row.name}</span>
        <span className="tw-label">
          <span className="tw-num">{row.count}</span> carried, <span className="tw-num">{row.valueEach}</span> gold each
        </span>
      </span>
      <QuantityField value={quantity} max={row.count} itemName={row.name} onChange={setWanted} />
      <span className="pnl-act">
        {/* The reason line is always there, so a row keeps its height when a reason appears (rule 15.8). */}
        {showReason ? <span className={row.disabledText === null ? 'pnl-reason' : 'tw-warn pnl-reason'}>{row.disabledText ?? ''}</span> : null}
        <span className="pnl-btns">
          <button type="button" className="tw-btn" aria-disabled={blocked} onClick={() => {
            if (!blocked) onShip(row.slot, quantity)
          }}>
            <span>
              Ship <span className="tw-num">{quantity}</span>
            </span>
          </button>
          <button type="button" className="tw-btn" aria-disabled={blocked} onClick={() => {
            if (!blocked) onShip(row.slot, row.count)
          }}>
            <span>
              Ship all <span className="tw-num">{row.count}</span>
            </span>
          </button>
        </span>
      </span>
    </li>
  )
}

export function ShippingPanel({ data, result, onShip, all = null, onShipAll, onClose }: ShippingPanelProps) {
  const shared = sharedReason(data.rows)
  return (
    <Sheet title="Shipping bin" onClose={onClose}>
      {shared === null ? null : <p className="tw-warn pnl-shared-reason">{shared}</p>}
      <p className="pnl-meta">The bin pays at the end of the day.</p>
      {all === null ? null : (
        <div className="pnl-ship-all">
          <button
            type="button"
            className="tw-btn tw-btn-primary"
            aria-disabled={all.disabledText !== null}
            onKeyDown={stopHeldEnter}
            onClick={() => {
              if (all.disabledText === null) onShipAll?.()
            }}
          >
            Ship all produce
          </button>
          {all.disabledText === null ? (
            <span>
              <span className="tw-num pnl-strong">{data.rows.reduce((n, row) => n + row.count, 0)}</span> items for{' '}
              <span className="tw-num pnl-strong">{data.rows.reduce((n, row) => n + row.valueAll, 0)}</span> gold
            </span>
          ) : shared === null ? (
            <span className="tw-warn">{all.disabledText}</span>
          ) : null}
        </div>
      )}
      <h3 className="pnl-sub">From your bag</h3>
      {data.rows.length === 0 ? (
        <p className="pnl-empty">You carry no produce. Harvest a ripe crop first.</p>
      ) : (
        <ul className="pnl-list">
          {data.rows.map((row) => (
            <ShipLine key={`${row.slot}.${row.item}.${row.rarity}`} row={row} showReason={shared === null} onShip={onShip} />
          ))}
        </ul>
      )}
      <p className="pnl-result" aria-live="polite">
        {result ?? ''}
      </p>
      <h3 className="pnl-sub">In the bin</h3>
      {data.bin.length === 0 ? (
        <p className="pnl-empty">The bin is empty. Drop produce here before you sleep.</p>
      ) : (
        <>
          <ul className="pnl-list">
            {data.bin.map((line) => (
              <li key={`${line.item}.${line.rarity}`} className="pnl-row pnl-bin-row">
                <ItemIcon frame={`item.${line.item}`} size={16} rarity={line.rarity} />
                <span className="pnl-name">
                  {line.name} <span className="tw-label">x <span className="tw-num">{line.count}</span></span>
                </span>
                <span className="tw-num pnl-gold">{line.value} gold</span>
              </li>
            ))}
          </ul>
          <p className="pnl-total">
            <span>Pays at day end</span>
            <span className="tw-num">{data.binTotal} gold</span>
          </p>
        </>
      )}
    </Sheet>
  )
}
