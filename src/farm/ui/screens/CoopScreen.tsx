// Co-op entry (specs/farm/ui.md rule 8, coop row; sync.md rules 4.2, 12, 14.4): name, Host, Join, one status
// row, Retry and Back. App owns the session; this screen drives its connection until it is running.
import { useEffect, useRef, useState } from 'react'
import { normalizeRoomCode } from '../../protocol/index.ts'
import type { FarmSession, SessionStatus } from '../../protocol/session.ts'
import { normalizeName } from '../storage.ts'
import { useEscape, useFocusOnMount } from './dom.ts'
import { Packet } from './Packet.tsx'

export const CONNECTING_TEXT = 'Connecting'
export const WAKING_TEXT = 'Waking the farm server. This can take up to a minute.'
export const NAME_RULE_TEXT = 'Use 1 to 16 characters for your name.'
export const CODE_RULE_TEXT = 'Enter the 6-character code.'
/** How often the entry screen drives the connection while it is not running, real ms. */
const POLL_MS = 100
const CODE_LENGTH = 6
const MS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60

/** The code field as typed: upper-cased, spaces and dashes removed, at most 6 characters. */
export function cleanCodeInput(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, '').slice(0, CODE_LENGTH)
}

/** Elapsed real time as m:ss. */
export function elapsedText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / MS_PER_SECOND))
  return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`
}

export type CoopAttempt = { kind: 'host'; useSave: boolean } | { kind: 'join'; code: string }

export interface CoopScreenProps {
  /** The date label of an `ok` solo save, or null. */
  saveLabel: string | null
  initialName: string
  /** The co-op session being connected, or null before Host or Join. */
  session: FarmSession | null
  /** Real ms when the current attempt started. */
  startedAt: number
  onStart(name: string, attempt: CoopAttempt): void
  onRetry(): void
  onBack(): void
  /** The session reached `running`. */
  onRunning(): void
}

export function CoopScreen({ saveLabel, initialName, session, startedAt, onStart, onRetry, onBack, onRunning }: CoopScreenProps) {
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const [name, setName] = useState(initialName)
  const [code, setCode] = useState('')
  const [status, setStatus] = useState<SessionStatus | null>(null)
  const [now, setNow] = useState(() => performance.now())
  useFocusOnMount(headingRef)
  useEscape(true, onBack)

  const runningRef = useRef(onRunning)
  useEffect(() => {
    runningRef.current = onRunning
  })

  // Before play there is no frame loop, so this screen ticks the connection machine itself.
  useEffect(() => {
    if (session === null) {
      setStatus(null)
      return
    }
    let done = false
    const poll = (): void => {
      if (done) return
      const t = performance.now()
      session.frame(t)
      const next = session.status()
      setStatus(next)
      setNow(t)
      if (next.phase === 'running') {
        done = true
        runningRef.current()
      }
    }
    poll()
    const id = window.setInterval(poll, POLL_MS)
    return () => {
      done = true
      window.clearInterval(id)
    }
  }, [session])

  const cleanName = normalizeName(name)
  const nameInvalid = cleanName === null
  const phase = status?.phase ?? null
  const busy = phase === 'connecting' || phase === 'waking'
  const codeValid = normalizeRoomCode(code) !== null
  // A connection state shows only in the status row (rule 8, coop row): while busy the buttons are disabled with no
  // reason line of their own, so "Connecting" is never shown twice.
  const hostReason = nameInvalid ? NAME_RULE_TEXT : null
  const codeReason = codeValid ? null : CODE_RULE_TEXT
  const hostBlocked = hostReason !== null || busy
  const joinBlocked = hostBlocked || codeReason !== null

  const start = (attempt: CoopAttempt): void => {
    if (cleanName === null || busy) return
    onStart(cleanName, attempt)
  }

  return (
    <main className="tw-screen">
      <Packet>
        <h1 ref={headingRef} tabIndex={-1} className="tw-screen-title">
          Co-op
        </h1>
        <p>Share one farm with up to 4 players, joined by a room code.</p>
        <hr className="tw-rule" />

        <div className="tw-field">
          <label className="tw-label" htmlFor="tw-coop-name">
            Your name
          </label>
          <input
            id="tw-coop-name"
            className="tw-input"
            value={name}
            autoComplete="nickname"
            spellCheck={false}
            aria-invalid={nameInvalid}
            aria-describedby={nameInvalid ? 'tw-coop-name-rule' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="tw-stack">
          {hostReason !== null && (
            <p id="tw-coop-name-rule" className="tw-help tw-warn">
              {hostReason}
            </p>
          )}
          {saveLabel !== null && (
            <button
              type="button"
              className="tw-btn-primary"
              disabled={hostBlocked}
              onClick={() => start({ kind: 'host', useSave: true })}
            >
              Host my farm ({saveLabel})
            </button>
          )}
          <button
            type="button"
            className={saveLabel === null ? 'tw-btn-primary' : 'tw-btn'}
            disabled={hostBlocked}
            onClick={() => start({ kind: 'host', useSave: false })}
          >
            Host a new farm
          </button>
        </div>

        <hr className="tw-rule" />

        <div className="tw-field">
          <label className="tw-label" htmlFor="tw-coop-code">
            Room code
          </label>
          <input
            id="tw-coop-code"
            className="tw-input tw-code-input"
            value={code}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ABC234"
            aria-describedby={codeReason !== null ? 'tw-coop-code-rule' : undefined}
            onChange={(e) => setCode(cleanCodeInput(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !joinBlocked) start({ kind: 'join', code })
            }}
          />
        </div>
        <div className="tw-stack">
          {/* The reason for a disabled Join sits directly above it (rule 15.4). */}
          {codeReason !== null && (
            <p id="tw-coop-code-rule" className="tw-help">
              {codeReason}
            </p>
          )}
          <button type="button" className="tw-btn" disabled={joinBlocked} onClick={() => start({ kind: 'join', code })}>
            Join
          </button>
        </div>

        <div className="tw-status-row" role="status" aria-live="polite">
          {busy && (
            <p className="tw-status-line">
              <span>{phase === 'waking' ? WAKING_TEXT : CONNECTING_TEXT}</span>
              {phase === 'waking' && <span className="tw-num">{elapsedText(now - startedAt)}</span>}
            </p>
          )}
          {(phase === 'error' || phase === 'ended') && status?.reason != null && (
            <div className="tw-status-line">
              <span className="tw-warn">{status.reason}</span>
              {status.canRetry && (
                <button type="button" className="tw-btn" onClick={onRetry}>
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        <button type="button" className="tw-btn" onClick={onBack}>
          Back
        </button>
      </Packet>
    </main>
  )
}
