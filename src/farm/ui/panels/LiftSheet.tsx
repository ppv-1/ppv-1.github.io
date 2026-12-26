// The question before the hoe takes something that cannot be put back as it was (specs/farm/stock.md rule 15.5).
import type { LiftPrompt } from './lift-prompt.ts'
import { Sheet } from './Sheet.tsx'

export interface LiftSheetProps {
  /** `liftPrompt(state, me, tile)`. */ prompt: LiftPrompt
  /** The caller sends the hoe's `useItem` and closes. */ onLift(): void
  /** Leave it, Close, Escape. */ onClose(): void
}

export function LiftSheet({ prompt, onLift, onClose }: LiftSheetProps) {
  return (
    <Sheet title={prompt.title} onClose={onClose} className="pnl-small">
      <p className="pnl-line">{prompt.text}</p>
      <div className="pnl-actions">
        <button type="button" className="tw-btn tw-btn-primary" onClick={onLift}>
          {prompt.button}
        </button>
        {/* The first focus is the safe answer: a Space still held from the hoe must not press the other one. */}
        <button type="button" className="tw-btn" data-autofocus onClick={onClose}>
          Leave it
        </button>
      </div>
    </Sheet>
  )
}
