// The log chapters of the farm ledger (specs/farm/ledger.md rule 8.3): one page of products on the left, the chosen one on the right.
import type { FarmState, ProduceId } from '../../engine/index.ts'
import { logRowPx } from './book.ts'
import { PageHead, useRowKeys } from './Book.tsx'
import { ItemIcon, Sprite } from './ItemIcon.tsx'
import { logEntry } from './log-model.ts'
import type { LogPageView } from './log-model.ts'

export interface LogLeftProps {
  view: LogPageView
  /** Changes with the page, so the rows of another page are other buttons. */ page: number
  at: number
  onPick(index: number): void
  /** Back and Next. */ onTurn(key: 'PageUp' | 'PageDown'): void
}

export function LogLeft({ view, page, at, onPick, onTurn }: LogLeftProps) {
  const { rows, onKeyDown } = useRowKeys(view.rows.length, at, onPick)
  return (
    <>
      <PageHead title={view.title}>
        <span className="tw-label tw-num pnl-page-count">
          {view.partText === '' ? null : <span>{view.partText}</span>} <span>{view.foundText}</span>
        </span>
      </PageHead>
      <div key={page} className="pnl-log" role="group" aria-label={view.title} onKeyDown={onKeyDown}>
        {view.rows.map((row, i) => (
          <button
            key={row.item}
            ref={(el) => {
              rows.current[i] = el
            }}
            type="button"
            className={`pnl-log-row${row.found ? '' : ' pnl-log-blank'}${i === at ? ' tw-selected' : ''}`}
            style={{ height: logRowPx(view.rows.length) }}
            aria-label={row.label}
            aria-pressed={i === at}
            tabIndex={i === at ? 0 : -1}
            onClick={() => onPick(i)}
          >
            <ItemIcon frame={row.frame} size={32} />
            <span className="pnl-log-name">{row.name}</span>
            <span className="pnl-pips">
              {row.pips.map((pip, n) => (
                <Sprite key={n} frames={[pip.frame]} width={4} height={4} scale={2} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="pnl-turn">
        <button type="button" className="tw-btn" onClick={() => onTurn('PageUp')}>
          Back
        </button>
        <span className="tw-label tw-num">{view.pageText}</span>
        <button type="button" className="tw-btn" onClick={() => onTurn('PageDown')}>
          Next
        </button>
      </div>
    </>
  )
}

export function LogRight({ state, item }: { state: FarmState; item: ProduceId }) {
  const entry = logEntry(state, item)
  return (
    <>
      <div className={entry.found ? 'pnl-mount' : 'pnl-mount pnl-mount-blank'}>
        <ItemIcon frame={entry.frame} size={96} />
      </div>
      <h3 className="pnl-ticket-name pnl-log-title">{entry.name}</h3>
      {entry.text === null ? null : <p>{entry.text}</p>}
      {entry.rarities.length === 0 ? null : (
        <ul className="pnl-list">
          {entry.rarities.map((row) => (
            <li key={row.rarity} className="pnl-row pnl-rarity-row">
              {row.ring === null ? (
                <span className="pnl-ring-empty" />
              ) : (
                <span className="pnl-ring">
                  <Sprite frames={[row.ring]} width={24} height={24} scale={2} />
                  <ItemIcon frame={row.frame} size={32} rarity={row.rarity} />
                </span>
              )}
              <span className="pnl-strong">{row.word}</span>
              <span className={row.ring === null ? 'tw-label' : 'tw-num pnl-strong'}>{row.countText}</span>
              <span className="tw-label tw-num">{row.priceText}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="tw-label tw-num pnl-page-foot">{entry.footText}</p>
    </>
  )
}
