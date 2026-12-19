// The menu screen (specs/farm/ui.md rule 8, menu and confirmNew; rule 15.9 look): one seed packet on the field.
import { useCallback, useRef, useState } from 'react'
import type { NavAction, NavState } from '../nav.ts'
import { ControlsPanel, Sheet } from '../panels/index.ts'
import type { LoadResult } from '../storage.ts'
import { useEscape, useFocusOnMount } from './dom.ts'
import { Packet } from './Packet.tsx'

export const MENU_NOTICE: Readonly<Record<'corrupt' | 'newer' | 'unavailable', string>> = {
  corrupt: 'Your saved farm could not be read. It will be kept as a backup if you start a new farm.',
  newer: 'This farm was saved by a newer version of Tillwick. It will be kept as a backup if you start a new farm.',
  unavailable: 'This browser blocks saving. Progress ends when you close the page.',
}

const REPLACE_FAILED_TEXT = 'The current farm could not be backed up, so nothing was replaced.'

export interface MenuScreenProps {
  load: LoadResult
  nav: NavState
  dispatch(action: NavAction): void
  /** New farm pressed: reads the store again; starts at once and returns false, or returns true to confirm first. */
  onRequestNew(): boolean
  /** Starts a new solo farm; `replace` backs up the current save first. False when the backup failed. */
  onNewFarm(replace: boolean): boolean
  onContinue(): void
}

export function MenuScreen({ load, nav, dispatch, onRequestNew, onNewFarm, onContinue }: MenuScreenProps) {
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const [replaceFailed, setReplaceFailed] = useState(false)
  useFocusOnMount(headingRef)

  const back = useCallback(() => {
    setReplaceFailed(false)
    dispatch({ type: 'back' })
  }, [dispatch])
  useEscape(nav.overlay !== null, back)

  const notice = load.kind === 'corrupt' || load.kind === 'newer' || load.kind === 'unavailable' ? MENU_NOTICE[load.kind] : null
  const currentLabel = load.kind === 'ok' ? load.label : 'unreadable'

  const startNew = (): void => {
    if (!onRequestNew()) return
    setReplaceFailed(false)
    dispatch({ type: 'open', overlay: 'confirmNew' })
  }

  return (
    <main className="tw-screen">
      <Packet>
        <h1 ref={headingRef} tabIndex={-1} className="tw-menu-title">
          Tillwick
        </h1>
        <p>Grow a small farm, alone or with friends.</p>
        <hr className="tw-rule" />
        <div className="tw-stack">
          {load.kind === 'ok' && (
            <button type="button" className="tw-btn tw-btn-primary" onClick={onContinue}>
              <span>Continue</span>
              <span className="tw-btn-sub tw-num">{load.label}</span>
            </button>
          )}
          <button type="button" className={load.kind === 'ok' ? 'tw-btn' : 'tw-btn tw-btn-primary'} onClick={startNew}>
            New farm
          </button>
          <button type="button" className="tw-btn" onClick={() => dispatch({ type: 'openCoop' })}>
            Co-op
          </button>
          <button type="button" className="tw-btn" onClick={() => dispatch({ type: 'open', overlay: 'controls' })}>
            Controls
          </button>
        </div>
        {notice !== null && (
          <p className="tw-notice tw-warn" role="status">
            {notice}
          </p>
        )}
      </Packet>
      <a className="tw-screen-link" href="../">
        All games
      </a>

      {nav.overlay === 'controls' && <ControlsPanel onClose={back} />}
      {nav.overlay === 'confirmNew' && (
        <Sheet title="Start a new farm?" onClose={back}>
          <div className="tw-stack">
            <p>The current farm ({currentLabel}) is replaced and kept as a backup.</p>
            {replaceFailed && <p className="tw-warn">{REPLACE_FAILED_TEXT}</p>}
            <div className="tw-sheet-actions">
              <button type="button" className="tw-btn" onClick={() => setReplaceFailed(!onNewFarm(true))}>
                Replace farm
              </button>
              <button type="button" className="tw-btn" data-autofocus onClick={back}>
                Cancel
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </main>
  )
}
