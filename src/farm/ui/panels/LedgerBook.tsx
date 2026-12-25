// The farm ledger (specs/farm/ledger.md rule 8.1): one book of seven chapters with tabs on its edge. Escape and L are the play screen's.
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { SKILL_LINES } from '../../engine/index.ts'
import type { FarmState } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { bookPages, bookTabs, pageByKey, tabByKey } from './book.ts'
import type { LedgerPlace } from './book.ts'
import { PageHead, TabbedBook, useBookLayout } from './Book.tsx'
import { ItemIcon } from './ItemIcon.tsx'
import { LogLeft, LogRight } from './LogChapter.tsx'
import { logPage } from './log-model.ts'
import { SkillsLeft, SkillsRight } from './SkillsChapter.tsx'
import { stampCard, yearPage } from './year-model.ts'
import { YearLeft, YearRight } from './YearChapter.tsx'

export interface LedgerBookProps {
  state: FarmState
  /** The local player: "My coat" is theirs. */ me: string
  /** The page and the colour button used last; the caller keeps it for the session. */ place: LedgerPlace
  onPlace(next: LedgerPlace): void
  /** `paintHouse` or `wearCoat`. */ onSend(action: LocalAction): void
  onClose(): void
}

export function LedgerBook({ state, me, place, onPlace, onSend, onClose }: LedgerBookProps) {
  const { layout } = useBookLayout()
  const tabId = useId()
  const openTab = useRef<HTMLButtonElement>(null)
  const tabList = useRef<HTMLDivElement>(null)
  /** The chosen row of each page. */
  const [picks, setPicks] = useState<Readonly<Record<number, number>>>({})

  const { page } = place
  const open = bookPages()[page]
  const tabs = bookTabs(state, page)

  // A turned page leaves the focus alone, unless its control is gone or another tab is open now (rule 8.1g).
  useLayoutEffect(() => {
    const active = document.activeElement
    if (active === document.body || tabList.current?.contains(active) === true) openTab.current?.focus()
  }, [page])

  if (open === undefined) return null
  const at = picks[page] ?? 0
  const pick = (index: number): void => setPicks({ ...picks, [page]: index })
  const go = (to: number | null): void => {
    if (to !== null && to !== page) onPlace({ ...place, page: to })
  }
  const onKey = (event: KeyboardEvent): void => {
    const to = pageByKey(event.key, page)
    if (to === null) return
    event.preventDefault()
    go(to)
  }
  const onTabKey = (event: KeyboardEvent): void => {
    const to = tabByKey(tabs, event.key)
    if (to === null) return
    event.preventDefault()
    go(to)
  }

  const log = logPage(state, open)
  const line = SKILL_LINES[at]
  const item = open.log?.items[at]
  const isYear = open.chapter === 'year'

  return (
    <TabbedBook
      label="Farm ledger"
      layout={layout}
      tabId={tabId}
      onKey={onKey}
      left={
        log !== null ? (
          <LogLeft view={log} page={page} at={at} onPick={pick} onTurn={(key) => go(pageByKey(key, page))} />
        ) : isYear ? (
          <YearLeft state={state} />
        ) : (
          <SkillsLeft state={state} title={open.title} at={at} onPick={pick} />
        )
      }
      right={
        <>
          <PageHead title={isYear && yearPage(state).offRight === null ? stampCard(state).heading : null}>
            <button type="button" className="tw-btn pnl-close" onClick={onClose}>
              Close
            </button>
          </PageHead>
          {isYear ? (
            <YearRight state={state} me={me} layout={layout} kind={place.kind} onKind={(kind) => onPlace({ ...place, kind })} onSend={onSend} />
          ) : (
            // A screen reader hears the new right page whole, so another choice is another node.
            <div className="pnl-page-live" aria-live="polite">
              <div key={`${page}.${at}`} className="pnl-page-body">
                {item !== undefined ? <LogRight state={state} item={item} /> : line === undefined ? null : <SkillsRight state={state} line={line} />}
              </div>
            </div>
          )}
        </>
      }
      tabs={
        <div
          ref={tabList}
          className="pnl-edge"
          style={{ width: layout.tab.open, gap: layout.tab.gap }}
          role="tablist"
          aria-orientation="vertical"
          aria-label="Chapters"
          onKeyDown={onTabKey}
        >
          {tabs.map((tab) => (
            <button
              key={tab.chapter}
              ref={tab.selected ? openTab : undefined}
              id={tab.selected ? tabId : undefined}
              type="button"
              role="tab"
              className={tab.selected ? 'pnl-edge-tab pnl-edge-open' : 'pnl-edge-tab'}
              style={{ width: tab.selected ? layout.tab.open : layout.tab.width, height: layout.tab.height }}
              aria-selected={tab.selected}
              aria-label={tab.label}
              tabIndex={tab.selected ? 0 : -1}
              data-autofocus={tab.selected || undefined}
              onClick={() => go(tab.page)}
            >
              <ItemIcon frame={tab.icon} size={32} />
              <span>
                <span className="pnl-edge-name">{tab.name}</span> {tab.count === '' ? null : <span className="tw-num pnl-edge-count">{tab.count}</span>}
              </span>
            </button>
          ))}
        </div>
      }
    />
  )
}
