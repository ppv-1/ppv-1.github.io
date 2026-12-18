// Small React hooks shared by the screens.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'

/** Focus the element on mount (ui.md rule 1.4: each screen moves focus to its heading). */
export function useFocusOnMount<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  return ref
}

/** Call `handler` on Escape while `enabled`. The newest handler is always used. */
export function useEscape(handler: () => void, enabled: boolean): void {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    if (!enabled) return undefined
    const onKey = (event: KeyboardEvent): void => {
      if (event.code === 'Escape' && !event.repeat) {
        event.preventDefault()
        latest.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}

/** Blur whatever is focused so Space never activates a button during play (ui.md rule 1.4). */
export function useBlurActive(): void {
  useEffect(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body) active.blur()
  }, [])
}

const WIDE_QUERY = '(min-width: 900px)'

/** True at 900 CSS px of width and more (ui.md rule 15.1): stats go beside the board, else in the compact strip. */
export function useWideLayout(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE_QUERY)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => window.matchMedia(WIDE_QUERY).matches,
  )
}
