// The play screen (specs/farm/ui.md rules 7, 8, 11): canvas, HUD, co-op extras and overlays, wired to one
// FarmSession. Solo-only extras (pause reasons, save and quit) stay in App.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { clockOf, currentBoard, currentGoals, MAX_PLAYERS, selectedItem, yearGoalsOf } from '../../engine/index.ts'
import type { FarmState, GameEvent, RejectReason, ShopItemId, TileXY, YearEnd } from '../../engine/index.ts'
import type { CloudStatus, FarmSession, LocalAction, SessionStatus } from '../../protocol/session.ts'
import type { FarmRenderer } from '../../render/index.ts'
import { farmAudio, rainFalls, soundsFor } from '../audio/index.ts'
import type { CameraView } from '../camera.ts'
import { FarmView, type FarmPointerEvent } from '../FarmView.tsx'
import { Banner, createClockWriter, currentTip, Hud, TIP_STEPS, tipsAfter, TipsCard, tipText, toggleTips, wetToday } from '../hud/index.ts'
import { createRingWriter, fishingTicket, ringRadii, sameTicket, type Ticket } from '../hud/fishing-ticket.ts'
import { machineQuestion } from '../hud/machine-card.ts'
import { createSnapshotGate, HUD_SNAPSHOT_MS, TOAST_MS, type HudSnapshot } from '../hud/snapshot.ts'
import { resolveCommand } from '../input/dispatch.ts'
import { bindKeys } from '../input/keys-dom.ts'
import { createHoverTracker, createWheelGate, LEFT_BUTTON, mouseClick } from '../input/mouse.ts'
import { createPingGate } from '../input/ping-gate.ts'
import { createInputRouter, type InputCommand } from '../input/router.ts'
import { createRepeater } from '../input/repeater.ts'
import { createWalker } from '../input/walker.ts'
import { DEFAULT_BINDINGS, keyLabel } from '../input/bindings.ts'
import { clearingNotice, counterText, goalDoneText, paintedText, refusalText, REJECT_MESSAGES, TOOLS_WAITING_TEXT, toolsWaiting } from '../messages.ts'
import { OWN_KEY, type NavAction, type NavState } from '../nav.ts'
import { LEDGER_START, type LedgerPlace } from '../panels/book.ts'
import { orderDoneText } from '../panels/orders.ts'
import { packOpenedText, packOpenedToast } from '../panels/packs.ts'
import { boughtText, boughtToast } from '../panels/rows.ts'
import { upgradedText, upgradedToast } from '../panels/upgrades.ts'
import { catchToast, collectToast, harvestToast } from '../panels/rarity-text.ts'
import { summarize, type DaySummary } from '../panels/summarize.ts'
import { createFishing } from '../session/fishing.ts'
import { probe, isSoloSession } from '../session/probe.ts'
import { screenToTile } from '../camera.ts'
import { dateLabel, loadTips, saveTips, type KeyValueStore, type TipsMemory } from '../storage.ts'
import { chooseTarget, type InteractResult } from '../target.ts'
import { PlayOverlays, type OpenedPack } from './PlayOverlays.tsx'
import { crossedMidnight, MIDNIGHT_TEXT, startPlayLoop, type LoopFrameInfo } from './play-loop.ts'
import { isTypingTarget, useReducedMotion } from './dom.ts'

/** How often the co-op room strip, the banners and the cloud chip re-read the session status, real ms. */
const STATUS_MS = 250

interface Notice {
  text: string
  good: boolean
  /** Atlas frame before the text, or null. */ icon: string | null
}
const STAMP_ICON = 'icon.stamp'

export interface PlayScreenProps {
  session: FarmSession
  /** The browser store, for the first-steps memory (rule 2.8). */
  kv: KeyValueStore | null
  nav: NavState
  dispatch(action: NavAction): void
  /** True when the last save write failed (solo `saveFailed()`, co-op host's own write). */
  saveFailed(): boolean
  /** Solo "Save and quit", co-op "Leave farm", and the ended notice's "Back to menu". */
  onQuit(): void
  /** The summary's "Start day N" was pressed (App resumes a solo session). */
  onSummaryClosed(): void
  /** The sheet of overlay `conflict` (rule 16.5). */
  conflictSheet: ReactNode
}

interface CoopView {
  status: SessionStatus
  /** Local player asleep: players asleep and present, for the waiting banner. */
  waiting: { asleep: number; total: number } | null
}

