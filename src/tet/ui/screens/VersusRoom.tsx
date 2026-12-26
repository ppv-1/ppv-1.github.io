import { useFocusOnMount } from '../hooks.ts'
import { formatRoomCode } from '../join-code.ts'
import { CopyButton, ReadyButton, ReasonLine, SEAT_TEXT } from './RoomParts.tsx'
import type { SeatStatus } from './RoomParts.tsx'
import { VersusResult } from './VersusResult.tsx'
import type { VersusResultInfo } from './VersusResult.tsx'

export type { SeatStatus } from './RoomParts.tsx'

export interface VersusRoomProps {
  /** The 6 code symbols, or null before the room is known. */
  code: string | null
  /** Your seat and the opponent's seat. */
  you: SeatStatus
  opponent: SeatStatus
  /** Disabled while the opponent seat is empty. */
  canReady: boolean
  /** Settings is enabled only while the player is not ready. */
  canSettings: boolean
  /** Set while `showResult` is true: the result card replaces the lobby. */
  result: VersusResultInfo | null
  /** The Reduce motion setting (no spark on Ready). */
  reducedMotion: boolean
  onReady: () => void
  onSettings: () => void
  onLeave: () => void
  /** Copy the 6 symbols (without the space) to the clipboard. */
  onCopyCode: (code: string) => void
}

function Seat({ name, status }: { name: string; status: SeatStatus }) {
  return (
    <div className={`seat${status === 'empty' ? ' is-empty' : ''}`}>
      <strong>{name}</strong>
      <span className={`seat-status${status === 'ready' ? ' is-ready' : ''}`}>{SEAT_TEXT[status]}</span>
    </div>
  )
}

export function VersusRoom(props: VersusRoomProps) {
  const { code, you, opponent, canReady, canSettings, result } = props
  const heading = useFocusOnMount<HTMLHeadingElement>()
  if (result !== null) return <VersusResult info={result} {...props} />
  const waiting = opponent === 'empty'
  return (
    <main className="screen">
      <div className="stack is-wide">
        <h1 className="screen-heading" ref={heading} tabIndex={-1}>
          {waiting ? 'Waiting for opponent' : 'Lobby'}
        </h1>
        {code !== null && (
          <div className="field">
            <span className="stat-label">Room code</span>
            <span className="room-code" aria-label={`Room code ${code.split('').join(' ')}`}>
              {formatRoomCode(code)}
            </span>
            {waiting && <p className="muted">Send this code to your opponent. They choose Versus, then Join.</p>}
            <CopyButton code={code} onCopyCode={props.onCopyCode} />
          </div>
        )}
        <div className="seats" aria-label="Seats">
          <Seat name="You" status={you} />
          <Seat name="Opponent" status={opponent} />
        </div>
        <p className="muted tab-line">Keep this tab visible during a match.</p>
        <div className="row-actions">
          <ReadyButton label="Ready" pressed={you === 'ready'} disabled={!canReady} reducedMotion={props.reducedMotion} onClick={props.onReady} />
          <button type="button" className="btn" disabled={!canSettings} onClick={props.onSettings}>
            Settings
          </button>
          <button type="button" className="btn" onClick={props.onLeave}>
            Leave
          </button>
        </div>
        <ReasonLine canReady={canReady} canSettings={canSettings} />
      </div>
    </main>
  )
}
