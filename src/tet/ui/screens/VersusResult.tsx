import { useFocusOnMount } from '../hooks.ts'
import { CodeCopy, ReadyButton, ReasonLine, SEAT_TEXT } from './RoomParts.tsx'
import type { SeatStatus } from './RoomParts.tsx'

export interface VersusResultInfo {
  /** True when this player won; drives the banner style. */
  won: boolean
  /** "You win" or "You lose" (or "Connection lost" for a dropped loser). */
  banner: string
  /** The reason text of versus.md rule 7.3. */
  reasonText: string
  sent: number
  received: number
  lines: number
  ppsText: string
  /** `formatClock` of the local game time. */
  timeText: string
}

export interface VersusResultProps {
  info: VersusResultInfo
  /** The 6 code symbols, or null. */
  code: string | null
  you: SeatStatus
  opponent: SeatStatus
  /** False while the opponent seat is empty. */
  canReady: boolean
  canSettings: boolean
  reducedMotion: boolean
  onReady: () => void
  onSettings: () => void
  onLeave: () => void
  onCopyCode: (code: string) => void
}

/** The single result card, centred over the frozen play screen (ui.md rule 15.3). */
export function VersusResult({ info, code, you, opponent, canReady, canSettings, reducedMotion, onReady, onSettings, onLeave, onCopyCode }: VersusResultProps) {
  const heading = useFocusOnMount<HTMLHeadingElement>()
  return (
    <div className="result-overlay">
      <section className={`panel result-card ${info.won ? 'is-win' : 'is-loss'}`} aria-labelledby="result-title">
        <h1 id="result-title" className="panel-title" ref={heading} tabIndex={-1}>
          {info.banner}
        </h1>
        <p>{info.reasonText}</p>
        <dl className="result-list">
          <dt>Rows sent</dt>
          <dd>{info.sent}</dd>
          <dt>Rows received</dt>
          <dd>{info.received}</dd>
          <dt>Lines</dt>
          <dd>{info.lines}</dd>
          <dt>PPS</dt>
          <dd>{info.ppsText}</dd>
          <dt>Time</dt>
          <dd>{info.timeText}</dd>
        </dl>
        <p className="seat-line">{`You: ${SEAT_TEXT[you]}. Opponent: ${SEAT_TEXT[opponent]}`}</p>
        <div className="panel-actions">
          <ReadyButton label="Ready for rematch" pressed={you === 'ready'} disabled={!canReady} reducedMotion={reducedMotion} onClick={onReady} />
          <button type="button" className="btn" disabled={!canSettings} onClick={onSettings}>
            Settings
          </button>
          <button type="button" className="btn" onClick={onLeave}>
            Leave
          </button>
        </div>
        <ReasonLine canReady={canReady} canSettings={canSettings} />
        {code !== null && <CodeCopy code={code} onCopyCode={onCopyCode} />}
      </section>
    </div>
  )
}
