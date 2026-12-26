// The card beside the machine the player faces (specs/farm/pantry.md rule 7.2). Its words come from `machineCard`, its place from `placeCard`.
// Without a question it takes no focus and no pointer, and the hint line's live region speaks for it.
import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { iconStyle } from '../panels/icon-frame.ts'
import type { Icon } from '../panels/pantry-text.ts'
import { placeCard } from './machine-card.ts'
import type { MachineCard as MachineCardView, Rect } from './machine-card.ts'

const ICON_PX = 32

function Picture({ icon }: { icon: Icon }) {
  return <span className="pnl-icon" style={iconStyle(icon.frame, ICON_PX, icon.marker ?? undefined)} aria-hidden="true" />
}

/** The status strip and the hotbar, from the HUD's upper left corner. */
function taken(hud: HTMLElement): Rect[] {
  const frame = hud.getBoundingClientRect()
  return [...hud.querySelectorAll('.hud-status, .hud-strip')].map((el) => {
    const { left, top, width, height } = el.getBoundingClientRect()
    return { left: left - frame.left, top: top - frame.top, width, height }
  })
}

export interface MachineCardProps {
  card: MachineCardView
  /** One of the two buttons of the question; true lifts the machine. */ onAnswer?(lift: boolean): void
}

export function MachineCard({ card, onAnswer }: MachineCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const { anchor, question, run } = card

  // After every commit: the text sets the size, and the camera moves the machine.
  useLayoutEffect(() => {
    const el = ref.current
    const hud = el?.parentElement
    if (el === null || hud === null || hud === undefined || anchor === null) return
    const { side, left, top, tail } = placeCard({ width: el.offsetWidth, height: el.offsetHeight }, anchor, taken(hud))
    el.dataset.side = side
    el.style.left = `${left}px`
    el.style.top = `${top}px`
    el.style.setProperty('--tail', `${tail}px`)
  })

  if (anchor === null) return null
  return (
    <div
      ref={ref}
      className="tw-card hud-machine"
      {...(question === null ? { 'aria-hidden': true } : { role: 'dialog', 'aria-modal': true, 'aria-labelledby': `${id}-name`, 'aria-describedby': `${id}-text` })}
    >
      <b id={`${id}-name`} className="hud-machine-name">{card.name}</b>
      {run === null ? null : (
        <span className="hud-machine-run">
          <Picture icon={run.from} />
          <span className="pnl-order-bar">
            <span style={{ width: `${run.percent}%` }} />
          </span>
          <Picture icon={run.to} />
        </span>
      )}
      <span id={`${id}-text`} className={card.warn ? 'hud-machine-text tw-warn' : 'hud-machine-text'}>
        {card.key === null ? card.text : (
          <>
            <kbd className="tw-kbd">{card.key}</kbd> <span>{card.text}</span>
          </>
        )}
      </span>
      {question === null ? null : <Answers {...question} onAnswer={onAnswer} />}
      <i className="hud-tail" />
    </div>
  )
}

function Answers({ leave, lift, onAnswer }: { leave: string; lift: string; onAnswer?(lift: boolean): void }) {
  const leaveRef = useRef<HTMLButtonElement>(null)
  const liftRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => leaveRef.current?.focus(), [])

  // On the window, so Tab also finds the way back after a click on the field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Tab') {
        event.preventDefault()
        ;(document.activeElement === leaveRef.current ? liftRef : leaveRef).current?.focus()
      } else if (event.repeat && (event.code === 'Space' || event.key === 'Enter')) event.preventDefault() // The key that asked is still down.
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <span className="hud-machine-btns">
      <button ref={leaveRef} type="button" className="tw-btn" onClick={() => onAnswer?.(false)}>
        {leave}
      </button>
      <button ref={liftRef} type="button" className="tw-btn" onClick={() => onAnswer?.(true)}>
        {lift}
      </button>
    </span>
  )
}
