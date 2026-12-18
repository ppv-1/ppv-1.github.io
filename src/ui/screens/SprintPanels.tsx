import { useEffect, useRef } from 'react'

export interface SprintFinishInfo {
  /** `formatTime(finishTime)`. */
  timeText: string
  /** True when this run is a new personal best (stays true when saving failed). */
  newBest: boolean
  /** False when the best run could not be written; the panel then says "Best not saved". */
  saved: boolean
  /** Stored best time text, or null when none exists. Shown as "Best" when not a new best. */
  bestText: string | null
  pieces: number
  ppsText: string
  finesseFaults: number
  lines: number
}

export interface SprintToppedOutInfo {
  /** One of the two reason texts of sprint.md rule 8.2. */
  reasonText: string
  /** `formatTime(state.time)`. */
  timeText: string
  lines: number
  pieces: number
}

interface PanelActions {
  /** Key label of the restart action, for the button text. */
  restartLabel: string
  onRetry: () => void
  onMenu: () => void
}

function useFocusRetry() {
  const ref = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  return ref
}

export function FinishPanel({ info, restartLabel, onRetry, onMenu }: PanelActions & { info: SprintFinishInfo }) {
  const retry = useFocusRetry()
  return (
    <div className="panel" role="dialog" aria-labelledby="finish-title">
      <h2 id="finish-title" className="panel-title">
        Finished
      </h2>
      <div className="panel-big" aria-label="Time">
        {info.timeText}
      </div>
      {info.newBest ? (
        <span className="badge">New best</span>
      ) : (
        <span className="muted">Best {info.bestText ?? '--'}</span>
      )}
      {info.newBest && !info.saved && (
        <span className="warning" role="status">
          Best not saved
        </span>
      )}
      <dl className="result-list">
        <dt>Pieces</dt>
        <dd>{info.pieces}</dd>
        <dt>PPS</dt>
        <dd>{info.ppsText}</dd>
        <dt>Finesse faults</dt>
        <dd>{info.finesseFaults}</dd>
        <dt>Lines</dt>
        <dd>{info.lines}</dd>
      </dl>
      <div className="panel-actions">
        <button type="button" className="btn btn-primary" ref={retry} onClick={onRetry}>
          Retry ({restartLabel})
        </button>
        <button type="button" className="btn" onClick={onMenu}>
          Menu (Esc)
        </button>
      </div>
    </div>
  )
}

export function ToppedOutPanel({ info, restartLabel, onRetry, onMenu }: PanelActions & { info: SprintToppedOutInfo }) {
  const retry = useFocusRetry()
  return (
    <div className="panel" role="dialog" aria-labelledby="topout-title">
      <h2 id="topout-title" className="panel-title is-warning">
        Topped out
      </h2>
      <p>{info.reasonText}</p>
      <dl className="result-list">
        <dt>Time survived</dt>
        <dd>{info.timeText}</dd>
        <dt>Lines</dt>
        <dd>{info.lines}</dd>
        <dt>Pieces</dt>
        <dd>{info.pieces}</dd>
      </dl>
      <div className="panel-actions">
        <button type="button" className="btn btn-primary" ref={retry} onClick={onRetry}>
          Retry ({restartLabel})
        </button>
        <button type="button" className="btn" onClick={onMenu}>
          Menu (Esc)
        </button>
      </div>
    </div>
  )
}
