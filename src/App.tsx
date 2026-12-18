// Root component: navigation, settings persistence, and the screens (ui.md rule 1).
// The sessions (src/ui/session/) hold the game logic; this file only adapts them to the screens' props.
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { loadBest } from './ui/best.ts'
import { formatTime } from './ui/format.ts'
import { INITIAL_NAV, navReduce } from './ui/nav.ts'
import { Menu } from './ui/screens/Menu.tsx'
import { ErrorPanel } from './ui/screens/ErrorPanel.tsx'
import { Settings } from './ui/screens/Settings.tsx'
import { SprintScreen } from './ui/screens/Sprint.tsx'
import { VersusEntry } from './ui/screens/VersusEntry.tsx'
import { VersusPlay } from './ui/screens/VersusPlay.tsx'
import { VersusRoom } from './ui/screens/VersusRoom.tsx'
import { probe } from './ui/session/probe.ts'
import { useSprint } from './ui/session/use-sprint.ts'
import { useVersus } from './ui/session/use-versus.ts'
import { canReady, seatsOf } from './ui/session/versus-state.ts'
import { keyLabel, loadSettings, saveSettings } from './ui/settings.ts'
import type { Settings as SettingsModel } from './ui/settings.ts'
import { browserStore } from './ui/storage.ts'
import type { KeyValueStore } from './ui/storage.ts'

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function copyToClipboard(text: string): void {
  void navigator.clipboard?.writeText(text).catch(() => {})
}

interface SprintRouteProps {
  settings: SettingsModel
  store: KeyValueStore
  onMenu: () => void
}

/** Mounted only while the Sprint screen is shown: leaving it disposes the session (ui.md rule 1.3). */
function SprintRoute({ settings, store, onMenu }: SprintRouteProps) {
  const sprint = useSprint(settings, store)
  const [error, setError] = useState<string | null>(null)
  const { snapshot } = sprint
  return (
    <SprintScreen
      phase={snapshot.phase === 'idle' ? 'countdown' : snapshot.phase}
      hud={snapshot.hud}
      countdownLabel={snapshot.countdownLabel}
      timerRef={sprint.timerRef}
      finish={snapshot.finish}
      toppedOut={snapshot.toppedOut}
      restartLabel={keyLabel(settings.keys.restart)}
      reducedMotion={settings.reduceMotion}
      error={error}
      onReady={sprint.onReady}
      onError={setError}
      onRetry={sprint.retry}
      onMenu={onMenu}
    />
  )
}

// The result panel is drawn over the frozen play screen (versus.md 7.2), so the boards stay visible.
const RESULT_OVERLAY_STYLE = {
  position: 'fixed',
  inset: 0,
  zIndex: 20,
  overflow: 'auto',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'rgba(13, 16, 23, 0.78)',
} as const

