import type { Ref } from 'react'

export interface StatProps {
  label: string
  value: string
  /** Mark the value as the timer (larger text). */
  timer?: boolean
  /** Ref to the value node, for values the session writes straight to the DOM every frame. */
  valueRef?: Ref<HTMLSpanElement>
}

/** One labelled number of a stats panel. */
export function Stat({ label, value, timer = false, valueRef }: StatProps) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-value${timer ? ' is-timer' : ''}`} ref={valueRef}>
        {value}
      </span>
    </div>
  )
}
