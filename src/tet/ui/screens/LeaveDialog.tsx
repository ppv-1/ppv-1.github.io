import { useEffect, useRef } from 'react'

export interface LeaveDialogProps {
  /** "Stay" and Escape. */
  onStay: () => void
  /** "Leave" and Enter. */
  onLeave: () => void
}

/** "Leave match?" dialog (versus.md rule 5.1). The match keeps running behind it. */
export function LeaveDialog({ onStay, onLeave }: LeaveDialogProps) {
  const leaveButton = useRef<HTMLButtonElement | null>(null)
  const latest = useRef({ onStay, onLeave })
  useEffect(() => {
    latest.current = { onStay, onLeave }
  })
  useEffect(() => {
    leaveButton.current?.focus()
    const onKey = (event: KeyboardEvent): void => {
      if (event.repeat) return
      if (event.code === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        latest.current.onStay()
      } else if (event.code === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        latest.current.onLeave()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return (
    <div className="dialog-backdrop">
      <div className="panel" role="alertdialog" aria-modal="true" aria-labelledby="leave-title">
        <h2 id="leave-title" className="panel-title">
          Leave match?
        </h2>
        <p className="muted">You forfeit the match. Enter leaves, Escape stays.</p>
        <div className="panel-actions">
          <button type="button" className="btn btn-primary btn-danger" ref={leaveButton} onClick={onLeave}>
            Leave
          </button>
          <button type="button" className="btn" onClick={onStay}>
            Stay
          </button>
        </div>
      </div>
    </div>
  )
}
