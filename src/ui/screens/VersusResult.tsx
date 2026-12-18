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
  /** Local ready flag of the rematch toggle. */
  ready: boolean
  /** False while the opponent seat is empty. */
  canReady: boolean
  onReady: () => void
  onLeave: () => void
}

export function VersusResult({ info, ready, canReady, onReady, onLeave }: VersusResultProps) {
  return (
    <section className="card panel" aria-labelledby="result-title">
      <h2 id="result-title" className={`panel-title${info.won ? '' : ' is-warning'}`}>
        {info.banner}
      </h2>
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
      <div className="panel-actions">
        <button type="button" className="btn btn-primary" disabled={!canReady} aria-pressed={ready} onClick={onReady}>
          {ready ? 'Not ready' : 'Ready for rematch'}
        </button>
        <button type="button" className="btn" onClick={onLeave}>
          Leave
        </button>
      </div>
    </section>
  )
}
