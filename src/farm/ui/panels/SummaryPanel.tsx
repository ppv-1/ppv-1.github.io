// The end-of-day summary (specs/farm/ui.md rule 8, summary row). No Close button: only "Start <Season> <day>" closes it.
import type { FarmState } from '../../engine/index.ts'
import { LEDGER_ON } from '../input/bindings.ts'
import { StartBook, useStartGuard } from './Book.tsx'
import { ItemIcon, Sprite } from './ItemIcon.tsx'
import { RECAP_HEADING } from './recap.ts'
import { RecapSection } from './RecapSection.tsx'
import { Sheet } from './Sheet.tsx'
import { PlantedRow } from './SkillsChapter.tsx'
import { MACHINES_LABEL, nightPage } from './summarize.ts'
import type { DaySummary, NightPage } from './summarize.ts'

const TITLE = 'The day is over'

export interface SummaryPanelProps {
  summary: DaySummary
  /** `ripeNote(state)`: the best rare crop standing ripe now, or null. Read when the sheet draws, so a co-op state that lands late still counts. */
  ripeNote: string | null
  /** The farm now: what is new in the log and the planted rows are read when the book draws. */ state: FarmState
  /** "Start Spring 2": the caller closes the summary and resumes. No Close button, no Escape. */ onStart(): void
}

/** Everything the night did, in the order of ui.md rule 8. */
function NightLines({ summary, ripeNote }: Pick<SummaryPanelProps, 'summary' | 'ripeNote'>) {
  return (
    <>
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
    </>
  )
}

function NextMorning({ summary }: Pick<SummaryPanelProps, 'summary'>) {
  return (
    <>
      <p className="pnl-line">
        Next morning: <span className="pnl-strong">{summary.dateLabel}</span>
      </p>
      {summary.weatherNote === null ? null : <p className="pnl-line">{summary.weatherNote}</p>}
    </>
  )
}

/** "Written down tonight" (ledger.md rule 8.6): the year goals, the levels gained, then what is new in the log. */
function Written({ page }: { page: NightPage }) {
  return (
    <>
      {page.goals.length === 0 ? null : (
        <div className="pnl-written">
          <ItemIcon frame="icon.stamp" size={48} />
          <div>
            {page.goals.map((goal) => (
              <p key={goal} className="pnl-strong">{goal}</p>
            ))}
          </div>
        </div>
      )}
      {page.levels.map((level) => (
        <div key={level.title} className="pnl-written">
          <ItemIcon frame={level.icon} size={48} />
          <div>
            <p className="pnl-strong">{level.title}</p>
            <p>{level.perk}</p>
            {level.reason === null ? null : <p className="tw-label">{level.reason}</p>}
            <PlantedRow beds={level.beds} />
          </div>
        </div>
      ))}
      {page.logged.map((entry) => (
        <div key={entry.name} className="pnl-written">
          <Sprite frames={entry.icon.marker === null ? [entry.icon.frame] : [entry.icon.frame, entry.icon.marker]} width={16} height={16} scale={3} />
          <div>
            <p className="pnl-strong">{entry.name}</p>
            <p>{entry.text}</p>
          </div>
        </div>
      ))}
      {page.more === null ? null : <p>{page.more}</p>}
      {page.empty === null ? null : <p className="pnl-empty">{page.empty}</p>}
    </>
  )
}

function SummaryBook({ summary, ripeNote, state, onStart }: SummaryPanelProps) {
  const page = nightPage(summary, state)
  return (
    <StartBook
      leftTitle={TITLE}
      left={<NightLines summary={summary} ripeNote={ripeNote} />}
      rightTitle={page.heading}
      right={<Written page={page} />}
      foot={<NextMorning summary={summary} />}
      button={summary.buttonText}
      onStart={onStart}
    />
  )
}

function SummarySheet({ summary, ripeNote, onStart }: SummaryPanelProps) {
  const { onSheetKey, onClick } = useStartGuard(onStart)
  return (
    <Sheet title={TITLE} className="pnl-summary" focusSheet onSheetKey={onSheetKey}>
      <NightLines summary={summary} ripeNote={ripeNote} />
      <NextMorning summary={summary} />
      <div className="pnl-actions">
        <button type="button" className="tw-btn tw-btn-primary" onClick={onClick}>
          {summary.buttonText}
        </button>
      </div>
    </Sheet>
  )
}

/** The book of the Ledger update, or the sheet of before while none of its switches is on. */
export function SummaryPanel(props: SummaryPanelProps) {
  return LEDGER_ON ? <SummaryBook {...props} /> : <SummarySheet {...props} />
}
