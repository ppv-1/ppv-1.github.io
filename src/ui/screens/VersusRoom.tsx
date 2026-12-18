import { useState } from 'react'
import { useFocusOnMount } from '../hooks.ts'
import { formatRoomCode } from '../join-code.ts'
import { VersusResult } from './VersusResult.tsx'
import type { VersusResultInfo } from './VersusResult.tsx'

export type SeatStatus = 'ready' | 'notReady' | 'empty'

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
  /** Set while `showResult` is true: the result block is shown over the lobby. */
  result: VersusResultInfo | null
  onReady: () => void
  onSettings: () => void
  onLeave: () => void
  /** Copy the 6 symbols (without the space) to the clipboard. */
  onCopyCode: (code: string) => void
}

const SEAT_TEXT: Readonly<Record<SeatStatus, string>> = { ready: 'Ready', notReady: 'Not ready', empty: 'Empty' }

function Seat({ name, status }: { name: string; status: SeatStatus }) {
  return (
    <div className="seat">
      <strong>{name}</strong>
      <span className={`seat-status${status === 'ready' ? ' is-ready' : ''}`}>{SEAT_TEXT[status]}</span>
    </div>
  )
}

export function VersusRoom(props: VersusRoomProps) {
  const { code, you, opponent, canReady, canSettings, result } = props
  const heading = useFocusOnMount<HTMLHeadingElement>()
  const [copied, setCopied] = useState(false)
  const youReady = you === 'ready'
  const waiting = opponent === 'empty'
  return (
    <main className="screen">
      <div className="stack" style={{ width: 'min(32rem, 100%)' }}>
        <h1 className="screen-heading" ref={heading} tabIndex={-1}>
          {result !== null ? 'Match over' : waiting ? 'Waiting for opponent' : 'Lobby'}
        </h1>
        {code !== null && (
          <div className="field">
            <span className="stat-label">Room code</span>
            <span className="room-code" aria-label={`Room code ${code.split('').join(' ')}`}>
              {formatRoomCode(code)}
            </span>
            <div className="row-actions">
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  props.onCopyCode(code)
                  setCopied(true)
                }}
              >
                Copy code
              </button>
              {copied && <span role="status">Code copied</span>}
            </div>
          </div>
        )}
        <div className="seats" aria-label="Seats">
          <Seat name="You" status={you} />
          <Seat name="Opponent" status={opponent} />
        </div>
        {result !== null ? (
          <VersusResult info={result} ready={youReady} canReady={canReady} onReady={props.onReady} onLeave={props.onLeave} />
        ) : (
          <div className="row-actions">
            <button type="button" className="btn btn-primary" disabled={!canReady} aria-pressed={youReady} onClick={props.onReady}>
              {youReady ? 'Not ready' : 'Ready'}
            </button>
            <button type="button" className="btn" disabled={!canSettings} onClick={props.onSettings}>
              Settings
            </button>
            <button type="button" className="btn" onClick={props.onLeave}>
              Leave
            </button>
          </div>
        )}
        {result !== null && (
          <div className="row-actions">
            <button type="button" className="btn" disabled={!canSettings} onClick={props.onSettings}>
              Settings
            </button>
          </div>
        )}
        <p className="muted">Keep this tab visible during a match.</p>
      </div>
    </main>
  )
}
