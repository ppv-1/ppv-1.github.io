import type { RefObject } from 'react'
import { useBlurActive, useEscape, useWideLayout } from '../hooks.ts'
import { PlayfieldView } from '../PlayfieldView.tsx'
import type { Playfield } from '../../render/index.ts'
import { ErrorPanel } from './ErrorPanel.tsx'
import { Stat } from './Stat.tsx'
import { FinishPanel, ToppedOutPanel } from './SprintPanels.tsx'
import type { SprintFinishInfo, SprintToppedOutInfo } from './SprintPanels.tsx'

export type SprintPhase = 'countdown' | 'playing' | 'finished' | 'toppedOut'

/** The HUD values sampled by the session at most every 100 ms (sprint.md rule 4). */
export interface SprintHud {
  linesLeft: number
  /** `formatPps(...)`. */
  ppsText: string
  finesseFaults: number
  pieces: number
  /** Stored best time text, or null for "--". */
  bestText: string | null
}

export interface SprintScreenProps {
  phase: SprintPhase
  hud: SprintHud
  /** "3", "2", "1", "Go" or null (no label). */
  countdownLabel: string | null
  /** The session writes the timer text (`formatTime`) straight into this node every frame. */
  timerRef: RefObject<HTMLSpanElement | null>
  /** Set in phase `finished`. */
  finish: SprintFinishInfo | null
  /** Set in phase `toppedOut`. */
  toppedOut: SprintToppedOutInfo | null
  /** Key label of the restart action, for the "Retry (R)" buttons. */
  restartLabel: string
  reducedMotion: boolean
  /** When set, an error panel replaces the overlays (graphics failure). */
  error: string | null
  onReady: (playfield: Playfield | null) => void
  onError: (message: string) => void
  onRetry: () => void
  onMenu: () => void
}

export function SprintScreen(props: SprintScreenProps) {
  const { phase, hud, countdownLabel, timerRef, finish, toppedOut, restartLabel, reducedMotion, error } = props
  useBlurActive()
  useEscape(props.onMenu, true)
  const wide = useWideLayout()
  const stats = (
    <>
      <Stat label="Time" value="0:00.000" timer valueRef={timerRef} />
      <Stat label="Lines left" value={String(hud.linesLeft)} />
      <Stat label="PPS" value={hud.ppsText} />
      <Stat label="Finesse faults" value={String(hud.finesseFaults)} />
      <Stat label="Pieces" value={String(hud.pieces)} />
      <Stat label="Best" value={hud.bestText ?? '--'} />
      <button type="button" className="btn btn-small" onClick={props.onMenu}>
        Menu (Esc)
      </button>
    </>
  )
  return (
    <main className="play">
      {!wide && (
        <aside className="stats-panel" aria-label="Sprint stats">
          {stats}
        </aside>
      )}
      <div className="stage">
        <PlayfieldView
          versus={false}
          reducedMotion={reducedMotion}
          onReady={props.onReady}
          onError={props.onError}
          stats={wide ? <aside className="stats-column" aria-label="Sprint stats">{stats}</aside> : undefined}
        >
          {error !== null ? (
            <ErrorPanel message={error} onBack={props.onMenu} backLabel="Menu" />
          ) : (
            <>
              {(phase === 'countdown' || phase === 'playing') && countdownLabel !== null && (
                <div className="countdown-digit" role="status">
                  {countdownLabel}
                </div>
              )}
              {phase === 'finished' && finish !== null && (
                <FinishPanel info={finish} restartLabel={restartLabel} onRetry={props.onRetry} onMenu={props.onMenu} />
              )}
              {phase === 'toppedOut' && toppedOut !== null && (
                <ToppedOutPanel info={toppedOut} restartLabel={restartLabel} onRetry={props.onRetry} onMenu={props.onMenu} />
              )}
            </>
          )}
        </PlayfieldView>
      </div>
    </main>
  )
}
