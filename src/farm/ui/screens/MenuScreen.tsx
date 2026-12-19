// The menu screen (specs/farm/ui.md rule 8, menu and confirmNew; rule 15.9 look): one seed packet on the field.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { AccountsState, WorldRow } from '../../account/types.ts'
import type { NavAction, NavState } from '../nav.ts'
import { ControlsPanel, GuidePanel, SettingsSheet, Sheet } from '../panels/index.ts'
import type { NewFarmChoice } from '../panels/index.ts'
import { loadTips, saveTips, type KeyValueStore, type LoadResult, type TipsMemory } from '../storage.ts'
import { useEscape, useFocusOnMount } from './dom.ts'
import { Packet } from './Packet.tsx'
import { WorldList } from './WorldList.tsx'
import { ACCOUNT_LOADING_TEXT, ACCOUNT_UNAVAILABLE_TEXT, worldMaking, worldsMenu } from './worlds-view.ts'

export const MENU_NOTICE: Readonly<Record<'corrupt' | 'newer' | 'unavailable', string>> = {
  corrupt: 'Your saved farm could not be read. It will be kept as a backup if you start a new farm.',
  newer: 'This farm was saved by a newer version of Tillwick. It will be kept as a backup if you start a new farm.',
  unavailable: 'This browser blocks saving. Progress ends when you close the page.',
}

const REPLACE_FAILED_TEXT = 'The current farm could not be backed up, so nothing was replaced.'

/** The account part of the menu (rule 16.1). */
export interface MenuAccount {
  state: AccountsState
  /** What the last account or world action came to, or null. */
  notice: { text: string; warn: boolean } | null
  openingId: string | null
  onPlay(row: WorldRow): void
  onOpen(row: WorldRow): void
  onShare(row: WorldRow): void
  onDelete(row: WorldRow): void
  onRefresh(): void
  /** The account could not be loaded: try again. */
  onStart(): void
}

export interface MenuScreenProps {
  load: LoadResult
  nav: NavState
  dispatch(action: NavAction): void
  /** New farm pressed: reads the store again; true when there is a farm to ask about first. */
  onRequestNew(): boolean
  /** Starts a new solo farm, after a backup of a save that exists. False when the backup failed. */
  onNewFarm(choice: NewFarmChoice): boolean
  onContinue(): void
  onCoop(): void
  account: MenuAccount
  /** The browser store, for the guide's tips switch (rule 2.8). */
  kv: KeyValueStore | null
  /** The account overlays, which App renders over the menu. */
  children?: ReactNode
}

