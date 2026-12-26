import { useFocusOnMount } from '../hooks.ts'

export interface ErrorPanelProps {
  /** The text to show (our own wording, never a server message). */
  message: string
  /** Shown only when a retry makes sense (for example "Cannot reach the server"). */
  onRetry?: () => void
  onBack: () => void
  backLabel?: string
}

export function ErrorPanel({ message, onRetry, onBack, backLabel = 'Back' }: ErrorPanelProps) {
  const heading = useFocusOnMount<HTMLHeadingElement>()
  return (
    <div className="panel" role="alertdialog" aria-labelledby="error-title" aria-describedby="error-text">
      <h2 id="error-title" className="panel-title is-warning" ref={heading} tabIndex={-1}>
        Something went wrong
      </h2>
      <p id="error-text">{message}</p>
      <div className="panel-actions">
        {onRetry !== undefined && (
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Retry
          </button>
        )}
        <button type="button" className={onRetry === undefined ? 'btn btn-primary' : 'btn'} onClick={onBack}>
          {backLabel}
        </button>
      </div>
    </div>
  )
}