function coopView(session: FarmSession): CoopView {
  const status = session.status()
  const state = session.state()
  const me = state.players[session.playerId]
  let waiting: CoopView['waiting'] = null
  if (me?.asleep === true) {
    const players = Object.values(state.players)
    waiting = { asleep: players.filter((p) => p.asleep).length, total: players.length }
  }
  return { status, waiting }
}

function sameCoopView(a: CoopView | null, b: CoopView): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b)
}

export function PlayScreen({ session, kv, nav, dispatch, saveFailed, onQuit, onSummaryClosed, conflictSheet }: PlayScreenProps) {
  const reducedMotion = useReducedMotion()
  const [renderer, setRenderer] = useState<FarmRenderer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null)
  const [toast, setToast] = useState<Notice | null>(null)
  const [summary, setSummary] = useState<DaySummary | null>(null)
  const [ledger, setLedger] = useState<LedgerPlace>(LEDGER_START)
  const [yearEnd, setYearEnd] = useState<YearEnd | null>(null)
  const [shopResult, setShopResult] = useState<string | null>(null)
  const [pack, setPack] = useState<OpenedPack | null>(null)
  const [shipResult, setShipResult] = useState<string | null>(null)
  const [boardResult, setBoardResult] = useState<string | null>(null)
  const [chestTile, setChestTile] = useState<TileXY | null>(null)
  const [liftTile, setLiftTile] = useState<TileXY | null>(null)
  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [chestAnswer, setChestAnswer] = useState<{ refused: RejectReason | null } | null>(null)
  const [quantities, setQuantities] = useState<Partial<Record<ShopItemId, number>>>({})
  const [coop, setCoop] = useState<CoopView | null>(() => (session.mode === 'coop' ? coopView(session) : null))
  const [soloCloud, setSoloCloud] = useState<CloudStatus | null>(() => (session.mode === 'solo' ? (session.status().cloud ?? null) : null))

  const [clock] = useState(createClockWriter)
  const [router] = useState(() => createInputRouter())
  const walker = useMemo(() => createWalker((action) => session.send(action)), [session])
  const repeater = useMemo(() => createRepeater((action) => session.send(action)), [session])
  const fishing = useMemo(() => createFishing((action) => session.send(action)), [session])
  const [rings] = useState(createRingWriter)
  const pingGate = useMemo(() => createPingGate(session.mode === 'coop'), [session])
  const [hover] = useState(createHoverTracker)
  const [wheel] = useState(() => createWheelGate())
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const cameraRef = useRef<CameraView | null>(null)
  const navRef = useRef(nav)
  const toastTimer = useRef<number | null>(null)
  /** Notices from the batch that ended the day: the summary hides toasts, so they show after it, one by one. */
  const afterSummary = useRef<Notice[]>([])
  const nextNotices = useRef<Notice[]>([])
  const saveFailedRef = useRef(saveFailed)
  const liftTileRef = useRef(liftTile)
  const calmRef = useRef(reducedMotion)
  const me = session.playerId
  const [tips, setTips] = useState<TipsMemory>(() => loadTips(kv))
  const tipsRef = useRef(tips)
  const lastDayMinute = useRef<number | null>(null)
  /** The notice about missing clearing tools shows once a session (clearing.md rule 4.3b). */
  const toolsNoticed = useRef(false)
  const updateTips = useCallback(
    (next: TipsMemory) => {
      tipsRef.current = next
      setTips(next)
      saveTips(kv, next)
    },
    [kv],
  )

  useEffect(() => {
    navRef.current = nav
    saveFailedRef.current = saveFailed
    liftTileRef.current = liftTile
    calmRef.current = reducedMotion
  })

  const showToast = useCallback((text: string, good = false, icon: string | null = null) => {
    const show = (notice: Notice | null): void => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
      setToast(notice)
      toastTimer.current = notice === null ? null : window.setTimeout(() => show(nextNotices.current.shift() ?? null), TOAST_MS)
    }
    show({ text, good, icon })
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const send = useCallback((action: LocalAction) => session.send(action), [session])

  const applyOutcome = useCallback(
    (outcome: InteractResult | { kind: 'ui'; command: 'inventory' | 'map' | 'ledger' | 'pause' } | { kind: 'outOfReach' }) => {
      switch (outcome.kind) {
        case 'send':
          session.send(outcome.action)
          break
        case 'open':
          if (outcome.overlay === 'shop') {
            setShopResult(null)
            setPack(null)
          }
          if (outcome.overlay === 'shipping') setShipResult(null)
          if (outcome.overlay === 'board') setBoardResult(null)
          if (outcome.overlay === 'chest') setChestTile(outcome.tile)
          if (outcome.overlay === 'lift' || outcome.overlay === 'liftMachine') setLiftTile(outcome.tile)
          dispatch({ type: 'open', overlay: outcome.overlay })
          break
        case 'ui':
          dispatch(outcome.command === 'pause' ? { type: 'back' } : { type: 'open', overlay: outcome.command })
          break
        case 'outOfReach':
          showToast(REJECT_MESSAGES.outOfReach)
          break
        default:
          break
      }
    },
    [session, dispatch, showToast],
  )

  /** Pantry.md rule 3.5: with the rod in hand a press can belong to the fishing game. */
  const fishingPress = useCallback(
    () => selectedItem(session.state(), me)?.item === 'withyRod' && fishing.press(performance.now()),
    [session, me, fishing],
  )

  const handleCommands = useCallback(
    (commands: readonly InputCommand[]) => {
      for (const command of commands) {
        if (command.kind === 'move') walker.command(command.dx, command.dy, command.run, performance.now())
        else if (command.kind === 'actionUp') repeater.end()
        else if (command.kind === 'ping') {
          const outcome = resolveCommand(session.state(), me, command, hover.get())
          if (outcome.kind === 'send' && pingGate.allow(performance.now())) applyOutcome(outcome)
        } else if (command.kind === 'use' && fishingPress()) continue
        else {
          const before = session.state()
          applyOutcome(resolveCommand(before, me, command, hover.get()))
          if ((command.kind === 'use' || command.kind === 'interact') && before.players[me]?.asleep === false) {
            repeater.start(command.kind, performance.now(), before, me, hover.get())
          }
        }
      }
    },
    [session, me, hover, walker, repeater, pingGate, applyOutcome, fishingPress],
  )
  const commandsRef = useRef(handleCommands)
  useEffect(() => {
    commandsRef.current = handleCommands
  })

  // Focus the screen heading on entry (rule 8.5).
  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  // Keys go through the pure router; the binder releases held keys on blur and when the tab is hidden.
  useEffect(() => {
    const binder = bindKeys({
      target: window,
      visibility: document,
      router,
      onCommands: (commands) => commandsRef.current(commands),
      onMovementKey: () => hover.clear(),
    })
    return () => {
      binder.dispose()
      router.setEnabled(false)
    }
  }, [router, hover])

  // The router is enabled only on the play screen with no overlay open (rule 7.4).
  const ready = renderer !== null
  useEffect(() => {
    handleCommands(router.setEnabled(ready && nav.overlay === null))
  }, [ready, nav.overlay, router, handleCommands])

  // If graphics never started, the router stays off, but Escape must still open pause so Save and quit or Leave
  // farm stay reachable (rule 8, play row).
  const failed = error !== null && renderer === null
  useEffect(() => {
    if (!failed || nav.overlay !== null) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      dispatch({ type: 'back' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [failed, nav.overlay, dispatch])

  // When an overlay closes, focus goes to the body so Space and Enter never press a button (rule 8.5).
  const hadOverlay = useRef(false)
  useEffect(() => {
    if (nav.overlay === null && hadOverlay.current) {
      const active = document.activeElement
      if (active instanceof HTMLElement) active.blur()
    }
    hadOverlay.current = nav.overlay !== null
  }, [nav.overlay])

  // Escape is "back" on every overlay; an overlay's own key also closes it (rule 8.3).
  useEffect(() => {
    const overlay = nav.overlay
    if (overlay === null) return
    const onKey = (e: KeyboardEvent): void => {
      // Space opened this question: while it is still held it must not press the focused button.
      if ((overlay === 'lift' || overlay === 'liftMachine') && e.repeat && (e.code === 'Space' || e.code === 'Enter')) e.preventDefault()
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Escape') {
        e.preventDefault()
        dispatch({ type: 'back' })
        return
      }
      if (isTypingTarget(e.target)) return
      if (e.code === OWN_KEY[overlay]) {
        e.preventDefault()
        // Back, because the book opened from the pause sheet returns there (ledger.md rule 8.1a).
        dispatch({ type: 'back' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nav.overlay, dispatch])

  // Events of each frame: toasts for the local player's refusals and other players' purchases, panel result lines, the day summary.
  const onEvents = useCallback(
    (events: readonly GameEvent[], state: FarmState) => {
      farmAudio.play(soundsFor(events, me))
      const overlay = navRef.current.overlay
      const dayEnded = events.find((e) => e.type === 'dayEnded')
      for (const event of events) {
        if (event.type === 'bought') {
          if (event.playerId === me) setShopResult(boughtText(event))
          else showToast(boughtToast(event, state.players[event.playerId]?.name ?? 'Another farmer'), true)
        } else if (event.type === 'upgraded') {
          if (event.playerId === me) setShopResult(upgradedText(event))
          else showToast(upgradedToast(event, state.players[event.playerId]?.name ?? 'Another farmer'), true)
        } else if (event.type === 'packOpened') {
          if (event.playerId !== me) showToast(packOpenedToast(event, state.players[event.playerId]?.name ?? 'Another farmer'), true)
          else if (overlay === 'shop') setPack({ event, done: false })
          // The answer of a co-op server can come after the sheet closed.
          else showToast(packOpenedText(event), true)
        } else if (event.type === 'rejected' && event.playerId === me) {
          const text = refusalText(event, state, me, chooseTarget(state, me, hover.get()))
          if (event.intent === 'buy' || event.intent === 'buyPack' || event.intent === 'upgrade') {
            if (overlay === 'shop') setShopResult(counterText(event.reason))
            else showToast(counterText(event.reason))
          } else if (event.intent === 'store' && overlay === 'chest') setChestAnswer({ refused: event.reason })
          else if (event.intent === 'ship' && overlay === 'shipping') setShipResult(text)
          else if (event.intent === 'deliver' && overlay === 'board') setBoardResult(text)
          else showToast(text)
        } else if (event.type === 'stored') {
          if (event.playerId === me) setChestAnswer({ refused: null })
        } else if (event.type === 'objectHit') {
          const text = clearingNotice(event, state, me)
          if (text !== null) showToast(text, true)
        } else if (event.type === 'harvested') {
          // Rule 15.12: epic or better is news for everyone on the farm.
          const text = harvestToast(event, state.players[event.playerId]?.name ?? 'Another farmer')
          if (text !== null) showToast(text, true)
        } else if (event.type === 'collected') {
          const text = collectToast(event, state.players[event.playerId]?.name ?? 'Another farmer')
          if (text !== null) showToast(text, true)
        } else if (event.type === 'reeled' && event.playerId !== me) {
          const text = catchToast(event, state.players[event.playerId]?.name ?? 'Another farmer')
          if (text !== null) showToast(text, true)
        } else if (event.type === 'shipped' && event.playerId === me && overlay === 'shipping') {
          setShipResult(null)
        } else if (event.type === 'delivered' && event.playerId === me) {
          setBoardResult('Delivered.')
        } else if (event.type === 'orderDone' && event.t !== dayEnded?.t) {
          // For everyone on the farm; at night the summary says it instead.
          const text = orderDoneText(events.some((e) => e.type === 'seasonChanged') ? [] : currentBoard(state), event)
          if (dayEnded !== undefined) afterSummary.current.push({ text, good: true, icon: null })
          else if (overlay === 'board') setBoardResult(text)
          else showToast(text, true)
        } else if (event.type === 'goalDone') {
          // The last night of winter counts for the year that ended, and the state is in the next one by now.
          const ended = dayEnded?.yearEnd ?? null
          const goals = ended === null ? currentGoals(state) : yearGoalsOf(state.seed, ended.year, ended.size, state.settings)
          const text = goalDoneText(goals, event, state.settings)
          if (dayEnded !== undefined) afterSummary.current.push({ text, good: true, icon: STAMP_ICON })
          else if (overlay === 'board') setBoardResult((result) => (result === null ? text : `${result} ${text}`))
          else showToast(text, true, STAMP_ICON)
        } else if (event.type === 'housePainted') {
          const text = paintedText(event, state, me)
          if (text !== null) showToast(text, true)
        }
      }
      const nextTips = tipsAfter(tipsRef.current, events, me)
      if (nextTips !== tipsRef.current) updateTips(nextTips)
      if (dayEnded !== undefined) {
        const built = summarize(events, state, me, dateLabel, session.mode === 'coop')
        if (built !== null) {
          setSummary(built)
          setYearEnd(built.yearEnd)
          dispatch({ type: 'open', overlay: 'summary' })
        }
      }
    },
    [session, me, hover, dispatch, showToast, updateTips],
  )
  const eventsRef = useRef(onEvents)
  useEffect(() => {
    eventsRef.current = onEvents
  })

  // The one animation-frame loop (rule 11.2).
  useEffect(() => {
    if (renderer === null) return
    const gate = createSnapshotGate(HUD_SNAPSHOT_MS)
    const loop = startPlayLoop({
      session,
      renderer,
      hovered: () => hover.get(),
      clock,
      gate,
      messages: REJECT_MESSAGES,
      saveFailed: () => saveFailedRef.current(),
      overlayOpen: () => navRef.current.overlay !== null,
      askedMachine: () => (navRef.current.overlay === 'liftMachine' ? liftTileRef.current : null),
      onSnapshot: setSnapshot,
      onFrame: (info: LoopFrameInfo) => {
        cameraRef.current = info.camera
        const player = info.state.players[me]
        commandsRef.current(router.setAsleep(player?.asleep === true))
        const dayMinute = clockOf(info.state).dayMinute
        if (player?.asleep !== true && crossedMidnight(lastDayMinute.current, dayMinute)) showToast(MIDNIGHT_TEXT)
        lastDayMinute.current = dayMinute
        if (!toolsNoticed.current && navRef.current.overlay === null && toolsWaiting(info.state, me)) {
          toolsNoticed.current = true
          showToast(TOOLS_WAITING_TEXT)
        }
        const now = performance.now()
        const bites = fishing.frame({ nowMs: now, state: info.state, me, events: info.events, calm: calmRef.current, stopped: isSoloSession(session) && session.isPaused() })
        if (bites) farmAudio.play(['tug'])
        const game = fishing.game()
        probe.fishing = game
        const nextTicket = fishingTicket(game)
        setTicket((prev) => (sameTicket(prev, nextTicket) ? prev : nextTicket))
        rings.write(ringRadii(game))
        // The question about a busy machine closes by itself (pantry.md rule 7.2e).
        if (navRef.current.overlay === 'liftMachine' && machineQuestion(info.state, me, liftTileRef.current) === null) dispatch({ type: 'close' })
        if (player?.asleep === true) walker.reset()
        else {
          walker.frame(now, player)
          repeater.frame(now, info.state, me, hover.get())
        }
        farmAudio.setRain(rainFalls(info.state, navRef.current))
        if (info.events.length > 0) eventsRef.current(info.events, info.state)
      },
    })
    return () => {
      loop.stop()
      farmAudio.setRain(false)
    }
  }, [renderer, session, hover, clock, router, walker, repeater, fishing, rings, me, dispatch, showToast])

  // Co-op: the room strip, banners and the ended notice follow the session status.
  useEffect(() => {
    if (session.mode !== 'coop') return
    let opened = false
    const read = (): void => {
      const next = coopView(session)
      setCoop((prev) => (sameCoopView(prev, next) ? prev : next))
      const phase = next.status.phase
      if (!opened && (phase === 'ended' || phase === 'error')) {
        opened = true
        dispatch({ type: 'open', overlay: 'ended' })
      }
    }
    read()
    const id = window.setInterval(read, STATUS_MS)
    return () => window.clearInterval(id)
  }, [session, dispatch])

  // A saved solo world: the HUD chip follows the cloud copy. The browser farm has no cloud status and needs no timer.
  const followsCloud = soloCloud !== null
  useEffect(() => {
    if (!followsCloud) return
    const id = window.setInterval(() => {
      const next = session.status().cloud ?? null
      setSoloCloud((prev) => (prev !== null && next !== null && prev.state === next.state && prev.at === next.at ? prev : next))
    }, STATUS_MS)
    return () => window.clearInterval(id)
  }, [session, followsCloud])

  const onPointer = useCallback(
    (event: FarmPointerEvent) => {
      const camera = cameraRef.current
      if (camera === null) return
      switch (event.kind) {
        case 'move':
          hover.move(camera, event.xPx, event.yPx)
          break
        case 'leave':
          hover.clear()
          break
        case 'down': {
          if (!router.enabled || (event.button === LEFT_BUTTON && fishingPress())) return
          const tile = screenToTile(camera, event.xPx, event.yPx)
          applyOutcome(mouseClick(session.state(), me, tile, event.button))
          break
        }
        case 'wheel': {
          if (!router.enabled) return
          const dir = wheel.wheel(event.deltaY, performance.now())
          if (dir !== null) handleCommands([{ kind: 'cycle', dir }])
          break
        }
      }
    },
    [hover, router, wheel, session, me, applyOutcome, handleCommands, fishingPress],
  )

  const onSelectSlot = useCallback((slot: number) => send({ type: 'selectSlot', slot }), [send])

  const status = coop?.status ?? null
  const roomCode = status?.roomCode ?? null
  const tip = currentTip(tips)
  const tipStep = tip === null ? null : TIP_STEPS.indexOf(tip) + 1
  const room = roomCode === null || status === null ? null : { code: roomCode, count: status.players.length, max: MAX_PLAYERS }

  return (
    <main className="tw-play" aria-label="Tillwick farm">
      <h1 ref={headingRef} tabIndex={-1} className="tw-visually-hidden">
        Tillwick farm
      </h1>
      <FarmView reducedMotion={reducedMotion} onReady={setRenderer} onError={setError} onPointer={onPointer}>
        {failed ? null : (
          <Hud
            snapshot={snapshot}
            clock={clock}
            toast={toast?.text ?? null}
            toastGood={toast?.good}
            toastIcon={toast?.icon}
            onSelectSlot={onSelectSlot}
            room={room}
            cloud={status === null ? soloCloud : (status.cloud ?? null)}
            mode={session.mode}
            overlayOpen={nav.overlay !== null}
            ticket={ticket}
            rings={rings}
            onMachineAnswer={(lift) => {
              if (lift && liftTile !== null) send({ type: 'useItem', tx: liftTile.x, ty: liftTile.y })
              dispatch({ type: 'close' })
            }}
            tips={
              tip === null || tipStep === null ? null : (
                <TipsCard
                  step={tipStep}
                  total={TIP_STEPS.length}
                  text={tipText(tip, { use: keyLabel(DEFAULT_BINDINGS.use[0]), interact: keyLabel(DEFAULT_BINDINGS.interact[0]) }, wetToday(session.state()))}
                  onHide={() => updateTips(toggleTips(tipsRef.current))}
                />
              )
            }
            banner={
              status?.phase === 'reconnecting' ? (
                <Banner kind="reconnecting" text={status.reason ?? undefined} />
              ) : coop?.waiting != null ? (
                <Banner kind="waiting" asleep={coop.waiting.asleep} total={coop.waiting.total} onWake={() => send({ type: 'wake' })} />
              ) : null
            }
          />
        )}
        {error !== null && (
          <div className="tw-play-message">
            <div className="tw-card tw-play-error" role="alert">
              <p className="tw-warn">{error}</p>
              {failed ? (
                <p className="tw-label">
                  <kbd className="tw-kbd">Esc</kbd> Menu
                </p>
              ) : null}
            </div>
          </div>
        )}
        <PlayOverlays
          session={session}
          nav={nav}
          dispatch={dispatch}
          saveFailed={saveFailed}
          summary={summary}
          ledger={ledger}
          onLedger={setLedger}
          yearEnd={yearEnd}
          shopResult={shopResult}
          pack={pack}
          reducedMotion={reducedMotion}
          onPackOpened={() => {
            // Only now, or the result line would tell what the closed packets hold.
            if (pack === null) return
            setPack({ ...pack, done: true })
            setShopResult(packOpenedText(pack.event))
          }}
          shipResult={shipResult}
          boardResult={boardResult}
          chestTile={chestTile}
          liftTile={liftTile}
          chestAnswer={chestAnswer}
          quantities={quantities}
          tips={tips}
          onTips={updateTips}
          players={status?.players ?? null}
          endedReason={status?.reason ?? null}
          conflictSheet={conflictSheet}
          onQuantity={(item, quantity) => setQuantities((q) => ({ ...q, [item]: quantity }))}
          onShopAction={() => setShopResult(null)}
          onQuit={onQuit}
          onSummaryClosed={() => {
            dispatch({ type: 'close' })
            onSummaryClosed()
            const [first, ...rest] = afterSummary.current
            afterSummary.current = []
            nextNotices.current = rest
            if (first !== undefined) showToast(first.text, first.good, first.icon)
          }}
        />
      </FarmView>
    </main>
  )
}
