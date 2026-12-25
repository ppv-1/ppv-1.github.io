// The "Upgrades" part of the shop sheet (specs/farm/almanac.md rule 9.2). Presentational: rows come from `upgradeRows`.
import { ItemIcon } from './ItemIcon.tsx'
import { MaterialCosts } from './MaterialCosts.tsx'
import { stopHeldEnter, usePressGuard } from './press-guard.ts'
import type { UpgradeRow } from './upgrades.ts'

export interface UpgradesSectionProps {
  /** `upgradeRows(state, me)`. */ rows: readonly UpgradeRow[]
  /** Upgrade pressed: the caller sends `upgrade` for the level after `row.level`. */ onUpgrade(row: UpgradeRow): void
}

export function UpgradesSection({ rows, onUpgrade }: UpgradesSectionProps) {
  const mayPress = usePressGuard()
  return (
    <section>
      <h3 className="pnl-sub">Upgrades</h3>
      <ul className="pnl-list">
        {rows.map((row) => {
          // The hours line already says the shop is closed, and the button itself says the tool is at its best.
          const reason = row.disabledReason === 'shopClosed' || row.price === null ? null : row.disabledText
          return (
            <li key={row.line} className="pnl-row pnl-shop-row pnl-upgrade-row">
              <ItemIcon frame={row.frame} size={32} />
              <span className="pnl-name">
                <span className="pnl-strong">{row.name}</span>
                <span className="tw-label">
                  Level <span className="tw-num">{row.level}</span>
                </span>
                <span className="tw-label">{row.effect}</span>
                <MaterialCosts lines={row.materials} />
              </span>
              <span className={reason === null ? 'pnl-reason pnl-row-reason' : 'tw-warn pnl-reason pnl-row-reason'}>{reason ?? ''}</span>
              <span className="pnl-act">
                {/* Stays a button at the highest level, so keyboard focus is not lost with the last upgrade. */}
                <button
                  type="button"
                  className="tw-btn"
                  aria-label={row.price === null ? `${row.name}: best there is` : `Upgrade ${row.name} for ${row.price} gold`}
                  aria-disabled={row.disabledReason !== null}
                  onKeyDown={stopHeldEnter}
                  onClick={() => {
                    if (row.disabledReason === null && mayPress()) onUpgrade(row)
                  }}
                >
                  {row.price === null ? (
                    'Best there is'
                  ) : (
                    <span>
                      Upgrade for <span className="tw-num">{row.price}</span>
                    </span>
                  )}
                </button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
