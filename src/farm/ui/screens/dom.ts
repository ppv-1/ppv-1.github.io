// Small DOM helpers shared by the screens.
import { useEffect, useState } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** True for an input, textarea, select or contenteditable target, where letter keys are typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'
}

/** Follows `prefers-reduced-motion` live (rule 11.1). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches)
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY)
    const onChange = (): void => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/** Calls `handler` on Escape while `active`. */
export function useEscape(active: boolean, handler: () => void): void {
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' || e.repeat) return
      e.preventDefault()
      handler()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, handler])
}

/** Moves focus to the element once on mount (screen headings, rule 8.5). */
export function useFocusOnMount<T extends HTMLElement>(ref: { current: T | null }): void {
  useEffect(() => {
    ref.current?.focus()
  }, [ref])
}
