// The end-of-day summary (specs/farm/ui.md rule 8, summary row). No Close button: only "Start <Season> <day>" closes it.
import { RECAP_HEADING } from './recap.ts'
import { MACHINES_LABEL } from './summarize.ts'
import type { DaySummary } from './summarize.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { useState } from 'react'
import { RecapSection } from './RecapSection.tsx'
import { createOpenGuard } from './open-guard.ts'
import { Sheet } from './Sheet.tsx'

export interface SummaryPanelProps {
  summary: DaySummary
  /** `ripeNote(state)`: the best rare crop standing ripe now, or null. Read when the sheet draws, so a co-op state that lands late still counts. */
  ripeNote: string | null
  /** "Start Spring 2": the caller closes the summary and resumes. No Close button, no Escape. */ onStart(): void
}

export function SummaryPanel({ summary, ripeNote, onStart }: SummaryPanelProps) {
  // The summary opens by itself mid-play: a game key or click right after cannot dismiss it unread (rule 8.5).
  const [guard] = useState(() => createOpenGuard(performance.now()))
  return (
    <Sheet
      title="The day is over"
      className="pnl-summary"
      focusSheet
      onSheetKey={(event) => {
        if (!guard.keyActivates(event, performance.now())) return
        // The same key-down must not reach the game once the sheet closes (it would interact at the door).
        event.preventDefault()
        event.stopPropagation()
        onStart()
      }}
    >
      {summary.hungryText === null ? null : <p className="tw-warn pnl-line">{summary.hungryText}</p>}
      {summary.forced ? <p className="pnl-meta">It got too late. The day ended at 02:00.</p> : null}
      <h3 className="pnl-sub">Shipped</h3>
      {summary.lines.length === 0 ? (
        <p className="pnl-empty">Nothing was shipped today.</p>
      ) : (
        <ul className="pnl-list">
          {summary.lines.map((line) => (
            <li key={`${line.item}.${line.rarity}`} className="pnl-row pnl-bin-row">
              <ItemIcon frame={`item.${line.item}`} size={16} rarity={line.rarity} />
              <span className="pnl-name">
                {line.name} <span className="tw-label">x <span className="tw-num">{line.count}</span></span>
              </span>
              <span className="tw-num pnl-gold">{line.gold} gold</span>
            </li>
          ))}
        </ul>
      )}
      <p className="pnl-total">
        <span>Earned</span>
        <span className="tw-num">{summary.total} gold</span>
      </p>
      {summary.machinesText === null ? null : (
        <p className="pnl-line pnl-ready">
          <span>{MACHINES_LABEL}</span> <span className="pnl-strong">{summary.machinesText}</span>
        </p>
      )}
      {summary.orderLines.length === 0 ? null : (
        <>
          <h3 className="pnl-sub">Season orders</h3>
          <ul className="pnl-list">
            {summary.orderLines.map((line) => (
              <li key={line.text} className="pnl-row pnl-player-row">
                <span className="pnl-name">{line.text}</span>
                {line.gold === null ? null : <span className="tw-num pnl-gold">{line.gold} gold</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {summary.recap === null ? null : <RecapSection heading={RECAP_HEADING} recap={summary.recap} />}
      {summary.seasonRecap === null ? null : <RecapSection heading={summary.seasonRecap.heading} recap={summary.seasonRecap.recap} />}
      {summary.paidBack === 0 ? null : (
        <p className="pnl-total pnl-paid-back">
          <span>Paid back for unfinished deliveries</span> <span className="tw-num">{summary.paidBack} gold</span>
        </p>
      )}
      {ripeNote === null ? null : <p className="pnl-line pnl-strong">{ripeNote}</p>}
      {summary.passedOut.map((line) => (
        <p key={line} className="tw-warn pnl-line">
          {line}
        </p>
      ))}
      {summary.seasonNote === null ? null : <p className="pnl-line pnl-strong">{summary.seasonNote}</p>}
      {summary.lastDayNote === null ? null : <p className="tw-warn pnl-line">{summary.lastDayNote}</p>}
      <p className="pnl-line">
        Next morning: <span className="pnl-strong">{summary.dateLabel}</span>
      </p>
      {summary.weatherNote === null ? null : <p className="pnl-line">{summary.weatherNote}</p>}
      <div className="pnl-actions">
        <button type="button" className="tw-btn tw-btn-primary" onClick={() => {
          if (guard.accepts(performance.now())) onStart()
        }}>
          {summary.buttonText}
        </button>
      </div>
    </Sheet>
  )
}
