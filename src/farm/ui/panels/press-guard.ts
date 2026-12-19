// Guards for a Buy or Upgrade button whose next press would buy something else (specs/farm/almanac.md rules 9.2 and 17.8).
import { useRef } from 'react'
import type { KeyboardEvent } from 'react'

/** A second press this soon would act on a price or stock the player has not read yet, real ms. */
const PRESS_GUARD_MS = 600

/** The returned function is true when a press counts, and starts the guard time. */
export function usePressGuard(): () => boolean {
  const pressedAt = useRef(-PRESS_GUARD_MS)
  return () => {
    const now = performance.now()
    if (now - pressedAt.current < PRESS_GUARD_MS) return false
    pressedAt.current = now
    return true
  }
}

/** A held Enter would click again and again. */
export function stopHeldEnter(event: KeyboardEvent): void {
  if (event.repeat && event.key === 'Enter') event.preventDefault()
}
