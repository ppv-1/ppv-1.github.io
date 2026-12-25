// The stock card: the pen the player faces, animal by animal (specs/farm/stock.md rule 15.4). Text and numbers come from `stockCard`.
// It takes no focus and no pointer, and it is no live region: the action line already says what a press does.
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { iconStyle } from '../panels/icon-frame.ts'
import { ItemIcon } from '../panels/ItemIcon.tsx'
import { HAPPY_NOTCHES, stockCardPlace, TROUGH_CELLS, TROUGH_GROUP } from './stock-card.ts'
import type { StockCard as StockCardView, StockNext } from './stock-card.ts'
import './hud.css'

/** Moves the card beside the hotbar, or above the action line where there is no room (rule 15.4f to h). */
function place(card: HTMLElement): void {
  const hud = card.parentElement
  const strip = hud?.querySelector('.hud-strip')
  // A banner stands in the place of the action line, which is then not drawn.
  const action = hud?.querySelector('.hud-banner') ?? hud?.querySelector('.hud-action')
  if (hud === null || strip === null || strip === undefined || action === null || action === undefined) return
  const frame = hud.getBoundingClientRect()
  const { width, right, bottom, raised } = stockCardPlace(
    { width: frame.width, height: frame.height },
    strip.getBoundingClientRect().right - frame.left,
    action.getBoundingClientRect().top - frame.top,
  )
  Object.assign(card.style, { width: `${width}px`, right: `${right}px`, bottom: `${bottom}px` })
  card.toggleAttribute('data-raised', raised)
}

function Next({ next }: { next: StockNext }) {
  const picture = (size: 16 | 32): ReactNode => <span className="pnl-icon" style={iconStyle(next.frame, size, next.marker ?? undefined)} aria-hidden="true" />
  return (
    <span className="hud-stock-next">
      {next.kind === 'ready' ? (
        <>
          <span className="hud-icon-lg">{picture(32)}</span>
          <span className="hud-icon-sm">{picture(16)}</span>
        </>
      ) : (
        picture(16)
      )}
      <span>{next.text}</span>
    </span>
  )
}

export function StockCard({ card }: { card: StockCardView }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    const hud = el?.parentElement
    if (el === null || hud === null || hud === undefined) return undefined
    place(el)
    // The window, the name in hand and the lines of the action line all move the room that is left.
    const observer = new ResizeObserver(() => place(el))
    for (const node of [hud, ...hud.querySelectorAll('.hud-strip, .hud-action')]) observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const { trough } = card
  return (
    <div ref={ref} className="tw-card hud-stock" role="group" aria-label={card.name}>
      <span className="hud-stock-name">{card.name}</span>
      {card.empty === null ? null : <p>{card.empty}</p>}
      {card.rows.map((row) => (
        <div key={row.place} className="hud-stock-row">
          <ItemIcon frame={row.frame} size={32} />
          <span className="hud-stock-mid">
            <span>
              <b>{row.word}</b> <span className="tw-num">{row.happiness}</span>
            </span>
            <span className="hud-stock-bar" aria-hidden="true">
              <span style={{ width: `${row.happiness}%` }} />
              {HAPPY_NOTCHES.map((at) => (
                <i key={at} style={{ left: `${at}%` }} />
              ))}
            </span>
          </span>
          <Next next={row.next} />
        </div>
      ))}
      {trough === null ? null : (
        <div className="hud-stock-trough">
          <span className="hud-stock-cells" aria-hidden="true">
            {Array.from({ length: TROUGH_CELLS / TROUGH_GROUP }, (_, group) => (
              <span key={group}>
                {Array.from({ length: TROUGH_GROUP }, (_, i) => (
                  <i key={i} className={group * TROUGH_GROUP + i < trough.filled ? 'hud-cell-on' : undefined} />
                ))}
              </span>
            ))}
          </span>
          <span className={trough.warn ? 'tw-warn tw-num' : 'tw-num'}>{trough.text}</span>
          {card.likes === null ? null : <span className="tw-label">{card.likes}</span>}
        </div>
      )}
    </div>
  )
}
