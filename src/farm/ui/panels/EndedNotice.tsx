// The co-op "room ended" notice (specs/farm/ui.md rule 8, ended row). No Close button: only Back to menu.
import { useState } from 'react'
import { createOpenGuard } from './open-guard.ts'
import { Sheet } from './Sheet.tsx'

export interface EndedNoticeProps {
  /** `status().reason`, already player-facing. */ reason: string
  /** Back to menu. No Close button, no Escape. */ onMenu(): void
}

export function EndedNotice({ reason, onMenu }: EndedNoticeProps) {
  // Opens by itself during play, like the summary (rule 8.5).
  const [guard] = useState(() => createOpenGuard(performance.now()))
  return (
    <Sheet
      title="The co-op farm closed"
      className="pnl-small"
      focusSheet
      onSheetKey={(event) => {
        if (!guard.keyActivates(event, performance.now())) return
        // The same key-down must not reach the game once the sheet closes (it would interact at the door).
        event.preventDefault()
        event.stopPropagation()
        onMenu()
      }}
    >
      <p className="pnl-line">{reason}</p>
      <div className="pnl-actions">
        <button type="button" className="tw-btn tw-btn-primary" onClick={() => {
          if (guard.accepts(performance.now())) onMenu()
        }}>
          Back to menu
        </button>
      </div>
    </Sheet>
  )
}