export function App() {
  const store = useMemo(() => browserStore(), [])
  const [nav, dispatch] = useReducer(navReduce, INITIAL_NAV)
  const [settings, setSettings] = useState<SettingsModel>(() => loadSettings(store, prefersReducedMotion()))
  const [saved, setSaved] = useState(true)
  const [joinValue, setJoinValue] = useState('')
  const [graphicsError, setGraphicsError] = useState<string | null>(null)

  const inVersus = nav.screen === 'versus-entry' || nav.screen === 'versus-room' || nav.screen === 'versus-play'
  const versusActive = inVersus || (nav.screen === 'settings' && nav.returnTo === 'versus-room')
  const versus = useVersus(versusActive, settings)
  const { session, snapshot } = versus
  const vs = snapshot.state

  useEffect(() => {
    probe.screen = nav.screen
  }, [nav.screen])

  // Keep the screen in step with the session phase (versus.md rule 1, ui.md rule 1).
  useEffect(() => {
    if (nav.screen === 'versus-entry' && (vs.phase === 'waiting' || vs.phase === 'lobby')) dispatch({ type: 'enterRoom' })
    else if (nav.screen === 'versus-room' && (vs.phase === 'countdown' || vs.phase === 'playing')) dispatch({ type: 'startMatch' })
    else if (nav.screen === 'versus-play' && vs.showResult) dispatch({ type: 'matchEnded' })
  }, [nav.screen, vs.phase, vs.showResult])

  const onSettingsChange = useCallback(
    (next: SettingsModel) => {
      setSettings(next)
      setSaved(saveSettings(store, next))
    },
    [store],
  )

  const toMenu = useCallback(() => dispatch({ type: 'toMenu' }), [])
  const leaveVersus = useCallback(() => {
    session?.requestLeave()
    dispatch({ type: 'toMenu' })
  }, [session])
  const onVersusPlayError = useCallback((message: string) => setGraphicsError(message), [])

  const seats = seatsOf(vs)
  const versusError = vs.error

  switch (nav.screen) {
    case 'menu': {
      const best = loadBest(store)
      return (
        <Menu
          bestText={best === null ? null : formatTime(best.timeMs)}
          onSprint={() => dispatch({ type: 'startSprint' })}
          onVersus={() => {
            setJoinValue('')
            setGraphicsError(null)
            dispatch({ type: 'openVersus' })
          }}
          onSettings={() => dispatch({ type: 'openSettings' })}
        />
      )
    }
    case 'settings':
      return <Settings settings={settings} saved={saved} onChange={onSettingsChange} onBack={() => dispatch({ type: 'back' })} />
    case 'sprint':
      return <SprintRoute settings={settings} store={store} onMenu={toMenu} />
    case 'versus-entry':
      return (
        <VersusEntry
          status={vs.phase === 'connecting' ? 'connecting' : 'ready'}
          fatalError={versusError}
          entryError={vs.entryError}
          joinValue={joinValue}
          onJoinValueChange={setJoinValue}
          onCreate={() => session?.create()}
          onJoin={(code) => session?.join(code)}
          onRetry={() => session?.retry()}
          onBack={toMenu}
        />
      )
    case 'versus-room':
    case 'versus-play': {
      const showPlay = nav.screen === 'versus-play' || (vs.showResult && snapshot.hasGames)
      const room =
        nav.screen === 'versus-room' && versusError === null ? (
          <VersusRoom
            code={vs.code}
            you={seats.you}
            opponent={seats.opponent}
            canReady={canReady(vs)}
            canSettings={seats.you !== 'ready'}
            result={vs.showResult ? snapshot.result : null}
            onReady={() => session?.toggleReady()}
            onSettings={() => dispatch({ type: 'openSettings' })}
            onLeave={leaveVersus}
            onCopyCode={copyToClipboard}
          />
        ) : null
      const roomError =
        nav.screen === 'versus-room' && versusError !== null ? (
          <main className="screen">
            <ErrorPanel message={versusError.message} onBack={toMenu} />
          </main>
        ) : null
      const frozen = nav.screen === 'versus-room'
      return (
        <>
          {showPlay && (
            <VersusPlay
              hud={snapshot.hud}
              countdownLabel={frozen ? null : snapshot.countdownLabel}
              waitingForResult={!frozen && vs.waitingForResult}
              leaveOpen={!frozen && vs.leaveOpen}
              error={frozen ? null : (versusError ?? (graphicsError === null ? null : { message: graphicsError, canRetry: false }))}
              reducedMotion={settings.reduceMotion}
              onReady={versus.onReady}
              onError={onVersusPlayError}
              onLeaveRequest={() => {
                if (session?.requestLeave() === 'left') dispatch({ type: 'toMenu' })
              }}
              onLeaveStay={() => session?.cancelLeave()}
              onLeaveConfirm={() => {
                session?.confirmLeave()
                dispatch({ type: 'toMenu' })
              }}
              onRetry={() => session?.retry()}
              onBack={toMenu}
            />
          )}
          {room !== null && (showPlay ? <div style={RESULT_OVERLAY_STYLE}>{room}</div> : room)}
          {roomError}
        </>
      )
    }
  }
}
