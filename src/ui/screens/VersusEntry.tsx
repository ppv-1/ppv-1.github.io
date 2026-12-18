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
      <h1 className="screen-heading" ref={heading} tabIndex={-1}>
        Versus
      </h1>
      <div className="stack">
        <p className="muted" role="status">
          {connected ? 'Connected' : 'Connecting'}
        </p>
        {entryError !== null && (
          <p className="warning" role="alert">
            {entryError}
          </p>
        )}
        <button type="button" className="btn btn-primary" disabled={!connected} onClick={props.onCreate}>
          Create room
        </button>
        <form
          className="stack"
          style={{ width: '100%' }}
          onSubmit={(e) => {
            e.preventDefault()
            if (canJoin) props.onJoin(joinValue)
          }}
        >
          <div className="field">
            <label htmlFor="room-code">Room code</label>
            <input
              id="room-code"
              type="text"
              value={joinValue}
              maxLength={ROOM_CODE_LENGTH}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => onJoinValueChange(normalizeJoinCode(e.currentTarget.value))}
            />
          </div>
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
