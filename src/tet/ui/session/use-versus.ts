// React side of the Versus session (thin). The session lives above the screens, so the socket survives a
// visit to Settings (ui.md rule 1.3); it exists while `active` is true and is disposed when it turns false.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createClient } from '../../net/client.ts'
import type { Playfield } from '../../render/index.ts'
import { wsUrl } from '../config.ts'
import { bindKeyboard, createKeyRouter } from '../input/keys.ts'
import type { Settings } from '../settings.ts'
import { probe } from './probe.ts'
import { createVersusSession } from './versus.ts'
import type { VersusSession, VersusSnapshot } from './versus.ts'
import { INITIAL_VERSUS_STATE } from './versus-state.ts'

const IDLE_SNAPSHOT: VersusSnapshot = {
  state: INITIAL_VERSUS_STATE,
  countdownLabel: null,
  hud: { timeText: '0:00', lines: 0, ppsText: '0.00', sent: 0, received: 0 },
  hasGames: false,
  result: null,
}
const NO_UNSUBSCRIBE = (): void => {}
const subscribeNothing = (): (() => void) => NO_UNSUBSCRIBE
const idleSnapshot = (): VersusSnapshot => IDLE_SNAPSHOT

export interface UseVersus {
  session: VersusSession | null
  snapshot: VersusSnapshot
  onReady(playfield: Playfield | null): void
}

export function useVersus(active: boolean, settings: Settings): UseVersus {
  const settingsRef = useRef(settings)
  const [session, setSession] = useState<VersusSession | null>(null)
  const sessionRef = useRef<VersusSession | null>(null)
  useEffect(() => {
    settingsRef.current = settings
  })

  useEffect(() => {
    if (!active) return undefined
    const router = createKeyRouter(settingsRef.current.keys)
    const created = createVersusSession({
      now: () => performance.now(),
      requestFrame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (id) => cancelAnimationFrame(id),
      setInterval: (callback, ms) => window.setInterval(callback, ms),
      clearInterval: (id) => window.clearInterval(id),
      createClient: (url, handlers) => createClient(url, handlers),
      url: wsUrl({ VITE_WS_URL: import.meta.env.VITE_WS_URL as unknown }),
      getSettings: () => settingsRef.current,
      router,
    })
    const unbind = bindKeyboard(window, router, created.onEdges, () => performance.now())
    const onVisibility = (): void => created.setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onVisibility)
    probe.session = {
      phase: () => created.getSnapshot().state.phase,
      state: () => created.getState(),
      opponent: () => created.getOpponentState(),
      roomCode: () => created.getSnapshot().state.code,
    }
    sessionRef.current = created
    setSession(created)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      unbind()
      created.dispose()
      probe.session = null
      probe.playfield = null
      sessionRef.current = null
      setSession(null)
    }
  }, [active])

  const snapshot = useSyncExternalStore(
    session === null ? subscribeNothing : session.subscribe,
    session === null ? idleSnapshot : session.getSnapshot,
  )

  return {
    session,
    snapshot,
    onReady(playfield) {
      probe.playfield = playfield
      sessionRef.current?.setPlayfield(playfield)
    },
  }
}
