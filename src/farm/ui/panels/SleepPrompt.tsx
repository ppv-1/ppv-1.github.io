// The sleep prompt (specs/farm/ui.md rule 8, sleep row).
import { Sheet } from './Sheet.tsx'

export interface SleepPromptProps {
  /** Sleep: the caller sends `sleep` and closes. */ onSleep(): void
  /** Not yet, Close, Escape. */ onClose(): void
}

export function SleepPrompt({ onSleep, onClose }: SleepPromptProps) {
  return (
    <Sheet title="Go to sleep?" onClose={onClose} className="pnl-small">
      <p className="pnl-line">The day ends when everyone is asleep.</p>
      <div className="pnl-actions">
        <button type="button" className="tw-btn tw-btn-primary" onClick={onSleep}>
          Sleep
        </button>
        <button type="button" className="tw-btn" onClick={onClose}>
          Not yet
        </button>
      </div>
    </Sheet>
  )
}
