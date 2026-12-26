import { useBlurActive, useEscape, useWideLayout } from '../hooks.ts'
import { PlayfieldView } from '../PlayfieldView.tsx'
import type { Playfield } from '../../render/index.ts'
import { ErrorPanel } from './ErrorPanel.tsx'
import { LeaveDialog } from './LeaveDialog.tsx'
import { Stat } from './Stat.tsx'

/** Stats sampled by the session at most every 100 ms (ui.md rule 7.8). */
export interface VersusHud {
  /** `formatClock(state.time)`. */
  timeText: string
  lines: number
  ppsText: string
  /** `stats.attackSent`. */
  sent: number
  /** `stats.garbageReceived`. */
  received: number
}

export interface VersusPlayProps {
  hud: VersusHud
  /** "3", "2", "1", "Go" or null. */
  countdownLabel: string | null
  /** True after the local game topped out, until the server's `result` arrives. */
  waitingForResult: boolean
  /** True while the "Leave match?" dialog is open. */
  leaveOpen: boolean
  /** Phase `error`: replaces the overlays with the error panel. */
  error: { message: string; canRetry: boolean } | null
  reducedMotion: boolean
  onReady: (playfield: Playfield | null) => void
  onError: (message: string) => void
  /** Escape and the "Leave" button: ask to leave. */
  onLeaveRequest: () => void
  onLeaveStay: () => void
  onLeaveConfirm: () => void
  onRetry: () => void
  /** Error panel Back: go to the menu. */
  onBack: () => void
}

export function VersusPlay(props: VersusPlayProps) {
  const { hud, countdownLabel, waitingForResult, leaveOpen, error } = props
  useBlurActive()
  useEscape(props.onLeaveRequest, !leaveOpen && error === null)
  const wide = useWideLayout()
  const stats = (
    <>
      <Stat label="Time" value={hud.timeText} timer />
      <Stat label="Lines" value={String(hud.lines)} />
      <Stat label="PPS" value={hud.ppsText} />
      <Stat label="Sent" value={String(hud.sent)} />
      <Stat label="Received" value={String(hud.received)} />
      <button type="button" className="btn btn-small" onClick={props.onLeaveRequest}>
        Leave (Esc)
      </button>
      <p className="tab-notice">Keep this tab visible during a match</p>
    </>
  )
  return (
    <main className="play">
      {!wide && (
        <aside className="stats-panel" aria-label="Match stats">
          {stats}
        </aside>
      )}
      <div className="stage">
        <PlayfieldView
          versus
          reducedMotion={props.reducedMotion}
          onReady={props.onReady}
          onError={props.onError}
          stats={
            wide ? (
              <aside className="stats-column" aria-label="Match stats">
                {stats}
              </aside>
            ) : undefined
          }
        >
          {error !== null ? (
            <ErrorPanel message={error.message} onRetry={error.canRetry ? props.onRetry : undefined} onBack={props.onBack} />
          ) : (
            <>
              {countdownLabel !== null && (
                <div className="countdown-digit" role="status">
                  {countdownLabel}
                </div>
              )}
              {waitingForResult && (
                <div className="panel" role="status">
                  <h2 className="panel-title is-warning">Waiting for result</h2>
                </div>
              )}
            </>
          )}
        </PlayfieldView>
      </div>
      {leaveOpen && error === null && <LeaveDialog onStay={props.onLeaveStay} onLeave={props.onLeaveConfirm} />}
    </main>
  )
}
