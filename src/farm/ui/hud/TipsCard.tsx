// The first-steps card (specs/farm/ui.md rule 17.4): one card directly above the action line, in the banner's place.
import './hud.css'

export interface TipsCardProps {
  /** 1-based. */ step: number
  total: number
  text: string
  onHide(): void
}

export function TipsCard({ step, total, text, onHide }: TipsCardProps) {
  return (
    <div className="tw-card hud-tips" role="status">
      <span className="tw-label">
        First steps <span className="tw-num">{step}</span> of <span className="tw-num">{total}</span>
      </span>
      <span className="hud-tips-text">{text}</span>
      {/* Out of the Tab order and blurred after a click, so Space and E keep going to the game (like the banner). */}
      <button
        type="button"
        className="tw-btn hud-tips-btn"
        tabIndex={-1}
        onClick={(event) => {
          onHide()
          event.currentTarget.blur()
        }}
      >
        Hide tips
      </button>
    </div>
  )
}
