// Pieces shared by the lobby and the result card (ui.md rule 15.3 to 15.5).
import { useState } from 'react'
import { useClickSpark } from '../bits/click-spark.ts'
import { formatRoomCode } from '../join-code.ts'

export type SeatStatus = 'ready' | 'notReady' | 'empty'

export const SEAT_TEXT: Readonly<Record<SeatStatus, string>> = { ready: 'Ready', notReady: 'Not ready', empty: 'Empty' }

const SPARK_TOKENS = ['--mino-i', '--mino-o', '--mino-s', '--mino-l'] as const

interface ReadyButtonProps {
  label: string
  pressed: boolean
  disabled: boolean
  /** The Reduce motion setting: no spark when true. */
  reducedMotion: boolean
  onClick: () => void
}

/** The one button of the ready flag: its label never changes, `aria-pressed` and the check mark show the state. */
export function ReadyButton({ label, pressed, disabled, reducedMotion, onClick }: ReadyButtonProps) {
  const spark = useClickSpark(SPARK_TOKENS, reducedMotion)
  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={disabled}
      aria-pressed={pressed}
      onClick={(event) => {
        if (!pressed) spark(event) // a burst only when becoming ready
        onClick()
      }}
    >
      {/* Always laid out, so the button never changes width when the mark appears. */}
      <span className="check-mark" aria-hidden="true" style={{ visibility: pressed ? 'visible' : 'hidden' }} />
      {label}
    </button>
  )
}

/** One muted line under the actions saying why a control is disabled (rule 15.5). Always one line high. */
export function ReasonLine({ canReady, canSettings }: { canReady: boolean; canSettings: boolean }) {
  const text = !canReady ? 'Ready unlocks when your opponent joins' : !canSettings ? 'Unready to change settings' : '\u00a0'
  return <p className="muted reason-line">{text}</p>
}

export function CopyButton({ code, onCopyCode }: { code: string; onCopyCode: (code: string) => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="row-actions">
      <button
        type="button"
        className="btn btn-small"
        onClick={() => {
          onCopyCode(code)
          setCopied(true)
        }}
      >
        Copy code
      </button>
      {copied && <span role="status">Code copied</span>}
    </div>
  )
}

/** Small footer line of the result card: the code and its copy button. */
export function CodeCopy({ code, onCopyCode }: { code: string; onCopyCode: (code: string) => void }) {
  return (
    <div className="code-footer muted">
      <span>
        Room code <strong aria-label={code.split('').join(' ')}>{formatRoomCode(code)}</strong>
      </span>
      <CopyButton code={code} onCopyCode={onCopyCode} />
    </div>
  )
}
