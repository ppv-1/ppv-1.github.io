// Banners (specs/farm/ui.md rules 8.6 and 15.6): waiting for others to sleep, and reconnecting. `Hud` places them
// directly above the action line, never along the top edge.
import './hud.css'

export type BannerProps =
  | { kind: 'waiting'; /** Players asleep. */ asleep: number; /** Players present. */ total: number; onWake(): void }
  | { kind: 'reconnecting'; /** Text to show; defaults to "Reconnecting to the farm". */ text?: string }

export function Banner(props: BannerProps) {
  return (
    <>
      {props.kind === 'waiting' ? (
        <div className="tw-card hud-banner" role="status">
          <span>
            Waiting for others to sleep (<span className="tw-num">{props.asleep}</span> of{' '}
            <span className="tw-num">{props.total}</span> asleep)
          </span>
          <button
            type="button"
            className="tw-btn hud-banner-btn"
            aria-label="Get up"
            onClick={(event) => {
              props.onWake()
              event.currentTarget.blur()
            }}
          >
            <kbd className="tw-kbd" aria-hidden="true">
              E
            </kbd>
            <span>Get up</span>
          </button>
        </div>
      ) : (
        <div className="tw-card hud-banner" role="status">
          <span className="hud-pulse" aria-hidden="true" />
          <span>{props.text ?? 'Reconnecting to the farm'}</span>
        </div>
      )}
    </>
  )
}
