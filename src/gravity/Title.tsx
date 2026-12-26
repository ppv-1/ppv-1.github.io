import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/**
 * The heading of a panel. It takes the keyboard focus when nothing else has it: when the panel opens, and again when
 * `part` changes and the control that had the focus is gone.
 */
export function Title({ children, part }: { children: ReactNode; part?: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) heading.current?.focus()
  }, [part])
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  )
}