export function MenuScreen({ load, nav, dispatch, onRequestNew, onNewFarm, onContinue, onCoop, account, kv, children }: MenuScreenProps) {
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  useFocusOnMount(headingRef)

  const back = useCallback(() => {
    dispatch({ type: 'back' })
  }, [dispatch])
  const [tips, setTips] = useState<TipsMemory>(() => loadTips(kv))
  // The account sheets handle Escape themselves: some must not close while they work.
  useEscape(nav.overlay === 'controls' || nav.overlay === 'guide' || nav.overlay === 'confirmNew', back)

  const notice = load.kind === 'corrupt' || load.kind === 'newer' || load.kind === 'unavailable' ? MENU_NOTICE[load.kind] : null
  const currentLabel = load.kind === 'ok' ? load.label : 'unreadable'

  const startNew = (): void => {
    dispatch({ type: 'open', overlay: onRequestNew() ? 'confirmNew' : 'newFarm' })
  }

  const { state } = account
  const signedIn = state.phase === 'signedIn'
  const withWorlds = worldsMenu(state)
  const overlayOpen = nav.overlay !== null
  /** The control of the menu that had focus last, which is the one that opened the sheet. */
  const opener = useRef<HTMLElement | null>(null)
  // A closing sheet drops focus on the body, which is right in play only (rule 8.5). Here it goes back to the opener,
  // or to the heading when that is gone, as it also is when the packet changes with the account.
  // Controls and "Start a new farm?" keep their first behaviour without an account: focus stays on the body.
  const lastOverlay = useRef(nav.overlay)
  useEffect(() => {
    if (nav.overlay !== null) lastOverlay.current = nav.overlay
    const guestSheet = !withWorlds && (lastOverlay.current === 'controls' || lastOverlay.current === 'guide' || lastOverlay.current === 'confirmNew')
    if (overlayOpen || guestSheet || document.activeElement !== document.body) return
    opener.current?.focus()
    if (document.activeElement === document.body) headingRef.current?.focus()
  }, [nav.overlay, overlayOpen, withWorlds, state.phase, state.worldsPhase])
  const hasSave = load.kind === 'ok'
  const making = worldMaking(state)
  const open = (overlay: 'controls' | 'guide' | 'signIn' | 'account' | 'newWorld' | 'upload'): void => dispatch({ type: 'open', overlay })

  const farmButtons = (
    <>
      {load.kind === 'ok' && (
        <button type="button" className={withWorlds ? 'tw-btn' : 'tw-btn tw-btn-primary'} onClick={onContinue}>
          <span>Continue</span>
          <span className="tw-btn-sub tw-num">{load.label}</span>
        </button>
      )}
      <button type="button" className={hasSave || withWorlds ? 'tw-btn' : 'tw-btn tw-btn-primary'} onClick={startNew}>
        New farm
      </button>
    </>
  )
  const otherButtons = (
    <>
      <button type="button" className="tw-btn" onClick={onCoop}>
        Co-op
      </button>
      <button type="button" className="tw-btn" onClick={() => open('guide')}>
        How to play
      </button>
      <button type="button" className="tw-btn" onClick={() => open('controls')}>
        Controls
      </button>
    </>
  )
  const noticeLines = (
    <>
      {notice !== null && (
        <p className="tw-notice tw-warn" role="status">
          {notice}
        </p>
      )}
      {account.notice !== null && (
        <p className={account.notice.warn ? 'tw-notice tw-wrap tw-warn' : 'tw-notice tw-wrap'} role="status">
          {account.notice.text}
        </p>
      )}
    </>
  )

  return (
    <main
      className={withWorlds ? 'tw-screen tw-screen-top' : 'tw-screen'}
      onFocus={(e) => {
        if (e.target.closest('[role="dialog"]') === null) opener.current = e.target
      }}
    >
      {withWorlds ? (
        <Packet wide>
          <div className="tw-menu-head">
            <h1 ref={headingRef} tabIndex={-1} className="tw-menu-title">
              Tillwick
            </h1>
            {signedIn && (
              <button
                type="button"
                className="tw-btn tw-account-btn"
                aria-label={`Account: ${state.user?.label ?? ''}`}
                title={state.user?.label}
                onClick={() => open('account')}
              >
                <span className="tw-ellipsis">{state.user?.label}</span>
              </button>
            )}
          </div>
          <hr className="tw-rule" />
          {noticeLines}
          <div className="tw-menu-cols">
            <WorldList
              state={state}
              openingId={account.openingId}
              onPlay={account.onPlay}
              onOpen={account.onOpen}
              onShare={account.onShare}
              onDelete={account.onDelete}
              onNew={() => open('newWorld')}
              onRefresh={signedIn ? account.onRefresh : account.onStart}
            />
            <div className="tw-stack">
              <h2 className="tw-group-title">In this browser</h2>
              {farmButtons}
              {hasSave && making.reason !== null && (
                <p id="tw-upload-rule" className="tw-help">
                  {making.reason}
                </p>
              )}
              {hasSave && (
                <button
                  type="button"
                  className="tw-btn"
                  disabled={!making.can}
                  aria-describedby={making.reason === null ? undefined : 'tw-upload-rule'}
                  onClick={() => open('upload')}
                >
                  Copy to my account
                </button>
              )}
              <hr className="tw-rule" />
              {otherButtons}
            </div>
          </div>
        </Packet>
      ) : (
        <Packet>
          <h1 ref={headingRef} tabIndex={-1} className="tw-menu-title">
            Tillwick
          </h1>
          <p>Grow a small farm, alone or with friends.</p>
          <hr className="tw-rule" />
          <div className="tw-stack">
            {farmButtons}
            {otherButtons}
            {state.phase === 'signedOut' && (
              <button type="button" className="tw-btn" onClick={() => open('signIn')}>
                Sign in
              </button>
            )}
            {state.phase === 'loading' && (
              <p className="tw-account-line tw-label" role="status">
                {ACCOUNT_LOADING_TEXT}
              </p>
            )}
            {state.phase === 'unavailable' && (
              <div className="tw-status-line" role="status">
                <p className="tw-notice tw-warn">{ACCOUNT_UNAVAILABLE_TEXT}</p>
                <button type="button" className="tw-btn" onClick={account.onStart}>
                  Try again
                </button>
              </div>
            )}
          </div>
          {noticeLines}
        </Packet>
      )}
      <a className="tw-screen-link" href="../">
        All games
      </a>

      {nav.overlay === 'controls' && <ControlsPanel onClose={back} />}
      {nav.overlay === 'guide' && (
        <GuidePanel
          tips={tips}
          onTips={(next) => {
            setTips(next)
            saveTips(kv, next)
          }}
          onClose={back}
        />
      )}
      {nav.overlay === 'confirmNew' && (
        <Sheet title="Start a new farm?" onClose={back}>
          <div className="tw-stack">
            <p>The current farm ({currentLabel}) is replaced and kept as a backup.</p>
            <div className="tw-sheet-actions">
              <button type="button" className="tw-btn" onClick={() => dispatch({ type: 'open', overlay: 'newFarm' })}>
                Replace farm
              </button>
              <button type="button" className="tw-btn" data-autofocus onClick={back}>
                Cancel
              </button>
            </div>
          </div>
        </Sheet>
      )}
      {nav.overlay === 'newFarm' && (
        <SettingsSheet
          createLabel="Create farm"
          busyLabel="Creating farm"
          withRecap={false}
          onCreate={(choice) => Promise.resolve(onNewFarm(choice) ? null : REPLACE_FAILED_TEXT)}
          onClose={back}
        />
      )}
      {children}
    </main>
  )
}
