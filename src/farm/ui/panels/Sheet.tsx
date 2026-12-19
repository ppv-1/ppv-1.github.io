// The shared overlay shell (specs/farm/ui.md rules 8.5 and 15.8): a labelled modal dialog over the scrim. Focus
// moves to the first control of the body on open, Tab is trapped inside, and on close focus goes to the body so
// Space and Enter never press a button during play. Escape is the caller's (it calls `onClose`).
import { useId, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import './panels.css'

export interface SheetProps {
  /** The sheet title; labels the dialog. */ title: string
  /** Close button and caller-side Escape. Omit for `summary` and `ended` (no Close button). */
  onClose?: () => void
  /** Close stays visible but does nothing: an action that must be seen to its end is running. */ closeDisabled?: boolean
  children: ReactNode
  /** Extra class on the sheet, `pnl-*`. */ className?: string
  /**
   * Focus the sheet itself on open, not its first control: for `summary` and `ended`, which open by themselves
   * during play, so the next game key cannot press their button (rule 8.5). Tab still reaches the button.
   */
  focusSheet?: boolean
  /** A key-down while focus is on the sheet itself (not on a control inside), for `summary` and `ended`. */
  onSheetKey?: (event: KeyboardEvent<HTMLDivElement>) => void
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

function focusables(root: HTMLElement): HTMLElement[] {
  // Roving-tabindex members (tabIndex -1) are not Tab stops, so they are left out.
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0)
}

export function Sheet({ title, onClose, closeDisabled = false, children, className, focusSheet = false, onSheetKey }: SheetProps) {
  const titleId = useId()
  const sheetRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const sheet = sheetRef.current
    const body = bodyRef.current
    if (sheet === null || body === null) return undefined
    const first = focusSheet
      ? sheet
      : (body.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(body)[0] ?? focusables(sheet)[0] ?? sheet)
    first.focus()
    return () => {
      const active = document.activeElement
      if (active instanceof HTMLElement && sheet.contains(active)) active.blur()
    }
    // Focus is placed once, on open.
  }, [])

  const trapTab = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Tab' && event.target === sheetRef.current) onSheetKey?.(event)
    if (event.key !== 'Tab' || sheetRef.current === null) return
    const list = focusables(sheetRef.current)
    const first = list[0]
    const last = list[list.length - 1]
    if (first === undefined || last === undefined) {
      event.preventDefault()
      return
    }
    const active = document.activeElement
    if (event.shiftKey && (active === first || !sheetRef.current.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (
      !event.shiftKey &&
      (active === null ||
        active === last ||
        !sheetRef.current.contains(active) ||
        // Focus can sit on an element that is no Tab stop (a finished order card) after the last one.
        (last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
    ) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="tw-scrim">
      <div
        ref={sheetRef}
        className={className === undefined ? 'tw-sheet pnl-sheet' : `tw-sheet pnl-sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        <div className="tw-sheet-head pnl-head">
          <h2 id={titleId} className="pnl-title">
            {title}
          </h2>
          {onClose === undefined ? null : (
            <button type="button" className="tw-btn pnl-close" aria-disabled={closeDisabled} onClick={closeDisabled ? undefined : onClose}>
              Close
            </button>
          )}
        </div>
        <div ref={bodyRef} className="pnl-body">
          {children}
        </div>
      </div>
    </div>
  )
}
