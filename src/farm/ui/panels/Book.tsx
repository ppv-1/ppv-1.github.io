// The open book of the Ledger update (specs/farm/ledger.md rule 8): two pages in one dialog, with chapter tabs on its edge for the ledger, or
// with one start button for the two books that open by themselves. Sizes come from `bookLayout`.
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from 'react'
import { bookLayout, summaryWidth } from './book.ts'
import type { BookLayout } from './book.ts'
import { createOpenGuard } from './open-guard.ts'
import { useDialog } from './Sheet.tsx'
import { stepRow } from './shop-tabs.ts'

function onResize(listener: () => void): () => void {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

/** Without a window (unit tests) the design size counts. */
export function useBookLayout(): { layout: BookLayout; windowWidth: number } {
  const width = useSyncExternalStore(onResize, () => window.innerWidth, () => 1280)
  const height = useSyncExternalStore(onResize, () => window.innerHeight, () => 720)
  return { layout: bookLayout(width, height), windowWidth: width }
}

function pageStyle(layout: BookLayout, width: number): CSSProperties {
  return {
    width,
    height: layout.book.height,
    '--page-pad': `${layout.padY}px ${layout.padX}px`,
    '--page-gap': `${layout.gap}px`,
  } as CSSProperties
}

export interface TabbedBookProps {
  /** Names the dialog. */ label: string
  layout: BookLayout
  /** Labels the pages: the id of the open tab. */ tabId: string
  left: ReactNode
  right: ReactNode
  tabs: ReactNode
  onKey(event: KeyboardEvent<HTMLDivElement>): void
}

/** The ledger. The first focus goes to the control with `data-autofocus`. */
export function TabbedBook({ label, layout, tabId, left, right, tabs, onKey }: TabbedBookProps) {
  const { sheetRef, trapTab } = useDialog(false)
  return (
    <div className="tw-scrim">
      <div
        ref={sheetRef}
        className="pnl-book"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(event) => {
          trapTab(event)
          onKey(event)
        }}
      >
        <div className="pnl-pages" style={pageStyle(layout, layout.book.width)} role="tabpanel" aria-labelledby={tabId}>
          <div className="pnl-page">{left}</div>
          <div className="pnl-page">{right}</div>
        </div>
        {tabs}
      </div>
    </div>
  )
}

/** The title line of a page, with a rule under it. */
export function PageHead({ title, id, children }: { title: string | null; id?: string; children?: ReactNode }) {
  return (
    <div className="pnl-page-head">
      {title === null ? null : (
        <h2 id={id} className="pnl-title">
          {title}
        </h2>
      )}
      {children}
    </div>
  )
}

/** A page body that may be taller than its page; it is a Tab stop only while it is, and says "More below" until its end is in view. */
function ScrollBody({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const sign = useRef<HTMLParagraphElement>(null)
  const [scrolls, setScrolls] = useState(false)
  const [more, setMore] = useState(false)
  const look = (el: HTMLElement): void => {
    // The sign stands after the last line, so the end is in view once only the sign is left.
    const left = el.scrollHeight - el.clientHeight - (sign.current?.offsetHeight ?? 0)
    setMore(left - el.scrollTop > 1)
    setScrolls(left > 0)
  }
  // After every draw: the content and the window size both change it.
  useLayoutEffect(() => {
    const el = ref.current
    if (el !== null) look(el)
  })
  return (
    <div ref={ref} className="pnl-page-scroll pnl-body" role="group" aria-label={label} tabIndex={scrolls ? 0 : undefined} onScroll={(event) => look(event.currentTarget)}>
      {children}
      {scrolls ? <p ref={sign} className={more ? 'pnl-more' : 'pnl-more pnl-more-end'} aria-hidden="true">More below</p> : null}
    </div>
  )
}

/** For a dialog that opens by itself in play: its button, and Enter or E on the dialog, count only after `SUMMARY_GUARD_MS` (ui.md rule 8.5). */
export function useStartGuard(onStart: () => void): { onSheetKey(event: KeyboardEvent<HTMLDivElement>): void; onClick(): void } {
  const [guard] = useState(() => createOpenGuard(performance.now()))
  return {
    onSheetKey: (event) => {
      if (!guard.keyActivates(event, performance.now())) return
      // The same key-down must not reach the game once the sheet closes (it would interact at the door).
      event.preventDefault()
      event.stopPropagation()
      onStart()
    },
    onClick: () => {
      if (guard.accepts(performance.now())) onStart()
    },
  }
}

export interface StartBookProps {
  leftTitle: string
  left: ReactNode
  rightTitle: string
  right: ReactNode
  /** Lines above the button; always in view. */ foot?: ReactNode
  button: string
  onStart(): void
}

/** The day summary and the year recap: no tabs, no Close button, and the only books whose pages may scroll. */
export function StartBook({ leftTitle, left, rightTitle, right, foot, button, onStart }: StartBookProps) {
  const id = useId()
  const { layout, windowWidth } = useBookLayout()
  const { onSheetKey, onClick } = useStartGuard(onStart)
  const { sheetRef, trapTab } = useDialog(true, onSheetKey)
  return (
    <div className="tw-scrim">
      <div ref={sheetRef} className="pnl-book" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} onKeyDown={trapTab}>
        <div className="pnl-pages" style={pageStyle(layout, summaryWidth(windowWidth))}>
          <div className="pnl-page">
            <PageHead title={leftTitle} id={id} />
            <ScrollBody label={leftTitle}>{left}</ScrollBody>
          </div>
          <div className="pnl-page">
            <PageHead title={rightTitle} />
            <ScrollBody label={rightTitle}>{right}</ScrollBody>
            <div className="pnl-page-foot">
              {foot}
              <button type="button" className="tw-btn tw-btn-primary" onClick={onClick}>
                {button}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** A list as one Tab stop: Up, Down, Home and End move and choose at once. */
export function useRowKeys(count: number, at: number, onPick: (index: number) => void): { rows: RefObject<(HTMLButtonElement | null)[]>; onKeyDown(event: KeyboardEvent): void } {
  const rows = useRef<(HTMLButtonElement | null)[]>([])
  return {
    rows,
    onKeyDown: (event) => {
      const to = stepRow(count, at, event.key)
      if (to === null) return
      event.preventDefault()
      onPick(to)
      rows.current[to]?.focus()
    },
  }
}
