import { canJoinCode, normalizeJoinCode, ROOM_CODE_LENGTH } from '../join-code.ts'
import { useFocusOnMount } from '../hooks.ts'
import { ErrorPanel } from './ErrorPanel.tsx'

export interface VersusEntryProps {
  /** `connecting` disables both actions; `ready` is the session phase `entry`. */
  status: 'connecting' | 'ready'
  /** Set in session phase `error`: replaces the form with the error panel. */
  fatalError: { message: string; canRetry: boolean } | null
  /** Text of the last no-room, room-full or server-full error, shown over the form. */
  entryError: string | null
  /** The join field value; the screen passes only normalised values to `onJoinValueChange`. */
  joinValue: string
  onJoinValueChange: (value: string) => void
  onCreate: () => void
  /** Called with the validated 6-symbol code. */
  onJoin: (code: string) => void
  onRetry: () => void
  onBack: () => void
}

export function VersusEntry(props: VersusEntryProps) {
  const { status, fatalError, entryError, joinValue, onJoinValueChange } = props
  const heading = useFocusOnMount<HTMLHeadingElement>()
  if (fatalError !== null) {
    return (
      <main className="screen">
        <ErrorPanel message={fatalError.message} onRetry={fatalError.canRetry ? props.onRetry : undefined} onBack={props.onBack} />
      </main>
    )
  }
  const connected = status === 'ready'
  const canJoin = connected && canJoinCode(joinValue)
  return (
    <main className="screen">
      <div className="stack">
        <h1 className="screen-heading" ref={heading} tabIndex={-1}>
          Versus
        </h1>
        {/* One fixed-height row: the error replaces the connection state, so nothing below moves (ui.md rule 15.7). */}
        <p className={`status-row${entryError !== null ? ' warning' : ' muted'}`} role={entryError !== null ? 'alert' : 'status'}>
          {entryError !== null ? (
            entryError
          ) : (
            <>
              <span className={`status-dot${connected ? ' is-on' : ''}`} aria-hidden="true" />
              {connected ? 'Connected' : 'Connecting'}
            </>
          )}
        </p>
        <button type="button" className="btn btn-primary" disabled={!connected} onClick={props.onCreate}>
          Create room
        </button>
        <div className="divider muted" aria-hidden="true">
          or join a room
        </div>
        <form
          className="join-row"
          onSubmit={(e) => {
            e.preventDefault()
            if (canJoin) props.onJoin(joinValue)
          }}
        >
          <label htmlFor="room-code" className="visually-hidden">
            Room code
          </label>
          <input
            id="room-code"
            type="text"
            placeholder="6 characters"
            value={joinValue}
            maxLength={ROOM_CODE_LENGTH}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => onJoinValueChange(normalizeJoinCode(e.currentTarget.value))}
          />
          <button type="submit" className="btn" disabled={!canJoin}>
            Join
          </button>
        </form>
        <button type="button" className="btn" onClick={props.onBack}>
          Back
        </button>
      </div>
    </main>
  )
}
